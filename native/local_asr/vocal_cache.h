#pragma once
#define WIN32_LEAN_AND_MEAN
#include <windows.h>

#include "nvs_engine.h"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>

namespace lyricforge::local_asr {

// NVS 人声分离结果持久化缓存（16-bit 单声道标准 WAV + 自定义 "lfvc" 源文件指纹块）
// 由 LocalAsrEngine 与 NativeHttpClient 共用：重跑生成 / 切换 ASR 模型 / 改 VAD 阈值 / 切换云端音频路线均可秒级复用
class VocalCache {
public:
    static constexpr size_t kMaxVocalCacheFiles = 30;

    static std::wstring ParentDir(const std::wstring& p) {
        if (p.empty()) return L"";
        std::wstring clean = p;
        while (!clean.empty() && (clean.back() == L'\\' || clean.back() == L'/')) clean.pop_back();
        size_t pos = clean.find_last_of(L"\\/");
        return (pos == std::wstring::npos) ? L"" : clean.substr(0, pos);
    }

    // 由 nvsDir (<forgeRoot>\models\nvs) 推导默认缓存目录 <forgeRoot>\vocal_cache
    static std::wstring DeriveDirFromNvsDir(const std::wstring& nvsDir) {
        if (nvsDir.empty()) return L"";
        std::wstring modelsRoot = ParentDir(nvsDir);
        std::wstring forgeRoot = ParentDir(modelsRoot);
        if (forgeRoot.empty()) return L"";
        return forgeRoot + L"\\vocal_cache";
    }

    static std::wstring ResolveCacheDir(const std::wstring& explicitDir, const std::wstring& nvsDir) {
        if (!explicitDir.empty()) return explicitDir;
        return DeriveDirFromNvsDir(nvsDir);
    }

    static std::wstring BuildCacheFilePath(const std::wstring& cacheDir,
                                           const std::string& songId,
                                           const std::wstring& audioFile,
                                           const std::string& nvsModel,
                                           int targetSampleRate) {
        if (cacheDir.empty() || targetSampleRate <= 0) return L"";
        std::wstring dir = cacheDir;
        while (!dir.empty() && (dir.back() == L'\\' || dir.back() == L'/')) dir.pop_back();
        if (dir.empty()) return L"";

        std::string safeId = SanitizeSongId(songId, audioFile);
        std::string normModel = NormalizeNvsModelName(nvsModel);
        std::string fileName = safeId + "__" + normModel + "__" + std::to_string(targetSampleRate) + ".wav";
        return dir + L"\\" + Utf8ToWide(fileName);
    }

