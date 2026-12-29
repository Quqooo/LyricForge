#pragma once
#define MINIAUDIO_IMPLEMENTATION
#define MA_NO_DEVICE_IO
#define MA_NO_THREADING
#define MA_NO_GENERATION
#define MA_NO_ENGINE
#define MA_NO_NODE_GRAPH
#define MA_NO_RESOURCE_MANAGER
#include "third_party/include/miniaudio.h"

#include <windows.h>
#include <bcrypt.h>

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

namespace aligner {

// 音频流读取器：统一封装普通音频、网易云 .uc/.uc! 缓存与 .ncm 加密容器
struct AudioStreamReader {
    HANDLE hFile = INVALID_HANDLE_VALUE;
    uint64_t fileSize = 0;
    uint64_t dataOffset = 0;   // 音频数据在文件中的起始偏移
    uint64_t dataSize = 0;     // 音频数据长度
    uint64_t pos = 0;          // 当前逻辑读取位置（相对音频数据起点）
    bool xorA3 = false;        // .uc/.uc! 缓存：整段与 0xA3 异或
    bool ncm = false;          // .ncm：按 keyBox 流密码逐字节解密
    uint8_t ncmKeyBox[256] = {};
};

static ma_result AudioStreamOnRead(ma_decoder* pDecoder, void* pBufferOut, size_t bytesToRead, size_t* pBytesRead) {
    auto* r = static_cast<AudioStreamReader*>(pDecoder->pUserData);
    if (pBytesRead) *pBytesRead = 0;
    if (!r || r->hFile == INVALID_HANDLE_VALUE) return MA_ERROR;
    if (bytesToRead == 0) return MA_SUCCESS;
    if (r->pos >= r->dataSize) return MA_AT_END;

    uint64_t remaining = r->dataSize - r->pos;
    uint64_t want = (std::min)(static_cast<uint64_t>(bytesToRead), remaining);
    DWORD toRead = static_cast<DWORD>((std::min)(want, static_cast<uint64_t>(0x10000000)));

    LARGE_INTEGER li;
    li.QuadPart = static_cast<LONGLONG>(r->dataOffset + r->pos);
    if (!SetFilePointerEx(r->hFile, li, nullptr, FILE_BEGIN)) return MA_IO_ERROR;

    DWORD readBytes = 0;
    if (!ReadFile(r->hFile, pBufferOut, toRead, &readBytes, nullptr)) return MA_IO_ERROR;

    if (readBytes > 0) {
        auto* p = static_cast<uint8_t*>(pBufferOut);
        if (r->xorA3) {
            for (DWORD i = 0; i < readBytes; ++i) p[i] ^= 0xA3;
        } else if (r->ncm) {
            // NCM 音频流密钥流每 256 字节循环，与音频流内的绝对偏移绑定
            for (DWORD i = 0; i < readBytes; ++i) {
                uint32_t j = static_cast<uint32_t>((r->pos + i + 1) & 0xFF);
                uint8_t idx = static_cast<uint8_t>(
                    r->ncmKeyBox[j] + r->ncmKeyBox[(r->ncmKeyBox[j] + j) & 0xFF]);
                p[i] ^= r->ncmKeyBox[idx];
            }
        }
        r->pos += readBytes;
    }

    if (pBytesRead) *pBytesRead = readBytes;
    return (readBytes == 0) ? MA_AT_END : MA_SUCCESS;
}

static ma_result AudioStreamOnSeek(ma_decoder* pDecoder, ma_int64 byteOffset, ma_seek_origin origin) {
    auto* r = static_cast<AudioStreamReader*>(pDecoder->pUserData);
    if (!r || r->hFile == INVALID_HANDLE_VALUE) return MA_ERROR;

    int64_t newPos = 0;
    if (origin == ma_seek_origin_start) newPos = byteOffset;
    else if (origin == ma_seek_origin_current) newPos = static_cast<int64_t>(r->pos) + byteOffset;
    else newPos = static_cast<int64_t>(r->dataSize) + byteOffset;

    if (newPos < 0) return MA_INVALID_ARGS;
    if (static_cast<uint64_t>(newPos) > r->dataSize) newPos = static_cast<int64_t>(r->dataSize);
    r->pos = static_cast<uint64_t>(newPos);
    return MA_SUCCESS;
}

inline bool EndsWithI(const std::wstring& s, const wchar_t* suffix) {
    size_t slen = wcslen(suffix);
    if (s.size() < slen) return false;
    for (size_t i = 0; i < slen; ++i) {
        wchar_t a = towlower(s[s.size() - slen + i]);
        wchar_t b = towlower(suffix[i]);
        if (a != b) return false;
    }
    return true;
}

inline uint64_t FileTimeToUint64(const FILETIME& ft) {
    return (static_cast<uint64_t>(ft.dwHighDateTime) << 32) | static_cast<uint64_t>(ft.dwLowDateTime);
}

// 当 .idx 已过期（网易云继续写入了 .uc 但尚未刷新 .idx）时，从已知有效偏移 startOffset 向后探测
// 连续非零音频数据范围，遇到 >= 4 KB 连续 0x00 稀疏预分配空洞即截断，防止解码器跨空洞错位。
inline uint64_t ProbeUcContiguousNonZeroPrefix(HANDLE hUcFile, uint64_t startOffset, uint64_t fileSize) {
    if (hUcFile == INVALID_HANDLE_VALUE || startOffset >= fileSize) return (std::min)(startOffset, fileSize);

    constexpr size_t kChunkSize = 65536;
    constexpr size_t kHoleThreshold = 4096;
    std::vector<uint8_t> buf(kChunkSize);

    LARGE_INTEGER li;
    li.QuadPart = static_cast<LONGLONG>(startOffset);
    if (!SetFilePointerEx(hUcFile, li, nullptr, FILE_BEGIN)) {
        return startOffset;
    }

    uint64_t pos = startOffset;
    size_t zeroRun = 0;
    uint64_t holeStart = startOffset;
    uint64_t validEnd = fileSize;

    while (pos < fileSize) {
        DWORD toRead = static_cast<DWORD>((std::min)(static_cast<uint64_t>(kChunkSize), fileSize - pos));
        DWORD got = 0;
        if (!ReadFile(hUcFile, buf.data(), toRead, &got, nullptr) || got == 0) {
            validEnd = pos;
            break;
        }
        bool hitHole = false;
        for (DWORD i = 0; i < got; ++i) {
            if (buf[i] == 0) {
                if (zeroRun == 0) holeStart = pos + i;
                ++zeroRun;
                if (zeroRun >= kHoleThreshold) {
                    validEnd = holeStart;
                    hitHole = true;
                    break;
                }
            } else {
                zeroRun = 0;
            }
        }
        if (hitHole) break;
        pos += got;
    }

    LARGE_INTEGER zeroPos = {};
    SetFilePointerEx(hUcFile, zeroPos, nullptr, FILE_BEGIN);
    return (std::max)(startOffset, (std::min)(validEnd, fileSize));
}

// 解析网易云 .uc/.uc! 同名 .idx 文件的 zone 下载区间，返回从字节 0 起算的连续已下载字节数。
// 网易云流式拖动时会预先将 .uc 稀疏分配至完整体积，中间未下载区段为 0x00（异或 0xA3 后为垃圾字节），
// 若不截断至连续前缀，FLAC 解码器会跳过空洞重同步，导致解码音频整体缩短并污染永久缓存。
// 同时兼容网易云 3.x 延迟刷盘 .idx 的行为：若 .uc 修改时间晚于 .idx，向后探测真实非零前缀。
inline bool ResolveNcmCacheContiguousPrefix(const std::wstring& ucPath, uint64_t fileSize,
                                            uint64_t& outPrefixBytes, bool& outIsComplete,
                                            HANDLE hUcFile = INVALID_HANDLE_VALUE) {
    outPrefixBytes = fileSize;
    outIsComplete = true;

    std::wstring idxPath = ucPath;
    if (EndsWithI(idxPath, L".uc!")) {
        idxPath.replace(idxPath.size() - 4, 4, L".idx");
    } else if (EndsWithI(idxPath, L".uc")) {
        idxPath.replace(idxPath.size() - 3, 3, L".idx");
    } else {
        return false;
    }

    HANDLE hIdx = CreateFileW(
        idxPath.c_str(), GENERIC_READ,
        FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
        nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (hIdx == INVALID_HANDLE_VALUE) {
        return false;
    }

    FILETIME idxWriteFt = {};
    bool hasIdxTime = (GetFileTime(hIdx, nullptr, nullptr, &idxWriteFt) != 0);

    LARGE_INTEGER idxSize = {};
    GetFileSizeEx(hIdx, &idxSize);
    if (idxSize.QuadPart <= 0 || idxSize.QuadPart > 262144) {
        CloseHandle(hIdx);
        return false;
    }

    std::string content(static_cast<size_t>(idxSize.QuadPart), '\0');
    DWORD got = 0;
    BOOL ok = ReadFile(hIdx, &content[0], static_cast<DWORD>(content.size()), &got, nullptr);
    CloseHandle(hIdx);
    if (!ok || got == 0) return false;
    content.resize(got);

    // 解析 "size":"<num>"（若存在）
    uint64_t declaredSize = fileSize;
    size_t szPos = content.find("\"size\"");
    if (szPos != std::string::npos) {
        size_t p = content.find(':', szPos);
        if (p != std::string::npos) {
            ++p;
            while (p < content.size() && (content[p] == ' ' || content[p] == '"')) ++p;
            uint64_t val = 0;
            bool hasDigit = false;
            while (p < content.size() && content[p] >= '0' && content[p] <= '9') {
                val = val * 10 + static_cast<uint64_t>(content[p] - '0');
                hasDigit = true;
                ++p;
            }
            if (hasDigit && val > 0) declaredSize = val;
        }
    }

    // 解析 "zone":["start end", ...]
    size_t zPos = content.find("\"zone\"");
    if (zPos == std::string::npos) return false;
    size_t lb = content.find('[', zPos);
    size_t rb = (lb != std::string::npos) ? content.find(']', lb) : std::string::npos;
    if (lb == std::string::npos || rb == std::string::npos) return false;

    std::vector<std::pair<uint64_t, uint64_t>> ranges;
    size_t cur = lb + 1;
    while (cur < rb) {
        size_t q1 = content.find('"', cur);
        if (q1 == std::string::npos || q1 >= rb) break;
        size_t q2 = content.find('"', q1 + 1);
        if (q2 == std::string::npos || q2 >= rb) break;
        cur = q2 + 1;

        unsigned long long s = 0, e = 0;
        if (sscanf(content.c_str() + q1 + 1, "%llu %llu", &s, &e) == 2 && e >= s) {
            ranges.emplace_back(static_cast<uint64_t>(s), static_cast<uint64_t>(e));
        }
    }

    if (ranges.empty()) {
        outPrefixBytes = 0;
        outIsComplete = false;
        return true;
    }

    std::sort(ranges.begin(), ranges.end());
    if (ranges[0].first != 0) {
        outPrefixBytes = 0;
        outIsComplete = false;
        return true;
    }

    uint64_t mergedEnd = ranges[0].second;
    for (size_t i = 1; i < ranges.size(); ++i) {
        if (ranges[i].first <= mergedEnd + 1) {
            if (ranges[i].second > mergedEnd) mergedEnd = ranges[i].second;
        } else {
            break;
        }
    }

    uint64_t prefix = mergedEnd + 1;
    if (prefix > fileSize) prefix = fileSize;
    uint64_t targetSize = (std::max)(fileSize, declaredSize);
    bool isComplete = (targetSize > 0 && prefix >= targetSize);

    // 若 .uc 在 .idx 落盘后继续被网易云写入（差值 > 1s），探测实际已写入的连续非零数据前缀
    if (!isComplete && prefix < fileSize && hUcFile != INVALID_HANDLE_VALUE && hasIdxTime) {
        FILETIME ucWriteFt = {};
        if (GetFileTime(hUcFile, nullptr, nullptr, &ucWriteFt)) {
            uint64_t ucT = FileTimeToUint64(ucWriteFt);
            uint64_t idxT = FileTimeToUint64(idxWriteFt);
            if (ucT > idxT + 10000000ULL) {
                uint64_t probed = ProbeUcContiguousNonZeroPrefix(hUcFile, prefix, fileSize);
                if (probed > prefix) {
                    prefix = probed;
                    isComplete = (targetSize > 0 && prefix >= targetSize);
                }
            }
        }
    }

    outPrefixBytes = prefix;
    outIsComplete = isComplete;
    return true;
}

// ── NCM 容器解析 ────────────────────────────────────────────────────────────
// 布局：magic(8) + gap(2) + keyLen(4) + keyBlock + metaLen(4) + metaBlock
//       + crc32(4) + version(1) + coverFrameLen(4) + coverLen(4) + cover + audio...
// keyBlock: 逐字节 XOR 0x64 → AES-128-ECB 解密（PKCS#7）→ 去掉 17 字节
//           "neteasecloudmusic" 前缀后得到 RC4 变体密钥
// audio:    keyBox 流密码按音频流内绝对偏移逐字节异或

inline uint32_t ReadLe32(const uint8_t* p) {
    return static_cast<uint32_t>(p[0]) |
           (static_cast<uint32_t>(p[1]) << 8) |
           (static_cast<uint32_t>(p[2]) << 16) |
           (static_cast<uint32_t>(p[3]) << 24);
}

inline bool ReadExact(HANDLE hFile, void* buffer, DWORD bytes) {
    auto* p = static_cast<uint8_t*>(buffer);
    DWORD total = 0;
    while (total < bytes) {
        DWORD got = 0;
        if (!ReadFile(hFile, p + total, bytes - total, &got, nullptr) || got == 0) return false;
        total += got;
    }
    return true;
}

inline bool ReadAt(HANDLE hFile, uint64_t offset, void* buffer, DWORD bytes) {
    LARGE_INTEGER li;
    li.QuadPart = static_cast<LONGLONG>(offset);
    if (!SetFilePointerEx(hFile, li, nullptr, FILE_BEGIN)) return false;
    return ReadExact(hFile, buffer, bytes);
}

inline bool Aes128EcbDecryptPkcs7(const uint8_t key[16], const std::vector<uint8_t>& cipher,
                                  std::vector<uint8_t>& plain) {
    plain.clear();
    if (cipher.empty() || (cipher.size() % 16) != 0) return false;

    BCRYPT_ALG_HANDLE alg = nullptr;
    BCRYPT_KEY_HANDLE keyHandle = nullptr;
    bool ok = false;

    do {
        if (!BCRYPT_SUCCESS(BCryptOpenAlgorithmProvider(&alg, BCRYPT_AES_ALGORITHM, nullptr, 0))) break;
        if (!BCRYPT_SUCCESS(BCryptSetProperty(
                alg, BCRYPT_CHAINING_MODE,
                reinterpret_cast<PUCHAR>(const_cast<wchar_t*>(BCRYPT_CHAIN_MODE_ECB)),
                sizeof(BCRYPT_CHAIN_MODE_ECB), 0))) {
            break;
        }
        if (!BCRYPT_SUCCESS(BCryptGenerateSymmetricKey(
                alg, &keyHandle, nullptr, 0,
                const_cast<PUCHAR>(key), 16, 0))) {
            break;
        }

        ULONG outLen = 0;
        if (!BCRYPT_SUCCESS(BCryptDecrypt(
                keyHandle, const_cast<PUCHAR>(cipher.data()), static_cast<ULONG>(cipher.size()),
                nullptr, nullptr, 0, nullptr, 0, &outLen, BCRYPT_BLOCK_PADDING))) {
            break;
        }
        if (outLen == 0) outLen = static_cast<ULONG>(cipher.size());

        plain.resize(outLen);
        ULONG written = 0;
        if (!BCRYPT_SUCCESS(BCryptDecrypt(
                keyHandle, const_cast<PUCHAR>(cipher.data()), static_cast<ULONG>(cipher.size()),
                nullptr, nullptr, 0, plain.data(), outLen, &written, BCRYPT_BLOCK_PADDING))) {
            plain.clear();
            break;
        }
        plain.resize(written);
        ok = true;
    } while (false);

    if (keyHandle) BCryptDestroyKey(keyHandle);
    if (alg) BCryptCloseAlgorithmProvider(alg, 0);
    return ok;
}

inline void BuildNcmKeyBox(const uint8_t* key, size_t keyLen, uint8_t outBox[256]) {
    for (int i = 0; i < 256; ++i) outBox[i] = static_cast<uint8_t>(i);
    if (!key || keyLen == 0) return;

    uint8_t last = 0;
    size_t keyOffset = 0;
    for (int i = 0; i < 256; ++i) {
        uint8_t swap = outBox[i];
        uint8_t c = static_cast<uint8_t>(swap + last + key[keyOffset]);
        if (++keyOffset >= keyLen) keyOffset = 0;
        outBox[i] = outBox[c];
        outBox[c] = swap;
        last = c;
    }
}

inline void NcmDecryptBytes(const uint8_t keyBox[256], uint64_t streamOffset, uint8_t* data, size_t len) {
    for (size_t i = 0; i < len; ++i) {
        uint32_t j = static_cast<uint32_t>((streamOffset + i + 1) & 0xFF);
        uint8_t idx = static_cast<uint8_t>(keyBox[j] + keyBox[(keyBox[j] + j) & 0xFF]);
        data[i] ^= keyBox[idx];
    }
}

inline bool LooksLikeAudioStream(const uint8_t* p, size_t n) {
    if (n < 4) return false;
    if (memcmp(p, "fLaC", 4) == 0) return true;
    if (memcmp(p, "ID3", 3) == 0) return true;
    if (memcmp(p, "OggS", 4) == 0) return true;
    if (memcmp(p, "RIFF", 4) == 0) return true;
    if (n >= 8 && memcmp(p + 4, "ftyp", 4) == 0) return true;
    if (p[0] == 0xFF && (p[1] & 0xE0) == 0xE0) return true;  // MPEG/AAC 帧同步
    return false;
}

inline bool NcmCandidateHasAudio(HANDLE hFile, uint64_t offset, uint64_t fileSize,
                                 const uint8_t keyBox[256]) {
    if (offset + 4 > fileSize) return false;
    uint8_t probe[16] = {};
    if (!ReadAt(hFile, offset, probe, sizeof(probe))) return false;
    NcmDecryptBytes(keyBox, 0, probe, sizeof(probe));
    return LooksLikeAudioStream(probe, sizeof(probe));
}

inline bool ParseNcmStream(HANDLE hFile, uint64_t fileSize, AudioStreamReader& reader, std::string& errOut) {
    static const uint8_t kCoreKey[16] = {
        0x68, 0x7A, 0x48, 0x52, 0x41, 0x6D, 0x73, 0x6F,
        0x35, 0x6B, 0x49, 0x6E, 0x62, 0x61, 0x78, 0x57
    };  // ASCII "hzHRAmso5kInbaxW"

    uint8_t header[14] = {};
    if (!ReadAt(hFile, 0, header, sizeof(header))) {
        errOut = "读取 NCM 文件头失败";
        return false;
    }
    if (memcmp(header, "CTENFDAM", 8) != 0) {
        errOut = "不是有效的 NCM 文件";
        return false;
    }

    uint32_t keyLen = ReadLe32(header + 10);
    if (keyLen < 16 || keyLen > (1u << 20) || 14ULL + keyLen + 4 > fileSize) {
        errOut = "NCM 密钥段长度异常";
        return false;
    }

    std::vector<uint8_t> keyData(keyLen);
    if (!ReadAt(hFile, 14, keyData.data(), keyLen)) {
        errOut = "读取 NCM 密钥段失败";
        return false;
    }
    for (auto& b : keyData) b ^= 0x64;

    std::vector<uint8_t> keyPlain;
    if (!Aes128EcbDecryptPkcs7(kCoreKey, keyData, keyPlain)) {
        errOut = "NCM 密钥段 AES 解密失败";
        return false;
    }
    if (keyPlain.size() < 18 || memcmp(keyPlain.data(), "neteasecloudmusic", 17) != 0) {
        errOut = "NCM 密钥段格式不符";
        return false;
    }

    BuildNcmKeyBox(keyPlain.data() + 17, keyPlain.size() - 17, reader.ncmKeyBox);

    uint64_t off = 14ULL + keyLen;
    uint8_t metaLenBuf[4] = {};
    if (!ReadAt(hFile, off, metaLenBuf, 4)) {
        errOut = "读取 NCM 元数据长度失败";
        return false;
    }
    uint32_t metaLen = ReadLe32(metaLenBuf);
    off += 4;
    if (off + metaLen + 13 > fileSize) {
        errOut = "NCM 元数据段越界";
        return false;
    }
    off += metaLen;

    uint8_t tail[13] = {};
    if (!ReadAt(hFile, off, tail, 13)) {
        errOut = "读取 NCM 封面信息失败";
        return false;
    }
    uint32_t coverFrameLen = ReadLe32(tail + 5);
    uint32_t coverLen = ReadLe32(tail + 9);
    uint64_t imageStart = off + 13;

    // coverFrameLen 为封面帧长度（可含填充），coverLen 为实际图片长度；
    // 网易云 3.x 的封面帧常带填充且图片长度可为 0，因此按 max 定位音频起点，
    // 再用音频签名校验，兼容旧版两字段相等的布局。
    uint32_t coverSpan = (std::max)(coverFrameLen, coverLen);
    uint64_t candidates[4] = {
        imageStart + coverSpan,
        imageStart + coverFrameLen,
        imageStart + coverLen,
        imageStart
    };

    bool found = false;
    uint64_t audioOffset = 0;
    for (uint64_t candidate : candidates) {
        if (candidate < imageStart || candidate >= fileSize) continue;
        if (NcmCandidateHasAudio(hFile, candidate, fileSize, reader.ncmKeyBox)) {
            audioOffset = candidate;
            found = true;
            break;
        }
    }
    if (!found) {
        // 极少数变体的封面长度字段不可信：在封面起始处向后小范围扫描音频签名
        uint64_t scanEnd = (std::min)(imageStart + 256, fileSize);
        for (uint64_t candidate = imageStart; candidate + 4 < scanEnd; ++candidate) {
            if (NcmCandidateHasAudio(hFile, candidate, fileSize, reader.ncmKeyBox)) {
                audioOffset = candidate;
                found = true;
                break;
            }
        }
    }
    if (!found) {
        errOut = "无法定位 NCM 内的音频数据";
        return false;
    }

    reader.dataOffset = audioOffset;
    reader.dataSize = fileSize - audioOffset;
    reader.pos = 0;
    reader.ncm = true;
    return true;
}

inline bool OpenAudioStreamReader(const std::wstring& path, AudioStreamReader& reader,
                                  bool& isNcmOut, std::string& errOut) {
    isNcmOut = false;
    HANDLE hFile = CreateFileW(
        path.c_str(), GENERIC_READ,
        FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
        nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL | FILE_FLAG_SEQUENTIAL_SCAN, nullptr
    );
    if (hFile == INVALID_HANDLE_VALUE) {
        errOut = "无法打开音频文件";
        return false;
    }

    LARGE_INTEGER fileSize = {};
    GetFileSizeEx(hFile, &fileSize);

    reader = AudioStreamReader{};
    reader.hFile = hFile;
    reader.fileSize = static_cast<uint64_t>(fileSize.QuadPart);
    reader.dataOffset = 0;
    reader.dataSize = reader.fileSize;

    uint8_t magic[8] = {};
    isNcmOut = ReadAt(hFile, 0, magic, 8) && memcmp(magic, "CTENFDAM", 8) == 0;
    if (isNcmOut) {
        std::string ncmErr;
        if (!ParseNcmStream(hFile, reader.fileSize, reader, ncmErr)) {
            CloseHandle(hFile);
            reader.hFile = INVALID_HANDLE_VALUE;
            errOut = "NCM 解析失败: " + ncmErr;
            return false;
        }
    } else {
        reader.xorA3 = EndsWithI(path, L".uc") || EndsWithI(path, L".uc!");
        if (reader.xorA3) {
            uint64_t prefixBytes = reader.fileSize;
            bool isComplete = true;
            if (ResolveNcmCacheContiguousPrefix(path, reader.fileSize, prefixBytes, isComplete, hFile)) {
                if (prefixBytes < 65536) {
                    CloseHandle(hFile);
                    reader.hFile = INVALID_HANDLE_VALUE;
                    errOut = "网易云缓存前段尚未就绪";
                    return false;
                }
                reader.dataSize = prefixBytes;
            }
        }
    }
    return true;
}

// 解码整首音频为指定采样率单声道 float32 PCM（范围 [-1, 1]）
// 支持普通音频（MP3/FLAC/WAV 等）、网易云 .uc/.uc! 异或缓存与 .ncm 加密容器
inline bool DecodeAudioToMono(const std::wstring& path, int targetSampleRate,
                              std::vector<float>& pcmOut, std::string& errOut,
                              bool applyHpf = true, int maxDurationSec = 600) {
    pcmOut.clear();
    if (targetSampleRate <= 0) targetSampleRate = 16000;
    targetSampleRate = (std::max)(8000, (std::min)(targetSampleRate, 48000));
    if (maxDurationSec <= 0) maxDurationSec = 600;
    maxDurationSec = (std::max)(1, (std::min)(maxDurationSec, 1800));

    AudioStreamReader reader;
    bool isNcm = false;
    if (!OpenAudioStreamReader(path, reader, isNcm, errOut)) {
        return false;
    }

    ma_decoder_config cfg = ma_decoder_config_init(ma_format_f32, 1, static_cast<ma_uint32>(targetSampleRate));
    ma_decoder decoder;
    ma_result res = ma_decoder_init(AudioStreamOnRead, AudioStreamOnSeek, &reader, &cfg, &decoder);
    if (res != MA_SUCCESS) {
        CloseHandle(reader.hFile);
        errOut = isNcm
            ? "NCM 音频解码初始化失败 (code=" + std::to_string(static_cast<int>(res)) + ")"
            : "音频解码初始化失败 (code=" + std::to_string(static_cast<int>(res)) + ")";
        return false;
    }

    const size_t maxFrames = static_cast<size_t>(targetSampleRate) * static_cast<size_t>(maxDurationSec);
    // 预分配约 4 分钟缓冲，减少 realloc
    pcmOut.reserve((std::min)(maxFrames, static_cast<size_t>(targetSampleRate) * 240));
    std::vector<float> chunk(static_cast<size_t>(targetSampleRate) * 4);
    while (pcmOut.size() < maxFrames) {
        size_t want = (std::min)(chunk.size(), maxFrames - pcmOut.size());
        ma_uint64 framesRead = 0;
        ma_result r = ma_decoder_read_pcm_frames(&decoder, chunk.data(), static_cast<ma_uint64>(want), &framesRead);
        if (framesRead > 0) {
            size_t take = (std::min)(static_cast<size_t>(framesRead), maxFrames - pcmOut.size());
            pcmOut.insert(pcmOut.end(), chunk.begin(), chunk.begin() + take);
        }
        if (r != MA_SUCCESS || framesRead == 0) break;
    }

    ma_decoder_uninit(&decoder);
    CloseHandle(reader.hFile);

    if (pcmOut.size() < static_cast<size_t>(targetSampleRate / 10)) {
        errOut = "解码结果过短或为空";
        return false;
    }

    for (float& s : pcmOut) {
        if (!std::isfinite(s)) s = 0.0f;
    }

    // 轻量一阶高通滤波 (~110Hz) 削弱超低频底鼓轰鸣，不损伤人声基频（仅 SenseVoice 启用；NLA v3 与 LLM 原生音频需要原始全频段混音）
    if (applyHpf) {
        const float alpha = 0.958f;
        float prevX = 0.0f, prevY = 0.0f;
        for (size_t i = 0; i < pcmOut.size(); ++i) {
            float x = pcmOut[i];
            float y = alpha * (prevY + x - prevX);
            prevX = x;
            prevY = y;
            pcmOut[i] = y;
        }
    }
    return true;
}

// 解码整首音频为 44.1kHz 或 48kHz 立体声交错 float32 PCM ([L0, R0, L1, R1, ...])
// 若原生采样率 >= 46kHz 则解码为 48kHz，否则解码为 44.1kHz（与 NeriPlayer NVS 双采样率前端完全一致）
inline bool DecodeAudioToStereo(const std::wstring& path, int& outSampleRate,
                                std::vector<float>& stereoOut, std::string& errOut,
                                int maxDurationSec = 1200) {
    stereoOut.clear();
    outSampleRate = 44100;
    if (maxDurationSec <= 0) maxDurationSec = 1200;
    maxDurationSec = (std::max)(1, (std::min)(maxDurationSec, 1800));

    AudioStreamReader reader;
    bool isNcm = false;
    if (!OpenAudioStreamReader(path, reader, isNcm, errOut)) {
        return false;
    }

    ma_decoder_config probeCfg = ma_decoder_config_init(ma_format_f32, 0, 0);
    ma_decoder probe;
    ma_result probeRes = ma_decoder_init(AudioStreamOnRead, AudioStreamOnSeek, &reader, &probeCfg, &probe);
    if (probeRes != MA_SUCCESS) {
        CloseHandle(reader.hFile);
        errOut = isNcm
            ? "NCM 音频探测初始化失败 (code=" + std::to_string(static_cast<int>(probeRes)) + ")"
            : "音频探测初始化失败 (code=" + std::to_string(static_cast<int>(probeRes)) + ")";
        return false;
    }
    ma_uint32 nativeSr = probe.outputSampleRate;
    ma_decoder_uninit(&probe);
    reader.pos = 0;

    outSampleRate = (nativeSr >= 46000) ? 48000 : 44100;

    ma_decoder_config cfg = ma_decoder_config_init(ma_format_f32, 2, static_cast<ma_uint32>(outSampleRate));
    ma_decoder decoder;
    ma_result res = ma_decoder_init(AudioStreamOnRead, AudioStreamOnSeek, &reader, &cfg, &decoder);
    if (res != MA_SUCCESS) {
        CloseHandle(reader.hFile);
        errOut = isNcm
            ? "NCM 立体声解码初始化失败 (code=" + std::to_string(static_cast<int>(res)) + ")"
            : "立体声音频解码初始化失败 (code=" + std::to_string(static_cast<int>(res)) + ")";
        return false;
    }

    const size_t maxFrames = static_cast<size_t>(outSampleRate) * static_cast<size_t>(maxDurationSec);
    stereoOut.reserve((std::min)(maxFrames, static_cast<size_t>(outSampleRate) * 240) * 2);
    const size_t chunkFrames = static_cast<size_t>(outSampleRate) * 4;
    std::vector<float> chunk(chunkFrames * 2);
    size_t framesDecoded = 0;
    while (framesDecoded < maxFrames) {
        size_t want = (std::min)(chunkFrames, maxFrames - framesDecoded);
        ma_uint64 framesRead = 0;
        ma_result r = ma_decoder_read_pcm_frames(&decoder, chunk.data(), static_cast<ma_uint64>(want), &framesRead);
        if (framesRead > 0) {
            size_t take = (std::min)(static_cast<size_t>(framesRead), maxFrames - framesDecoded);
            stereoOut.insert(stereoOut.end(), chunk.begin(), chunk.begin() + take * 2);
            framesDecoded += take;
        }
        if (r != MA_SUCCESS || framesRead == 0) break;
    }

    ma_decoder_uninit(&decoder);
    CloseHandle(reader.hFile);

    if (framesDecoded < static_cast<size_t>(outSampleRate / 10)) {
        stereoOut.clear();
        errOut = "立体声解码结果过短或为空";
        return false;
    }

    for (float& s : stereoOut) {
        if (!std::isfinite(s)) s = 0.0f;
    }
    return true;
}

// 通过 miniaudio ma_resampler 将单声道 float32 PCM 重采样至目标采样率
inline bool ResampleMono(const std::vector<float>& inMono, int inSampleRate, int outSampleRate,
                         std::vector<float>& outMono, std::string& errOut) {
    outMono.clear();
    if (inMono.empty()) {
        errOut = "重采样输入为空";
        return false;
    }
    if (inSampleRate <= 0 || outSampleRate <= 0) {
        errOut = "重采样采样率无效";
        return false;
    }
    if (inSampleRate == outSampleRate) {
        outMono = inMono;
        return true;
    }

    ma_resampler_config cfg = ma_resampler_config_init(
        ma_format_f32, 1,
        static_cast<ma_uint32>(inSampleRate),
        static_cast<ma_uint32>(outSampleRate),
        ma_resample_algorithm_linear);
    ma_resampler resampler;
    ma_result r = ma_resampler_init(&cfg, nullptr, &resampler);
    if (r != MA_SUCCESS) {
        errOut = "ma_resampler_init 失败 (code=" + std::to_string(static_cast<int>(r)) + ")";
        return false;
    }

    const size_t expectedOut = static_cast<size_t>(
        (static_cast<uint64_t>(inMono.size()) * static_cast<uint64_t>(outSampleRate) + inSampleRate - 1) / inSampleRate);
    outMono.reserve(expectedOut + 256);

    const size_t kChunkOut = 65536;
    std::vector<float> buf(kChunkOut);
    size_t inOffset = 0;
    while (inOffset < inMono.size()) {
        ma_uint64 inCount = static_cast<ma_uint64>(inMono.size() - inOffset);
        ma_uint64 outCount = static_cast<ma_uint64>(buf.size());
        r = ma_resampler_process_pcm_frames(&resampler, inMono.data() + inOffset, &inCount, buf.data(), &outCount);
        if (outCount > 0) {
            outMono.insert(outMono.end(), buf.begin(), buf.begin() + static_cast<size_t>(outCount));
        }
        inOffset += static_cast<size_t>(inCount);
        if (r != MA_SUCCESS || (inCount == 0 && outCount == 0)) break;
    }

    ma_resampler_uninit(&resampler, nullptr);
    if (outMono.empty()) {
        errOut = "重采样输出为空";
        return false;
    }
    return true;
}

inline bool DecodeAudioTo16kMono(const std::wstring& path, std::vector<float>& pcmOut, std::string& errOut, bool applyHpf = true) {
    return DecodeAudioToMono(path, 16000, pcmOut, errOut, applyHpf, 1200);
}

inline bool IsValidSongIdForFileMatch(const std::wstring& songId) {
    if (songId.empty() || songId.size() > 128) return false;
    if (songId.find(L"..") != std::wstring::npos) return false;
    for (wchar_t ch : songId) {
        if (ch == L'\\' || ch == L'/' || ch == L'*' || ch == L'?' ||
            ch == L':' || ch == L'<' || ch == L'>' || ch == L'|' || ch == L'"') {
            return false;
        }
    }
    return true;
}

// 在网易云缓存目录中查找 <songId>-*.uc 或 .uc!（取体积最大/最新的一个）
inline std::wstring FindNcmCacheFile(const std::wstring& cacheDir, const std::wstring& songId) {
    if (cacheDir.empty() || !IsValidSongIdForFileMatch(songId)) return L"";
    std::wstring bestPath;
    uint64_t bestSize = 0;
    const wchar_t* exts[] = {L".uc", L".uc!"};
    for (const wchar_t* ext : exts) {
        std::wstring pattern = cacheDir + L"\\" + songId + L"-*" + ext;
        WIN32_FIND_DATAW fd;
        HANDLE hFind = FindFirstFileW(pattern.c_str(), &fd);
        if (hFind == INVALID_HANDLE_VALUE) continue;
        do {
            if (fd.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) continue;
            uint64_t sz = (static_cast<uint64_t>(fd.nFileSizeHigh) << 32) | fd.nFileSizeLow;
            if (sz > bestSize && sz > 65536) {
                bestSize = sz;
                bestPath = cacheDir + L"\\" + fd.cFileName;
            }
        } while (FindNextFileW(hFind, &fd));
        FindClose(hFind);
        if (!bestPath.empty()) return bestPath;
    }
    return bestPath;
}

}  // namespace aligner