    static bool TryLoad(const std::wstring& cacheDir,
                        const std::string& songId,
                        const std::wstring& audioFile,
                        const std::string& nvsModel,
                        int targetSampleRate,
                        std::vector<float>& outPcm) {
        outPcm.clear();
        if (cacheDir.empty() || audioFile.empty() || targetSampleRate <= 0) return false;

        uint64_t srcSize = 0, srcMtime = 0;
        if (!GetSourceFileFingerprint(audioFile, srcSize, srcMtime)) return false;

        std::wstring cachePath = BuildCacheFilePath(cacheDir, songId, audioFile, nvsModel, targetSampleRate);
        if (cachePath.empty()) return false;

        HANDLE h = CreateFileW(cachePath.c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE,
                               nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
        if (h == INVALID_HANDLE_VALUE) return false;

        LARGE_INTEGER fileSizeLi = {};
        if (!GetFileSizeEx(h, &fileSizeLi) || fileSizeLi.QuadPart < 60 ||
            fileSizeLi.QuadPart > 256LL * 1024LL * 1024LL) {
            CloseHandle(h);
            return false;
        }

        const size_t totalBytes = static_cast<size_t>(fileSizeLi.QuadPart);
        std::vector<uint8_t> buf(totalBytes);
        size_t totalRead = 0;
        while (totalRead < totalBytes) {
            DWORD toRead = static_cast<DWORD>((std::min)(totalBytes - totalRead, static_cast<size_t>(16 * 1024 * 1024)));
            DWORD rd = 0;
            if (!ReadFile(h, buf.data() + totalRead, toRead, &rd, nullptr) || rd == 0) {
                CloseHandle(h);
                return false;
            }
            totalRead += rd;
        }
        CloseHandle(h);

        // 验证 RIFF / WAVE 头部
        if (buf.size() < 12 ||
            std::memcmp(buf.data(), "RIFF", 4) != 0 ||
            std::memcmp(buf.data() + 8, "WAVE", 4) != 0) {
            return false;
        }

        bool hasFmt = false;
        bool hasFingerprint = false;
        const uint8_t* dataPtr = nullptr;
        uint32_t dataBytes = 0;

        size_t pos = 12;
        while (pos + 8 <= buf.size()) {
            const char* id = reinterpret_cast<const char*>(buf.data() + pos);
            uint32_t chunkSize = ReadU32LE(buf.data() + pos + 4);
            pos += 8;
            if (pos + chunkSize > buf.size()) return false;

            if (std::memcmp(id, "fmt ", 4) == 0 && chunkSize >= 16) {
                uint16_t audioFmt = ReadU16LE(buf.data() + pos + 0);
                uint16_t channels = ReadU16LE(buf.data() + pos + 2);
                uint32_t sr = ReadU32LE(buf.data() + pos + 4);
                uint16_t bits = ReadU16LE(buf.data() + pos + 14);
                if (audioFmt != 1 || channels != 1 || bits != 16 ||
                    static_cast<int>(sr) != targetSampleRate) {
                    return false;
                }
                hasFmt = true;
            } else if (std::memcmp(id, "lfvc", 4) == 0 && chunkSize >= 16) {
                uint64_t storedSize = ReadU64LE(buf.data() + pos + 0);
                uint64_t storedMtime = ReadU64LE(buf.data() + pos + 8);
                if (storedSize != srcSize || storedMtime != srcMtime) {
                    return false;
                }
                hasFingerprint = true;
            } else if (std::memcmp(id, "data", 4) == 0) {
                dataPtr = buf.data() + pos;
                dataBytes = chunkSize;
            }

            pos += chunkSize + (chunkSize & 1u);
        }

        if (!hasFmt || !hasFingerprint || !dataPtr || dataBytes < 2 || (dataBytes % 2) != 0) {
            return false;
        }

        const size_t numSamples = dataBytes / 2;
        outPcm.resize(numSamples);
        const int16_t* samples = reinterpret_cast<const int16_t*>(dataPtr);
        constexpr float kInvScale = 1.0f / 32768.0f;
        for (size_t i = 0; i < numSamples; ++i) {
            outPcm[i] = static_cast<float>(samples[i]) * kInvScale;
        }

        // 命中后刷新 LastWriteTime 实现 LRU 保活
        TouchFileTime(cachePath);
        return true;
    }

    static bool Save(const std::wstring& cacheDir,
                     const std::string& songId,
                     const std::wstring& audioFile,
                     const std::string& nvsModel,
                     int targetSampleRate,
                     const std::vector<float>& pcm,
                     size_t maxFiles = kMaxVocalCacheFiles) {
        if (cacheDir.empty() || audioFile.empty() || targetSampleRate <= 0 || pcm.empty()) {
            return false;
        }

        uint64_t srcSize = 0, srcMtime = 0;
        if (!GetSourceFileFingerprint(audioFile, srcSize, srcMtime)) return false;

        if (!EnsureDirectoryRecursive(cacheDir)) return false;

        std::wstring cachePath = BuildCacheFilePath(cacheDir, songId, audioFile, nvsModel, targetSampleRate);
        if (cachePath.empty()) return false;

        const uint64_t dataBytes64 = static_cast<uint64_t>(pcm.size()) * sizeof(int16_t);
        if (dataBytes64 == 0 || dataBytes64 > 250ULL * 1024ULL * 1024ULL) return false;

        const uint32_t dataBytes = static_cast<uint32_t>(dataBytes64);
        // RIFF payload = "WAVE"(4) + "fmt "(8+16) + "lfvc"(8+16) + "data"(8+dataBytes)
        const uint32_t riffSize = 4u + 24u + 24u + 8u + dataBytes;

        uint8_t header[68];
        std::memcpy(header + 0, "RIFF", 4);
        WriteU32LE(header + 4, riffSize);
        std::memcpy(header + 8, "WAVE", 4);

        // fmt chunk (16 bytes)
        std::memcpy(header + 12, "fmt ", 4);
        WriteU32LE(header + 16, 16u);
        WriteU16LE(header + 20, 1u);  // PCM
        WriteU16LE(header + 22, 1u);  // Mono
        WriteU32LE(header + 24, static_cast<uint32_t>(targetSampleRate));
        WriteU32LE(header + 28, static_cast<uint32_t>(targetSampleRate * 2));  // byteRate
        WriteU16LE(header + 32, 2u);   // blockAlign
        WriteU16LE(header + 34, 16u);  // bitsPerSample

        // lfvc custom chunk (16 bytes: srcSize + srcMtime)
        std::memcpy(header + 36, "lfvc", 4);
        WriteU32LE(header + 40, 16u);
        WriteU64LE(header + 44, srcSize);
        WriteU64LE(header + 52, srcMtime);

        // data chunk header
        std::memcpy(header + 60, "data", 4);
        WriteU32LE(header + 64, dataBytes);

        std::vector<int16_t> pcm16(pcm.size());
        for (size_t i = 0; i < pcm.size(); ++i) {
            float v = pcm[i];
            if (v > 1.0f) v = 1.0f;
            else if (v < -1.0f) v = -1.0f;
            int32_t q = static_cast<int32_t>(std::lrintf(v * 32767.0f));
            if (q > 32767) q = 32767;
            else if (q < -32768) q = -32768;
            pcm16[i] = static_cast<int16_t>(q);
        }

        std::wstring tmpPath = cachePath + L".tmp." + std::to_wstring(GetCurrentThreadId());
        HANDLE h = CreateFileW(tmpPath.c_str(), GENERIC_WRITE, 0, nullptr,
                               CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
        if (h == INVALID_HANDLE_VALUE) return false;

        bool ok = WriteAll(h, header, sizeof(header)) &&
                  WriteAll(h, reinterpret_cast<const uint8_t*>(pcm16.data()), dataBytes);
        CloseHandle(h);

        if (!ok) {
            DeleteFileW(tmpPath.c_str());
            return false;
        }

        if (!MoveFileExW(tmpPath.c_str(), cachePath.c_str(), MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)) {
            DeleteFileW(tmpPath.c_str());
            return false;
        }

        if (maxFiles > 0) {
            PruneOldFiles(cacheDir, maxFiles);
        }
        return true;
    }

private:
    static std::wstring Utf8ToWide(const std::string& s) {
        if (s.empty()) return L"";
        int n = MultiByteToWideChar(CP_UTF8, 0, s.c_str(), static_cast<int>(s.size()), nullptr, 0);
        if (n <= 0) return L"";
        std::wstring out(n, L'\0');
        MultiByteToWideChar(CP_UTF8, 0, s.c_str(), static_cast<int>(s.size()), &out[0], n);
        return out;
    }

    static std::string SanitizeSongId(const std::string& songId, const std::wstring& audioFile) {
        std::string out;
        out.reserve(songId.size());
        for (unsigned char c : songId) {
            if (c == '\\' || c == '/' || c == ':' || c == '*' || c == '?' ||
                c == '"' || c == '<' || c == '>' || c == '|' || c <= 0x20) {
                out.push_back('_');
            } else {
                out.push_back(static_cast<char>(c));
            }
        }
        if (!out.empty() && out != "0") return out;

        // 无 songId 时以路径 FNV-1a 64-bit 哈希作为稳定键
        uint64_t h = 14695981039346656037ULL;
        for (wchar_t wc : audioFile) {
            wchar_t lc = (wc >= L'A' && wc <= L'Z') ? static_cast<wchar_t>(wc - L'A' + L'a') : wc;
            h ^= static_cast<uint64_t>(lc & 0xFFu);
            h *= 1099511628211ULL;
            h ^= static_cast<uint64_t>((lc >> 8) & 0xFFu);
            h *= 1099511628211ULL;
        }
        static const char kHex[] = "0123456789abcdef";
        std::string hex = "path_";
        for (int shift = 60; shift >= 0; shift -= 4) {
            hex.push_back(kHex[(h >> shift) & 0xFu]);
        }
        return hex;
    }

    static bool GetSourceFileFingerprint(const std::wstring& path, uint64_t& outSize, uint64_t& outMtime) {
        WIN32_FILE_ATTRIBUTE_DATA fad = {};
        if (!GetFileAttributesExW(path.c_str(), GetFileExInfoStandard, &fad)) {
            return false;
        }
        outSize = (static_cast<uint64_t>(fad.nFileSizeHigh) << 32) | static_cast<uint64_t>(fad.nFileSizeLow);
        outMtime = (static_cast<uint64_t>(fad.ftLastWriteTime.dwHighDateTime) << 32) |
                   static_cast<uint64_t>(fad.ftLastWriteTime.dwLowDateTime);
        return outSize > 0;
    }

    static bool EnsureDirectoryRecursive(const std::wstring& dir) {
        if (dir.empty()) return false;
        DWORD attr = GetFileAttributesW(dir.c_str());
        if (attr != INVALID_FILE_ATTRIBUTES && (attr & FILE_ATTRIBUTE_DIRECTORY)) return true;
        std::wstring parent = ParentDir(dir);
        if (!parent.empty() && parent != dir) {
            EnsureDirectoryRecursive(parent);
        }
        if (CreateDirectoryW(dir.c_str(), nullptr)) return true;
        DWORD err = GetLastError();
        return err == ERROR_ALREADY_EXISTS;
    }

    static bool WriteAll(HANDLE h, const uint8_t* data, size_t len) {
        size_t writtenTotal = 0;
        while (writtenTotal < len) {
            DWORD chunk = static_cast<DWORD>((std::min)(len - writtenTotal, static_cast<size_t>(16 * 1024 * 1024)));
            DWORD wr = 0;
            if (!WriteFile(h, data + writtenTotal, chunk, &wr, nullptr) || wr == 0) {
                return false;
            }
            writtenTotal += wr;
        }
        return true;
    }

    static void TouchFileTime(const std::wstring& path) {
        HANDLE h = CreateFileW(path.c_str(), FILE_WRITE_ATTRIBUTES,
                               FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
                               nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
        if (h == INVALID_HANDLE_VALUE) return;
        FILETIME ft = {};
        GetSystemTimeAsFileTime(&ft);
        SetFileTime(h, nullptr, &ft, &ft);
        CloseHandle(h);
    }

    static void PruneOldFiles(const std::wstring& cacheDir, size_t maxFiles) {
        if (cacheDir.empty() || maxFiles == 0) return;
        std::wstring dir = cacheDir;
        while (!dir.empty() && (dir.back() == L'\\' || dir.back() == L'/')) dir.pop_back();
        std::wstring pattern = dir + L"\\*.wav";

        WIN32_FIND_DATAW fd = {};
        HANDLE hFind = FindFirstFileW(pattern.c_str(), &fd);
        if (hFind == INVALID_HANDLE_VALUE) return;

        struct Entry {
            std::wstring path;
            uint64_t mtime = 0;
        };
        std::vector<Entry> entries;
        do {
            if (fd.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) continue;
            uint64_t mt = (static_cast<uint64_t>(fd.ftLastWriteTime.dwHighDateTime) << 32) |
                          static_cast<uint64_t>(fd.ftLastWriteTime.dwLowDateTime);
            entries.push_back({dir + L"\\" + fd.cFileName, mt});
        } while (FindNextFileW(hFind, &fd));
        FindClose(hFind);

        if (entries.size() <= maxFiles) return;
        std::sort(entries.begin(), entries.end(),
                  [](const Entry& a, const Entry& b) { return a.mtime < b.mtime; });
        const size_t removeCount = entries.size() - maxFiles;
        for (size_t i = 0; i < removeCount; ++i) {
            DeleteFileW(entries[i].path.c_str());
        }
    }

    static uint16_t ReadU16LE(const uint8_t* p) {
        return static_cast<uint16_t>(p[0]) | (static_cast<uint16_t>(p[1]) << 8);
    }
    static uint32_t ReadU32LE(const uint8_t* p) {
        return static_cast<uint32_t>(p[0]) |
               (static_cast<uint32_t>(p[1]) << 8) |
               (static_cast<uint32_t>(p[2]) << 16) |
               (static_cast<uint32_t>(p[3]) << 24);
    }
    static uint64_t ReadU64LE(const uint8_t* p) {
        return static_cast<uint64_t>(ReadU32LE(p)) |
               (static_cast<uint64_t>(ReadU32LE(p + 4)) << 32);
    }
    static void WriteU16LE(uint8_t* p, uint16_t v) {
        p[0] = static_cast<uint8_t>(v & 0xFFu);
        p[1] = static_cast<uint8_t>((v >> 8) & 0xFFu);
    }
    static void WriteU32LE(uint8_t* p, uint32_t v) {
        p[0] = static_cast<uint8_t>(v & 0xFFu);
        p[1] = static_cast<uint8_t>((v >> 8) & 0xFFu);
        p[2] = static_cast<uint8_t>((v >> 16) & 0xFFu);
        p[3] = static_cast<uint8_t>((v >> 24) & 0xFFu);
    }
    static void WriteU64LE(uint8_t* p, uint64_t v) {
        WriteU32LE(p, static_cast<uint32_t>(v & 0xFFFFFFFFu));
        WriteU32LE(p + 4, static_cast<uint32_t>((v >> 32) & 0xFFFFFFFFu));
    }
};

}  // namespace lyricforge::local_asr
