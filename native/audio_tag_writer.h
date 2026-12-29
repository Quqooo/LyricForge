#pragma once

// 本地音频元数据歌词写入器（支持 MP3 / FLAC / M4A / OGG Vorbis & Opus / WAV）
// 纯 C++17 零外部依赖，完整保留音频帧与其余元数据标签，写入采用临时文件原子替换并安全处理占用锁定

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>

#include <algorithm>
#include <cctype>
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>

namespace lyricforge {

struct TagWriteResult {
    bool ok = false;
    std::string format;
    std::string errorCode;
    std::string error;
    size_t bytesWritten = 0;
};

namespace detail {

inline uint16_t ReadBE16(const uint8_t* p) {
    return static_cast<uint16_t>((static_cast<uint16_t>(p[0]) << 8) | p[1]);
}

inline uint32_t ReadBE24(const uint8_t* p) {
    return (static_cast<uint32_t>(p[0]) << 16) |
           (static_cast<uint32_t>(p[1]) << 8) |
           static_cast<uint32_t>(p[2]);
}

inline uint32_t ReadBE32(const uint8_t* p) {
    return (static_cast<uint32_t>(p[0]) << 24) |
           (static_cast<uint32_t>(p[1]) << 16) |
           (static_cast<uint32_t>(p[2]) << 8) |
           static_cast<uint32_t>(p[3]);
}

inline uint64_t ReadBE64(const uint8_t* p) {
    return (static_cast<uint64_t>(ReadBE32(p)) << 32) | ReadBE32(p + 4);
}

inline uint32_t ReadLE32(const uint8_t* p) {
    return static_cast<uint32_t>(p[0]) |
           (static_cast<uint32_t>(p[1]) << 8) |
           (static_cast<uint32_t>(p[2]) << 16) |
           (static_cast<uint32_t>(p[3]) << 24);
}

inline uint64_t ReadLE64(const uint8_t* p) {
    return static_cast<uint64_t>(ReadLE32(p)) |
           (static_cast<uint64_t>(ReadLE32(p + 4)) << 32);
}

inline void WriteBE24(uint8_t* p, uint32_t v) {
    p[0] = static_cast<uint8_t>((v >> 16) & 0xFF);
    p[1] = static_cast<uint8_t>((v >> 8) & 0xFF);
    p[2] = static_cast<uint8_t>(v & 0xFF);
}

inline void WriteBE32(uint8_t* p, uint32_t v) {
    p[0] = static_cast<uint8_t>((v >> 24) & 0xFF);
    p[1] = static_cast<uint8_t>((v >> 16) & 0xFF);
    p[2] = static_cast<uint8_t>((v >> 8) & 0xFF);
    p[3] = static_cast<uint8_t>(v & 0xFF);
}

inline void WriteBE64(uint8_t* p, uint64_t v) {
    WriteBE32(p, static_cast<uint32_t>((v >> 32) & 0xFFFFFFFFu));
    WriteBE32(p + 4, static_cast<uint32_t>(v & 0xFFFFFFFFu));
}

inline void WriteLE32(uint8_t* p, uint32_t v) {
    p[0] = static_cast<uint8_t>(v & 0xFF);
    p[1] = static_cast<uint8_t>((v >> 8) & 0xFF);
    p[2] = static_cast<uint8_t>((v >> 16) & 0xFF);
    p[3] = static_cast<uint8_t>((v >> 24) & 0xFF);
}

inline void AppendBE32(std::vector<uint8_t>& out, uint32_t v) {
    uint8_t b[4];
    WriteBE32(b, v);
    out.insert(out.end(), b, b + 4);
}

inline void AppendLE32(std::vector<uint8_t>& out, uint32_t v) {
    uint8_t b[4];
    WriteLE32(b, v);
    out.insert(out.end(), b, b + 4);
}

inline uint32_t DecodeSynchsafe(const uint8_t* p) {
    return ((static_cast<uint32_t>(p[0]) & 0x7Fu) << 21) |
           ((static_cast<uint32_t>(p[1]) & 0x7Fu) << 14) |
           ((static_cast<uint32_t>(p[2]) & 0x7Fu) << 7) |
           (static_cast<uint32_t>(p[3]) & 0x7Fu);
}

inline bool IsValidSynchsafeBytes(const uint8_t* p) {
    return ((p[0] | p[1] | p[2] | p[3]) & 0x80) == 0;
}

inline void EncodeSynchsafe(uint8_t* p, uint32_t v) {
    p[0] = static_cast<uint8_t>((v >> 21) & 0x7F);
    p[1] = static_cast<uint8_t>((v >> 14) & 0x7F);
    p[2] = static_cast<uint8_t>((v >> 7) & 0x7F);
    p[3] = static_cast<uint8_t>(v & 0x7F);
}

inline void AppendSynchsafe(std::vector<uint8_t>& out, uint32_t v) {
    uint8_t b[4];
    EncodeSynchsafe(b, v);
    out.insert(out.end(), b, b + 4);
}

inline std::wstring LowerExt(const std::wstring& path) {
    size_t slash = path.find_last_of(L"\\/");
    size_t dot = path.find_last_of(L'.');
    if (dot == std::wstring::npos || (slash != std::wstring::npos && dot < slash)) {
        return L"";
    }
    std::wstring ext = path.substr(dot);
    for (auto& ch : ext) {
        if (ch >= L'A' && ch <= L'Z') ch = static_cast<wchar_t>(ch - L'A' + L'a');
    }
    return ext;
}

inline bool StartsWithIgnoreCaseAscii(const std::string& str, const char* prefix) {
    size_t n = std::strlen(prefix);
    if (str.size() < n) return false;
    for (size_t i = 0; i < n; ++i) {
        unsigned char a = static_cast<unsigned char>(str[i]);
        unsigned char b = static_cast<unsigned char>(prefix[i]);
        if (std::tolower(a) != std::tolower(b)) return false;
    }
    return true;
}

inline std::vector<uint8_t> Utf8ToUtf16LeBytes(const std::string& utf8) {
    if (utf8.empty()) return {};
    int wlen = MultiByteToWideChar(CP_UTF8, 0, utf8.data(), static_cast<int>(utf8.size()), nullptr, 0);
    if (wlen <= 0) return {};
    std::wstring wide(static_cast<size_t>(wlen), L'\0');
    MultiByteToWideChar(CP_UTF8, 0, utf8.data(), static_cast<int>(utf8.size()), &wide[0], wlen);
    std::vector<uint8_t> out(static_cast<size_t>(wlen) * 2);
    for (int i = 0; i < wlen; ++i) {
        uint16_t u = static_cast<uint16_t>(wide[static_cast<size_t>(i)]);
        out[static_cast<size_t>(i) * 2] = static_cast<uint8_t>(u & 0xFF);
        out[static_cast<size_t>(i) * 2 + 1] = static_cast<uint8_t>((u >> 8) & 0xFF);
    }
    return out;
}

inline bool IsValidId3FrameId(const uint8_t* p) {
    for (int i = 0; i < 4; ++i) {
        uint8_t c = p[i];
        bool ok = (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9');
        if (!ok) return false;
    }
    return true;
}

inline std::vector<uint8_t> DeUnsync(const uint8_t* data, size_t len) {
    std::vector<uint8_t> out;
    out.reserve(len);
    for (size_t i = 0; i < len; ++i) {
        out.push_back(data[i]);
        if (data[i] == 0xFF && i + 1 < len && data[i + 1] == 0x00) {
            ++i;
        }
    }
    return out;
}

// ── 通用 Vorbis Comment 更新（FLAC / OGG Vorbis / OGG Opus 共用）──────────────
inline bool UpdateVorbisCommentBlock(const uint8_t* existingData,
                                     size_t existingLen,
                                     const std::string& lyricsUtf8,
                                     std::vector<uint8_t>& outBlock,
                                     std::string* errOut) {
    std::string vendor = "LyricForge";
    std::vector<std::string> comments;

    if (existingData && existingLen >= 8) {
        size_t pos = 0;
        uint32_t vendorLen = ReadLE32(existingData + pos);
        pos += 4;
        if (pos + vendorLen + 4 > existingLen) {
            if (errOut) *errOut = "Vorbis Comment 厂商字段损坏";
            return false;
        }
        vendor.assign(reinterpret_cast<const char*>(existingData + pos), vendorLen);
        pos += vendorLen;

        uint32_t count = ReadLE32(existingData + pos);
        pos += 4;
        if (count > 100000) {
            if (errOut) *errOut = "Vorbis Comment 条目数量异常";
            return false;
        }
        comments.reserve(count + 1);
        for (uint32_t i = 0; i < count; ++i) {
            if (pos + 4 > existingLen) {
                if (errOut) *errOut = "Vorbis Comment 长度字段截断";
                return false;
            }
            uint32_t cLen = ReadLE32(existingData + pos);
            pos += 4;
            if (pos + cLen > existingLen) {
                if (errOut) *errOut = "Vorbis Comment 条目内容截断";
                return false;
            }
            std::string item(reinterpret_cast<const char*>(existingData + pos), cLen);
            pos += cLen;
            if (!StartsWithIgnoreCaseAscii(item, "LYRICS=")) {
                comments.push_back(std::move(item));
            }
        }
    }

    comments.push_back("LYRICS=" + lyricsUtf8);

    outBlock.clear();
    AppendLE32(outBlock, static_cast<uint32_t>(vendor.size()));
    outBlock.insert(outBlock.end(), vendor.begin(), vendor.end());
    AppendLE32(outBlock, static_cast<uint32_t>(comments.size()));
    for (const auto& c : comments) {
        AppendLE32(outBlock, static_cast<uint32_t>(c.size()));
        outBlock.insert(outBlock.end(), c.begin(), c.end());
    }
    return true;
}

// ── ID3v2 构造与更新（MP3 及 WAV id3 chunk 共用）───────────────────────────────
inline size_t MeasureLeadingId3v2Size(const std::vector<uint8_t>& data) {
    if (data.size() < 10) return 0;
    if (data[0] != 'I' || data[1] != 'D' || data[2] != '3') return 0;
    if (data[3] == 0xFF || data[4] == 0xFF) return 0;
    if (!IsValidSynchsafeBytes(&data[6])) return 0;
    uint32_t bodySize = DecodeSynchsafe(&data[6]);
    size_t footer = (data[3] == 4 && (data[5] & 0x10)) ? 10 : 0;
    size_t total = 10u + static_cast<size_t>(bodySize) + footer;
    return total <= data.size() ? total : 0;
}

inline bool BuildUpdatedId3v2Tag(const uint8_t* existingTag,
                                 size_t existingTagLen,
                                 const std::string& lyricsUtf8,
                                 std::vector<uint8_t>& outTag,
                                 std::string* errOut) {
    uint8_t outVer = 3;  // 默认写入 ID3v2.3（最大兼容性），若原标签为 v2.4 则沿用 v2.4
    struct FrameItem {
        uint8_t id[4];
        uint8_t flags[2];
        std::vector<uint8_t> payload;
    };
    std::vector<FrameItem> keptFrames;

    if (existingTag && existingTagLen >= 10 &&
        existingTag[0] == 'I' && existingTag[1] == 'D' && existingTag[2] == '3') {
        uint8_t ver = existingTag[3];
        uint8_t flags = existingTag[5];
        uint32_t bodySize = DecodeSynchsafe(existingTag + 6);
        size_t availBody = (10u + bodySize <= existingTagLen) ? static_cast<size_t>(bodySize)
                                                              : (existingTagLen - 10u);

        if (ver == 3 || ver == 4) {
            outVer = ver;
            std::vector<uint8_t> bodyBuf;
            const uint8_t* bodyPtr = existingTag + 10;
            size_t bodyLen = availBody;
            if (flags & 0x80) {
                bodyBuf = DeUnsync(bodyPtr, bodyLen);
                bodyPtr = bodyBuf.data();
                bodyLen = bodyBuf.size();
            }

            size_t pos = 0;
            if (flags & 0x40) {
                if (ver == 3 && pos + 4 <= bodyLen) {
                    uint32_t extSize = ReadBE32(bodyPtr + pos);
                    pos += 4u + extSize;
                } else if (ver == 4 && pos + 4 <= bodyLen) {
                    uint32_t extSize = DecodeSynchsafe(bodyPtr + pos);
                    pos += extSize;
                }
            }

            while (pos + 10 <= bodyLen) {
                if (bodyPtr[pos] == 0) break;  // Padding
                if (!IsValidId3FrameId(bodyPtr + pos)) break;

                uint32_t fSize = 0;
                if (ver == 4) {
                    uint32_t ss = IsValidSynchsafeBytes(bodyPtr + pos + 4)
                                      ? DecodeSynchsafe(bodyPtr + pos + 4)
                                      : 0;
                    uint32_t be = ReadBE32(bodyPtr + pos + 4);
                    // 优先标准 synchsafe；若某些旧工具在 v2.4 中误写 BE32 则自动回退识别
                    if (ss > 0 && pos + 10u + ss <= bodyLen &&
                        (pos + 10u + ss == bodyLen || bodyPtr[pos + 10u + ss] == 0 ||
                         (pos + 10u + ss + 4 <= bodyLen && IsValidId3FrameId(bodyPtr + pos + 10u + ss)))) {
                        fSize = ss;
                    } else if (be > 0 && pos + 10u + be <= bodyLen) {
                        fSize = be;
                    } else {
                        fSize = ss;
                    }
                } else {
                    fSize = ReadBE32(bodyPtr + pos + 4);
                }

                if (fSize == 0 || pos + 10u + fSize > bodyLen) break;

                bool isUslt = (bodyPtr[pos] == 'U' && bodyPtr[pos + 1] == 'S' &&
                               bodyPtr[pos + 2] == 'L' && bodyPtr[pos + 3] == 'T');
                if (!isUslt) {
                    FrameItem item;
                    std::memcpy(item.id, bodyPtr + pos, 4);
                    item.flags[0] = bodyPtr[pos + 8];
                    item.flags[1] = bodyPtr[pos + 9];
                    if (ver == 4 && (flags & 0x80)) {
                        item.flags[1] = static_cast<uint8_t>(item.flags[1] & ~0x02);
                    }
                    item.payload.assign(bodyPtr + pos + 10, bodyPtr + pos + 10 + fSize);
                    keptFrames.push_back(std::move(item));
                }
                pos += 10u + fSize;
            }
        } else if (ver == 2) {
            if (errOut) *errOut = "暂不支持过时的 ID3v2.2 标签格式";
            return false;
        }
    }

    // 构造新的 USLT 帧
    FrameItem uslt;
    uslt.id[0] = 'U';
    uslt.id[1] = 'S';
    uslt.id[2] = 'L';
    uslt.id[3] = 'T';
    uslt.flags[0] = 0;
    uslt.flags[1] = 0;

    if (outVer == 4) {
        uslt.payload.push_back(0x03);  // UTF-8
        uslt.payload.push_back('x');
        uslt.payload.push_back('x');
        uslt.payload.push_back('x');
        uslt.payload.push_back(0x00);  // 空内容描述
        uslt.payload.insert(uslt.payload.end(), lyricsUtf8.begin(), lyricsUtf8.end());
    } else {
        std::vector<uint8_t> utf16 = Utf8ToUtf16LeBytes(lyricsUtf8);
        uslt.payload.push_back(0x01);  // UTF-16 with BOM
        uslt.payload.push_back('x');
        uslt.payload.push_back('x');
        uslt.payload.push_back('x');
        // 空描述（BOM + 0x0000）+ 正文（BOM + UTF-16LE）
        uslt.payload.push_back(0xFF);
        uslt.payload.push_back(0xFE);
        uslt.payload.push_back(0x00);
        uslt.payload.push_back(0x00);
        uslt.payload.push_back(0xFF);
        uslt.payload.push_back(0xFE);
        uslt.payload.insert(uslt.payload.end(), utf16.begin(), utf16.end());
    }
    keptFrames.push_back(std::move(uslt));

    std::vector<uint8_t> framesBody;
    for (const auto& f : keptFrames) {
        framesBody.insert(framesBody.end(), f.id, f.id + 4);
        if (outVer == 4) {
            AppendSynchsafe(framesBody, static_cast<uint32_t>(f.payload.size()));
        } else {
            AppendBE32(framesBody, static_cast<uint32_t>(f.payload.size()));
        }
        framesBody.push_back(f.flags[0]);
        framesBody.push_back(f.flags[1]);
        framesBody.insert(framesBody.end(), f.payload.begin(), f.payload.end());
    }

    if (framesBody.size() > 0x0FFFFFFFu) {
        if (errOut) *errOut = "ID3v2 标签体积超出上限";
        return false;
    }

    outTag.clear();
    outTag.reserve(10 + framesBody.size());
    outTag.push_back('I');
    outTag.push_back('D');
    outTag.push_back('3');
    outTag.push_back(outVer);
    outTag.push_back(0x00);
    outTag.push_back(0x00);
    AppendSynchsafe(outTag, static_cast<uint32_t>(framesBody.size()));
    outTag.insert(outTag.end(), framesBody.begin(), framesBody.end());
    return true;
}

inline bool RewriteMp3WithLyrics(const std::vector<uint8_t>& input,
                                 const std::string& lyricsUtf8,
                                 std::vector<uint8_t>& output,
                                 std::string* errOut) {
    size_t existingLen = MeasureLeadingId3v2Size(input);
    std::vector<uint8_t> newTag;
    if (!BuildUpdatedId3v2Tag(existingLen > 0 ? input.data() : nullptr,
                              existingLen,
                              lyricsUtf8,
                              newTag,
                              errOut)) {
        return false;
    }

    output.clear();
    output.reserve(newTag.size() + (input.size() - existingLen));
    output.insert(output.end(), newTag.begin(), newTag.end());
    output.insert(output.end(), input.begin() + static_cast<std::ptrdiff_t>(existingLen), input.end());
    return true;
}

// ── FLAC 元数据块重写 ─────────────────────────────────────────────────────────
inline bool RewriteFlacWithLyrics(const std::vector<uint8_t>& input,
                                  const std::string& lyricsUtf8,
                                  std::vector<uint8_t>& output,
                                  std::string* errOut) {
    size_t prefixLen = MeasureLeadingId3v2Size(input);
    if (prefixLen + 4 > input.size() ||
        std::memcmp(input.data() + prefixLen, "fLaC", 4) != 0) {
        if (errOut) *errOut = "无效的 FLAC 文件头";
        return false;
    }

    struct MetaBlock {
        uint8_t type = 0;
        std::vector<uint8_t> data;
    };
    std::vector<MetaBlock> blocks;

    size_t pos = prefixLen + 4;
    bool foundLast = false;
    int vorbisIdx = -1;

    while (pos + 4 <= input.size()) {
        uint8_t hdr0 = input[pos];
        bool isLast = (hdr0 & 0x80) != 0;
        uint8_t type = static_cast<uint8_t>(hdr0 & 0x7F);
        uint32_t len = ReadBE24(input.data() + pos + 1);
        pos += 4;
        if (pos + len > input.size()) {
            if (errOut) *errOut = "FLAC 元数据块长度越界";
            return false;
        }
        MetaBlock blk;
        blk.type = type;
        blk.data.assign(input.begin() + static_cast<std::ptrdiff_t>(pos),
                        input.begin() + static_cast<std::ptrdiff_t>(pos + len));
        if (type == 4 && vorbisIdx < 0) {
            vorbisIdx = static_cast<int>(blocks.size());
        }
        blocks.push_back(std::move(blk));
        pos += len;
        if (isLast) {
            foundLast = true;
            break;
        }
    }

    if (!foundLast || blocks.empty()) {
        if (errOut) *errOut = "FLAC 元数据块结构不完整";
        return false;
    }

    std::vector<uint8_t> newVc;
    const uint8_t* oldVcPtr = (vorbisIdx >= 0) ? blocks[static_cast<size_t>(vorbisIdx)].data.data() : nullptr;
    size_t oldVcLen = (vorbisIdx >= 0) ? blocks[static_cast<size_t>(vorbisIdx)].data.size() : 0;
    if (!UpdateVorbisCommentBlock(oldVcPtr, oldVcLen, lyricsUtf8, newVc, errOut)) {
        return false;
    }
    if (newVc.size() > 0xFFFFFFu) {
        if (errOut) *errOut = "歌词内容超出 FLAC 元数据块上限";
        return false;
    }

    if (vorbisIdx >= 0) {
        blocks[static_cast<size_t>(vorbisIdx)].data = std::move(newVc);
    } else {
        MetaBlock vcBlk;
        vcBlk.type = 4;
        vcBlk.data = std::move(newVc);
        // 插在 STREAMINFO 之后（保持 STREAMINFO 始终为首个块）
        size_t insertPos = (blocks.size() >= 1 && blocks[0].type == 0) ? 1 : 0;
        blocks.insert(blocks.begin() + static_cast<std::ptrdiff_t>(insertPos), std::move(vcBlk));
    }

    output.clear();
    output.reserve(input.size() + lyricsUtf8.size() + 64);
    if (prefixLen > 0) {
        output.insert(output.end(), input.begin(), input.begin() + static_cast<std::ptrdiff_t>(prefixLen));
    }
    output.push_back('f');
    output.push_back('L');
    output.push_back('a');
    output.push_back('C');

    for (size_t i = 0; i < blocks.size(); ++i) {
        bool isLast = (i + 1 == blocks.size());
        uint8_t hdr[4];
        hdr[0] = static_cast<uint8_t>((isLast ? 0x80 : 0x00) | (blocks[i].type & 0x7F));
        WriteBE24(hdr + 1, static_cast<uint32_t>(blocks[i].data.size()));
        output.insert(output.end(), hdr, hdr + 4);
        output.insert(output.end(), blocks[i].data.begin(), blocks[i].data.end());
    }
    output.insert(output.end(), input.begin() + static_cast<std::ptrdiff_t>(pos), input.end());
    return true;
}

// ── M4A / MP4 (ISO BMFF moov.udta.meta.ilst.©lyr + stco/co64 偏移修正) ────────
struct Mp4BoxHeader {
    uint64_t offset = 0;
    uint64_t headerSize = 0;
    uint64_t totalSize = 0;
    char type[4] = {0, 0, 0, 0};
};

inline bool ReadMp4BoxHeader(const uint8_t* data, size_t len, size_t offset, Mp4BoxHeader& out) {
    if (offset + 8 > len) return false;
    uint32_t sz32 = ReadBE32(data + offset);
    std::memcpy(out.type, data + offset + 4, 4);
    out.offset = offset;
    if (sz32 == 1) {
        if (offset + 16 > len) return false;
        uint64_t sz64 = ReadBE64(data + offset + 8);
        if (sz64 < 16 || offset + sz64 > len) return false;
        out.headerSize = 16;
        out.totalSize = sz64;
        return true;
    }
    if (sz32 == 0) {
        out.headerSize = 8;
        out.totalSize = len - offset;
        return true;
    }
    if (sz32 < 8 || offset + sz32 > len) return false;
    out.headerSize = 8;
    out.totalSize = sz32;
    return true;
}

inline bool Mp4TypeEq(const char a[4], const char* b) {
    return std::memcmp(a, b, 4) == 0;
}

inline std::vector<uint8_t> WrapMp4Box(const char type[4], const std::vector<uint8_t>& body) {
    std::vector<uint8_t> out;
    uint64_t total = 8u + body.size();
    if (total <= 0xFFFFFFFFu) {
        out.reserve(static_cast<size_t>(total));
        AppendBE32(out, static_cast<uint32_t>(total));
        out.insert(out.end(), type, type + 4);
    } else {
        out.reserve(static_cast<size_t>(total + 8));
        AppendBE32(out, 1);
        out.insert(out.end(), type, type + 4);
        uint8_t sz64[8];
        WriteBE64(sz64, total + 8);
        out.insert(out.end(), sz64, sz64 + 8);
    }
    out.insert(out.end(), body.begin(), body.end());
    return out;
}

inline std::vector<uint8_t> BuildDefaultMetaHdlrBox() {
    std::vector<uint8_t> body(25, 0);
    // version/flags (4) + pre_defined (4) + handler_type "mdir" + manufacturer "appl"
    body[8] = 'm';
    body[9] = 'd';
    body[10] = 'i';
    body[11] = 'r';
    body[12] = 'a';
    body[13] = 'p';
    body[14] = 'p';
    body[15] = 'l';
    return WrapMp4Box("hdlr", body);
}

inline std::vector<uint8_t> BuildMp4LyricsAtom(const std::string& lyricsUtf8) {
    std::vector<uint8_t> dataBody;
    dataBody.reserve(8 + lyricsUtf8.size());
    AppendBE32(dataBody, 1);  // type = UTF-8
    AppendBE32(dataBody, 0);  // locale = 0
    dataBody.insert(dataBody.end(), lyricsUtf8.begin(), lyricsUtf8.end());
    std::vector<uint8_t> dataBox = WrapMp4Box("data", dataBody);
    const char lyrType[4] = {static_cast<char>(0xA9), 'l', 'y', 'r'};
    return WrapMp4Box(lyrType, dataBox);
}

inline bool PatchMp4ChunkOffsets(std::vector<uint8_t>& buf,
                                 size_t start,
                                 size_t end,
                                 uint64_t thresholdOffset,
                                 int64_t delta,
                                 std::string* errOut) {
    size_t pos = start;
    while (pos + 8 <= end) {
        Mp4BoxHeader box;
        if (!ReadMp4BoxHeader(buf.data(), end, pos, box)) return true;
        size_t bodyStart = static_cast<size_t>(box.offset + box.headerSize);
        size_t boxEnd = static_cast<size_t>(box.offset + box.totalSize);

        if (Mp4TypeEq(box.type, "moov") || Mp4TypeEq(box.type, "trak") ||
            Mp4TypeEq(box.type, "mdia") || Mp4TypeEq(box.type, "minf") ||
            Mp4TypeEq(box.type, "stbl")) {
            if (!PatchMp4ChunkOffsets(buf, bodyStart, boxEnd, thresholdOffset, delta, errOut)) {
                return false;
            }
        } else if (Mp4TypeEq(box.type, "stco")) {
            if (bodyStart + 8 <= boxEnd) {
                uint32_t count = ReadBE32(buf.data() + bodyStart + 4);
                size_t entriesPos = bodyStart + 8;
                if (entriesPos + static_cast<size_t>(count) * 4u <= boxEnd) {
                    for (uint32_t i = 0; i < count; ++i) {
                        uint8_t* p = buf.data() + entriesPos + static_cast<size_t>(i) * 4u;
                        uint32_t off = ReadBE32(p);
                        if (off >= thresholdOffset) {
                            int64_t next = static_cast<int64_t>(off) + delta;
                            if (next < 0 || next > 0xFFFFFFFFLL) {
                                if (errOut) *errOut = "M4A stco 偏移修正越界";
                                return false;
                            }
                            WriteBE32(p, static_cast<uint32_t>(next));
                        }
                    }
                }
            }
        } else if (Mp4TypeEq(box.type, "co64")) {
            if (bodyStart + 8 <= boxEnd) {
                uint32_t count = ReadBE32(buf.data() + bodyStart + 4);
                size_t entriesPos = bodyStart + 8;
                if (entriesPos + static_cast<size_t>(count) * 8u <= boxEnd) {
                    for (uint32_t i = 0; i < count; ++i) {
                        uint8_t* p = buf.data() + entriesPos + static_cast<size_t>(i) * 8u;
                        uint64_t off = ReadBE64(p);
                        if (off >= thresholdOffset) {
                            int64_t next = static_cast<int64_t>(off) + delta;
                            if (next < 0) {
                                if (errOut) *errOut = "M4A co64 偏移修正越界";
                                return false;
                            }
                            WriteBE64(p, static_cast<uint64_t>(next));
                        }
                    }
                }
            }
        }
        pos = boxEnd;
    }
    return true;
}

inline std::vector<uint8_t> RebuildIlstBox(const uint8_t* oldBody,
                                           size_t oldLen,
                                           const std::string& lyricsUtf8) {
    std::vector<uint8_t> newBody;
    if (oldBody && oldLen >= 8) {
        size_t pos = 0;
        while (pos + 8 <= oldLen) {
            Mp4BoxHeader child;
            if (!ReadMp4BoxHeader(oldBody, oldLen, pos, child)) break;
            const char lyrType[4] = {static_cast<char>(0xA9), 'l', 'y', 'r'};
            if (std::memcmp(child.type, lyrType, 4) != 0) {
                newBody.insert(newBody.end(),
                               oldBody + child.offset,
                               oldBody + child.offset + child.totalSize);
            }
            pos = static_cast<size_t>(child.offset + child.totalSize);
        }
    }
    std::vector<uint8_t> lyrBox = BuildMp4LyricsAtom(lyricsUtf8);
    newBody.insert(newBody.end(), lyrBox.begin(), lyrBox.end());
    return WrapMp4Box("ilst", newBody);
}

inline std::vector<uint8_t> RebuildMetaBox(const uint8_t* oldBody,
                                           size_t oldLen,
                                           const std::string& lyricsUtf8) {
    std::vector<uint8_t> newBody;
    bool hasHdlr = false;
    bool hasIlst = false;

    if (oldBody && oldLen >= 4) {
        // FullBox: 保留 4 字节 version/flags
        newBody.insert(newBody.end(), oldBody, oldBody + 4);
        size_t pos = 4;
        while (pos + 8 <= oldLen) {
            Mp4BoxHeader child;
            if (!ReadMp4BoxHeader(oldBody, oldLen, pos, child)) break;
            if (Mp4TypeEq(child.type, "hdlr")) {
                hasHdlr = true;
                newBody.insert(newBody.end(),
                               oldBody + child.offset,
                               oldBody + child.offset + child.totalSize);
            } else if (Mp4TypeEq(child.type, "ilst")) {
                hasIlst = true;
                std::vector<uint8_t> ilstBox = RebuildIlstBox(
                    oldBody + child.offset + child.headerSize,
                    static_cast<size_t>(child.totalSize - child.headerSize),
                    lyricsUtf8);
                newBody.insert(newBody.end(), ilstBox.begin(), ilstBox.end());
            } else {
                newBody.insert(newBody.end(),
                               oldBody + child.offset,
                               oldBody + child.offset + child.totalSize);
            }
            pos = static_cast<size_t>(child.offset + child.totalSize);
        }
    } else {
        newBody.assign(4, 0);
    }

    if (!hasHdlr) {
        std::vector<uint8_t> hdlr = BuildDefaultMetaHdlrBox();
        newBody.insert(newBody.begin() + 4, hdlr.begin(), hdlr.end());
    }
    if (!hasIlst) {
        std::vector<uint8_t> ilstBox = RebuildIlstBox(nullptr, 0, lyricsUtf8);
        newBody.insert(newBody.end(), ilstBox.begin(), ilstBox.end());
    }
    return WrapMp4Box("meta", newBody);
}

inline std::vector<uint8_t> RebuildUdtaBox(const uint8_t* oldBody,
                                           size_t oldLen,
                                           const std::string& lyricsUtf8) {
    std::vector<uint8_t> newBody;
    bool hasMeta = false;

    if (oldBody && oldLen >= 8) {
        size_t pos = 0;
        while (pos + 8 <= oldLen) {
            Mp4BoxHeader child;
            if (!ReadMp4BoxHeader(oldBody, oldLen, pos, child)) break;
            if (Mp4TypeEq(child.type, "meta")) {
                hasMeta = true;
                std::vector<uint8_t> metaBox = RebuildMetaBox(
                    oldBody + child.offset + child.headerSize,
                    static_cast<size_t>(child.totalSize - child.headerSize),
                    lyricsUtf8);
                newBody.insert(newBody.end(), metaBox.begin(), metaBox.end());
            } else {
                newBody.insert(newBody.end(),
                               oldBody + child.offset,
                               oldBody + child.offset + child.totalSize);
            }
            pos = static_cast<size_t>(child.offset + child.totalSize);
        }
    }

    if (!hasMeta) {
        std::vector<uint8_t> metaBox = RebuildMetaBox(nullptr, 0, lyricsUtf8);
        newBody.insert(newBody.end(), metaBox.begin(), metaBox.end());
    }
    return WrapMp4Box("udta", newBody);
}

inline bool RewriteMp4WithLyrics(const std::vector<uint8_t>& input,
                                 const std::string& lyricsUtf8,
                                 std::vector<uint8_t>& output,
                                 std::string* errOut) {
    Mp4BoxHeader moovBox;
    bool foundMoov = false;
    size_t pos = 0;
    while (pos + 8 <= input.size()) {
        Mp4BoxHeader box;
        if (!ReadMp4BoxHeader(input.data(), input.size(), pos, box)) break;
        if (Mp4TypeEq(box.type, "moov")) {
            moovBox = box;
            foundMoov = true;
            break;
        }
        pos = static_cast<size_t>(box.offset + box.totalSize);
    }
    if (!foundMoov) {
        if (errOut) *errOut = "M4A/MP4 文件缺少 moov 元数据容器";
        return false;
    }

    const uint8_t* moovBody = input.data() + moovBox.offset + moovBox.headerSize;
    size_t moovBodyLen = static_cast<size_t>(moovBox.totalSize - moovBox.headerSize);

    std::vector<uint8_t> newMoovBody;
    bool hasUdta = false;
    size_t cpos = 0;
    while (cpos + 8 <= moovBodyLen) {
        Mp4BoxHeader child;
        if (!ReadMp4BoxHeader(moovBody, moovBodyLen, cpos, child)) break;
        if (Mp4TypeEq(child.type, "udta")) {
            hasUdta = true;
            std::vector<uint8_t> udtaBox = RebuildUdtaBox(
                moovBody + child.offset + child.headerSize,
                static_cast<size_t>(child.totalSize - child.headerSize),
                lyricsUtf8);
            newMoovBody.insert(newMoovBody.end(), udtaBox.begin(), udtaBox.end());
        } else {
            newMoovBody.insert(newMoovBody.end(),
                               moovBody + child.offset,
                               moovBody + child.offset + child.totalSize);
        }
        cpos = static_cast<size_t>(child.offset + child.totalSize);
    }

    if (!hasUdta) {
        std::vector<uint8_t> udtaBox = RebuildUdtaBox(nullptr, 0, lyricsUtf8);
        newMoovBody.insert(newMoovBody.end(), udtaBox.begin(), udtaBox.end());
    }

    std::vector<uint8_t> newMoov = WrapMp4Box("moov", newMoovBody);
    int64_t delta = static_cast<int64_t>(newMoov.size()) - static_cast<int64_t>(moovBox.totalSize);
    uint64_t oldMoovEnd = moovBox.offset + moovBox.totalSize;

    if (delta != 0) {
        if (!PatchMp4ChunkOffsets(newMoov, 0, newMoov.size(), oldMoovEnd, delta, errOut)) {
            return false;
        }
    }

    output.clear();
    output.reserve(input.size() + static_cast<size_t>(delta > 0 ? delta : 0));
    output.insert(output.end(),
                  input.begin(),
                  input.begin() + static_cast<std::ptrdiff_t>(moovBox.offset));
    output.insert(output.end(), newMoov.begin(), newMoov.end());
    output.insert(output.end(),
                  input.begin() + static_cast<std::ptrdiff_t>(oldMoovEnd),
                  input.end());
    return true;
}

// ── OGG Vorbis / Opus (Ogg 页面与 CRC32 重构) ─────────────────────────────────
inline uint32_t ComputeOggCrc(const uint8_t* data, size_t len) {
    static uint32_t table[256];
    static bool inited = false;
    if (!inited) {
        for (uint32_t i = 0; i < 256; ++i) {
            uint32_t r = i << 24;
            for (int j = 0; j < 8; ++j) {
                r = (r & 0x80000000u) ? ((r << 1) ^ 0x04C11DB7u) : (r << 1);
            }
            table[i] = r;
        }
        inited = true;
    }
    uint32_t crc = 0;
    for (size_t i = 0; i < len; ++i) {
        crc = (crc << 8) ^ table[((crc >> 24) & 0xFFu) ^ data[i]];
    }
    return crc;
}

struct OggPage {
    uint8_t headerType = 0;
    uint64_t granulePos = 0;
    uint32_t serial = 0;
    uint32_t sequence = 0;
    std::vector<uint8_t> segTable;
    std::vector<uint8_t> payload;
};

inline bool ReadOggPage(const std::vector<uint8_t>& buf, size_t& pos, OggPage& page) {
    if (pos + 27 > buf.size()) return false;
    if (std::memcmp(buf.data() + pos, "OggS", 4) != 0) return false;
    if (buf[pos + 4] != 0) return false;
    page.headerType = buf[pos + 5];
    page.granulePos = ReadLE64(buf.data() + pos + 6);
    page.serial = ReadLE32(buf.data() + pos + 14);
    page.sequence = ReadLE32(buf.data() + pos + 18);
    uint8_t nSegs = buf[pos + 26];
    if (pos + 27u + nSegs > buf.size()) return false;
    page.segTable.assign(buf.begin() + static_cast<std::ptrdiff_t>(pos + 27),
                         buf.begin() + static_cast<std::ptrdiff_t>(pos + 27 + nSegs));
    size_t payloadLen = 0;
    for (uint8_t s : page.segTable) payloadLen += s;
    if (pos + 27u + nSegs + payloadLen > buf.size()) return false;
    page.payload.assign(buf.begin() + static_cast<std::ptrdiff_t>(pos + 27 + nSegs),
                        buf.begin() + static_cast<std::ptrdiff_t>(pos + 27 + nSegs + payloadLen));
    pos += 27u + nSegs + payloadLen;
    return true;
}

inline void SerializeOggPage(const OggPage& page, std::vector<uint8_t>& out) {
    size_t start = out.size();
    out.push_back('O');
    out.push_back('g');
    out.push_back('g');
    out.push_back('S');
    out.push_back(0);
    out.push_back(page.headerType);
    uint8_t g[8];
    WriteLE32(g, static_cast<uint32_t>(page.granulePos & 0xFFFFFFFFu));
    WriteLE32(g + 4, static_cast<uint32_t>((page.granulePos >> 32) & 0xFFFFFFFFu));
    out.insert(out.end(), g, g + 8);
    AppendLE32(out, page.serial);
    AppendLE32(out, page.sequence);
    AppendLE32(out, 0);  // CRC 占位
    out.push_back(static_cast<uint8_t>(page.segTable.size()));
    out.insert(out.end(), page.segTable.begin(), page.segTable.end());
    out.insert(out.end(), page.payload.begin(), page.payload.end());
    uint32_t crc = ComputeOggCrc(out.data() + start, out.size() - start);
    WriteLE32(out.data() + start + 22, crc);
}

inline void EmitOggPacketAsPages(const std::vector<uint8_t>& packet,
                                 uint32_t serial,
                                 uint64_t finalGranule,
                                 uint32_t& nextSeq,
                                 std::vector<uint8_t>& out) {
    // 将完整逻辑包按 255 字节段切分为一个或多个 Ogg 页面
    std::vector<uint8_t> segs;
    size_t rem = packet.size();
    while (rem >= 255) {
        segs.push_back(255);
        rem -= 255;
    }
    segs.push_back(static_cast<uint8_t>(rem));

    size_t segIdx = 0;
    size_t bytePos = 0;
    bool firstPage = true;
    while (segIdx < segs.size()) {
        size_t take = (std::min)(static_cast<size_t>(255), segs.size() - segIdx);
        size_t chunkBytes = 0;
        for (size_t i = 0; i < take; ++i) chunkBytes += segs[segIdx + i];
        bool isLastPageOfPacket = (segIdx + take == segs.size());

        OggPage p;
        p.headerType = firstPage ? 0x00 : 0x01;
        p.granulePos = isLastPageOfPacket ? finalGranule : 0xFFFFFFFFFFFFFFFFULL;
        p.serial = serial;
        p.sequence = nextSeq++;
        p.segTable.assign(segs.begin() + static_cast<std::ptrdiff_t>(segIdx),
                          segs.begin() + static_cast<std::ptrdiff_t>(segIdx + take));
        p.payload.assign(packet.begin() + static_cast<std::ptrdiff_t>(bytePos),
                         packet.begin() + static_cast<std::ptrdiff_t>(bytePos + chunkBytes));
        SerializeOggPage(p, out);

        segIdx += take;
        bytePos += chunkBytes;
        firstPage = false;
    }
}

inline bool RewriteOggWithLyrics(const std::vector<uint8_t>& input,
                                 const std::string& lyricsUtf8,
                                 std::vector<uint8_t>& output,
                                 std::string* errOut) {
    std::vector<OggPage> pages;
    size_t pos = 0;
    while (pos < input.size()) {
        OggPage p;
        if (!ReadOggPage(input, pos, p)) {
            if (errOut) *errOut = "OGG 页面结构解析失败";
            return false;
        }
        pages.push_back(std::move(p));
    }
    if (pages.size() < 2) {
        if (errOut) *errOut = "OGG 文件页数不足";
        return false;
    }

    const OggPage& bosPage = pages[0];
    uint32_t serial = bosPage.serial;
    bool isVorbis = (bosPage.payload.size() >= 7 &&
                     std::memcmp(bosPage.payload.data(), "\x01vorbis", 7) == 0);
    bool isOpus = (bosPage.payload.size() >= 8 &&
                   std::memcmp(bosPage.payload.data(), "OpusHead", 8) == 0);
    if (!isVorbis && !isOpus) {
        if (errOut) *errOut = "仅支持 OGG Vorbis 与 OGG Opus 格式";
        return false;
    }

    // 收集从第 1 页起、与评论头同属一批页面边界内的完整逻辑包（可能包含 comment + Vorbis setup）
    std::vector<std::vector<uint8_t>> headerPackets;
    std::vector<uint64_t> headerGranules;
    std::vector<uint8_t> curPacket;
    size_t consumedEndPage = 1;
    bool commentDone = false;

    for (size_t pi = 1; pi < pages.size(); ++pi) {
        if (pages[pi].serial != serial) {
            if (errOut) *errOut = "暂不支持多路复用 OGG 流写入";
            return false;
        }
        size_t off = 0;
        for (size_t si = 0; si < pages[pi].segTable.size(); ++si) {
            uint8_t segLen = pages[pi].segTable[si];
            if (segLen > 0) {
                curPacket.insert(curPacket.end(),
                                 pages[pi].payload.begin() + static_cast<std::ptrdiff_t>(off),
                                 pages[pi].payload.begin() + static_cast<std::ptrdiff_t>(off + segLen));
                off += segLen;
            }
            if (segLen < 255) {
                headerPackets.push_back(std::move(curPacket));
                headerGranules.push_back(pages[pi].granulePos);
                curPacket.clear();
                if (headerPackets.size() == 1) {
                    commentDone = true;
                }
            }
        }
        consumedEndPage = pi + 1;
        // 仅当评论包已完结且当前页末尾没有未封口的跨页后续包时停止收集
        if (commentDone && curPacket.empty()) {
            break;
        }
    }

    if (!commentDone || headerPackets.empty()) {
        if (errOut) *errOut = "未找到完整的 OGG 评论头数据包";
        return false;
    }

    std::vector<uint8_t>& commentPkt = headerPackets[0];
    size_t magicLen = isVorbis ? 7u : 8u;
    if (commentPkt.size() < magicLen + 8u ||
        (isVorbis && std::memcmp(commentPkt.data(), "\x03vorbis", 7) != 0) ||
        (isOpus && std::memcmp(commentPkt.data(), "OpusTags", 8) != 0)) {
        if (errOut) *errOut = "OGG 评论头标识不匹配";
        return false;
    }

    // Vorbis 评论包末尾包含 1 字节 framing bit (0x01)
    size_t vcInLen = commentPkt.size() - magicLen;
    if (isVorbis && vcInLen > 0) {
        vcInLen -= 1;
    }

    std::vector<uint8_t> newVc;
    if (!UpdateVorbisCommentBlock(commentPkt.data() + magicLen, vcInLen, lyricsUtf8, newVc, errOut)) {
        return false;
    }

    std::vector<uint8_t> newCommentPkt;
    newCommentPkt.reserve(magicLen + newVc.size() + 1);
    newCommentPkt.insert(newCommentPkt.end(), commentPkt.begin(), commentPkt.begin() + static_cast<std::ptrdiff_t>(magicLen));
    newCommentPkt.insert(newCommentPkt.end(), newVc.begin(), newVc.end());
    if (isVorbis) {
        newCommentPkt.push_back(0x01);
    }
    headerPackets[0] = std::move(newCommentPkt);

    output.clear();
    output.reserve(input.size() + lyricsUtf8.size() + 256);

    uint32_t nextSeq = 0;
    OggPage p0 = bosPage;
    p0.sequence = nextSeq++;
    SerializeOggPage(p0, output);

    for (size_t i = 0; i < headerPackets.size(); ++i) {
        EmitOggPacketAsPages(headerPackets[i], serial, headerGranules[i], nextSeq, output);
    }

    for (size_t pi = consumedEndPage; pi < pages.size(); ++pi) {
        OggPage p = pages[pi];
        if (p.serial == serial) {
            p.sequence = nextSeq++;
        }
        SerializeOggPage(p, output);
    }
    return true;
}

// ── WAV (RIFF id3 chunk) ──────────────────────────────────────────────────────
inline bool RewriteWavWithLyrics(const std::vector<uint8_t>& input,
                                 const std::string& lyricsUtf8,
                                 std::vector<uint8_t>& output,
                                 std::string* errOut) {
    if (input.size() < 12 ||
        std::memcmp(input.data(), "RIFF", 4) != 0 ||
        std::memcmp(input.data() + 8, "WAVE", 4) != 0) {
        if (errOut) *errOut = "无效的 WAV 文件头";
        return false;
    }

    std::vector<uint8_t> existingId3;
    std::vector<uint8_t> body;
    body.reserve(input.size());

    size_t pos = 12;
    while (pos + 8 <= input.size()) {
        const uint8_t* id = input.data() + pos;
        uint32_t chunkSize = ReadLE32(input.data() + pos + 4);
        size_t padded = static_cast<size_t>(chunkSize) + (chunkSize & 1u);
        if (pos + 8u + chunkSize > input.size()) break;
        size_t nextPos = (pos + 8u + padded <= input.size()) ? (pos + 8u + padded) : (pos + 8u + chunkSize);

        bool isId3Chunk = (std::memcmp(id, "id3 ", 4) == 0 || std::memcmp(id, "ID3 ", 4) == 0);
        if (isId3Chunk) {
            if (existingId3.empty()) {
                existingId3.assign(input.begin() + static_cast<std::ptrdiff_t>(pos + 8),
                                   input.begin() + static_cast<std::ptrdiff_t>(pos + 8 + chunkSize));
            }
        } else {
            body.insert(body.end(),
                        input.begin() + static_cast<std::ptrdiff_t>(pos),
                        input.begin() + static_cast<std::ptrdiff_t>(nextPos));
            if ((nextPos - pos) & 1u) {
                body.push_back(0x00);
            }
        }
        pos = nextPos;
    }

    std::vector<uint8_t> newId3;
    if (!BuildUpdatedId3v2Tag(existingId3.empty() ? nullptr : existingId3.data(),
                              existingId3.size(),
                              lyricsUtf8,
                              newId3,
                              errOut)) {
        return false;
    }

    // 追加 id3  chunk
    body.push_back('i');
    body.push_back('d');
    body.push_back('3');
    body.push_back(' ');
    AppendLE32(body, static_cast<uint32_t>(newId3.size()));
    body.insert(body.end(), newId3.begin(), newId3.end());
    if (newId3.size() & 1u) {
        body.push_back(0x00);
    }

    uint64_t riffSize = 4u + body.size();
    if (riffSize > 0xFFFFFFFFu) {
        if (errOut) *errOut = "WAV 文件体积超出 RIFF 4GB 上限";
        return false;
    }

    output.clear();
    output.reserve(12 + body.size());
    output.push_back('R');
    output.push_back('I');
    output.push_back('F');
    output.push_back('F');
    AppendLE32(output, static_cast<uint32_t>(riffSize));
    output.push_back('W');
    output.push_back('A');
    output.push_back('V');
    output.push_back('E');
    output.insert(output.end(), body.begin(), body.end());
    return true;
}

inline bool ReadWholeFileW(const std::wstring& path,
                           std::vector<uint8_t>& out,
                           std::string* errCode,
                           std::string* errMsg) {
    HANDLE h = CreateFileW(path.c_str(),
                           GENERIC_READ,
                           FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
                           nullptr,
                           OPEN_EXISTING,
                           FILE_ATTRIBUTE_NORMAL,
                           nullptr);
    if (h == INVALID_HANDLE_VALUE) {
        DWORD e = GetLastError();
        if (errCode) *errCode = (e == ERROR_FILE_NOT_FOUND || e == ERROR_PATH_NOT_FOUND) ? "FILE_NOT_FOUND" : "READ_FAILED";
        if (errMsg) *errMsg = "无法读取目标音频文件（Win32 错误 " + std::to_string(e) + "）";
        return false;
    }
    LARGE_INTEGER sz = {};
    if (!GetFileSizeEx(h, &sz) || sz.QuadPart <= 0) {
        CloseHandle(h);
        if (errCode) *errCode = "EMPTY_FILE";
        if (errMsg) *errMsg = "目标音频文件为空或大小异常";
        return false;
    }
    if (sz.QuadPart > 512LL * 1024LL * 1024LL) {
        CloseHandle(h);
        if (errCode) *errCode = "FILE_TOO_LARGE";
        if (errMsg) *errMsg = "音频文件超过 512 MB 安全写入上限";
        return false;
    }

    out.resize(static_cast<size_t>(sz.QuadPart));
    size_t total = 0;
    while (total < out.size()) {
        DWORD want = static_cast<DWORD>((std::min)(static_cast<size_t>(4 * 1024 * 1024), out.size() - total));
        DWORD got = 0;
        if (!ReadFile(h, out.data() + total, want, &got, nullptr) || got == 0) {
            DWORD e = GetLastError();
            CloseHandle(h);
            if (errCode) *errCode = "READ_FAILED";
            if (errMsg) *errMsg = "读取音频文件中断（Win32 错误 " + std::to_string(e) + "）";
            return false;
        }
        total += got;
    }
    CloseHandle(h);
    return true;
}

inline bool WriteAllBytesToHandle(HANDLE h, const std::vector<uint8_t>& buf) {
    size_t total = 0;
    while (total < buf.size()) {
        DWORD want = static_cast<DWORD>((std::min)(static_cast<size_t>(4 * 1024 * 1024), buf.size() - total));
        DWORD wrote = 0;
        if (!WriteFile(h, buf.data() + total, want, &wrote, nullptr) || wrote != want) {
            return false;
        }
        total += wrote;
    }
    return FlushFileBuffers(h) != FALSE;
}

inline bool SafeWriteFileW(const std::wstring& targetPath,
                           const std::vector<uint8_t>& data,
                           std::string* errCode,
                           std::string* errMsg) {
    std::wstring tmpPath = targetPath + L".lf_tag_" + std::to_wstring(GetCurrentProcessId()) + L".tmp";

    HANDLE hTmp = CreateFileW(tmpPath.c_str(),
                              GENERIC_WRITE,
                              0,
                              nullptr,
                              CREATE_ALWAYS,
                              FILE_ATTRIBUTE_NORMAL,
                              nullptr);
    if (hTmp == INVALID_HANDLE_VALUE) {
        DWORD e = GetLastError();
        if (errCode) *errCode = (e == ERROR_ACCESS_DENIED) ? "ACCESS_DENIED" : "WRITE_FAILED";
        if (errMsg) *errMsg = "无法在音频目录创建临时文件（Win32 错误 " + std::to_string(e) + "）";
        return false;
    }
    bool tmpOk = WriteAllBytesToHandle(hTmp, data);
    CloseHandle(hTmp);
    if (!tmpOk) {
        DeleteFileW(tmpPath.c_str());
        if (errCode) *errCode = "WRITE_FAILED";
        if (errMsg) *errMsg = "写入临时音频文件失败，原文件未改动";
        return false;
    }

    if (MoveFileExW(tmpPath.c_str(), targetPath.c_str(), MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)) {
        return true;
    }

    DWORD moveErr = GetLastError();
    if (moveErr == ERROR_SHARING_VIOLATION || moveErr == ERROR_ACCESS_DENIED || moveErr == ERROR_LOCK_VIOLATION) {
        // 播放器以共享读写打开但未授予删除权限时，尝试原地覆盖写入
        HANDLE hDirect = CreateFileW(targetPath.c_str(),
                                     GENERIC_WRITE,
                                     FILE_SHARE_READ | FILE_SHARE_WRITE,
                                     nullptr,
                                     OPEN_EXISTING,
                                     FILE_ATTRIBUTE_NORMAL,
                                     nullptr);
        if (hDirect != INVALID_HANDLE_VALUE) {
            bool directOk = WriteAllBytesToHandle(hDirect, data) && (SetEndOfFile(hDirect) != FALSE);
            CloseHandle(hDirect);
            DeleteFileW(tmpPath.c_str());
            if (directOk) return true;
            if (errCode) *errCode = "WRITE_FAILED";
            if (errMsg) *errMsg = "覆盖写入音频文件失败";
            return false;
        }
        DeleteFileW(tmpPath.c_str());
        if (errCode) *errCode = "FILE_LOCKED";
        if (errMsg) *errMsg = "音频文件正被播放器占用，请先暂停或切换其他歌曲后再写入";
        return false;
    }

    DeleteFileW(tmpPath.c_str());
    if (errCode) *errCode = "REPLACE_FAILED";
    if (errMsg) *errMsg = "替换音频文件失败（Win32 错误 " + std::to_string(moveErr) + "）";
    return false;
}

}  // namespace detail

inline TagWriteResult WriteLyricsTagToAudioFile(const std::wstring& audioPath,
                                                const std::string& lyricsUtf8) {
    TagWriteResult res;
    if (audioPath.empty()) {
        res.errorCode = "INVALID_PATH";
        res.error = "音频文件路径为空";
        return res;
    }
    if (lyricsUtf8.empty()) {
        res.errorCode = "EMPTY_LYRICS";
        res.error = "待写入的歌词内容为空";
        return res;
    }

    std::wstring ext = detail::LowerExt(audioPath);
    if (ext == L".uc" || ext == L".uc!") {
        res.errorCode = "NOT_LOCAL_AUDIO";
        res.error = "流媒体缓存文件不支持写入元数据，仅本地音源可用";
        return res;
    }
    if (ext == L".ncm") {
        res.errorCode = "ENCRYPTED_NCM";
        res.error = "加密的 .ncm 文件不支持直接写入元数据";
        return res;
    }

    std::vector<uint8_t> input;
    if (!detail::ReadWholeFileW(audioPath, input, &res.errorCode, &res.error)) {
        return res;
    }

    std::vector<uint8_t> output;
    std::string fmtErr;

    size_t id3Skip = detail::MeasureLeadingId3v2Size(input);
    bool isFlac = (id3Skip + 4 <= input.size() && std::memcmp(input.data() + id3Skip, "fLaC", 4) == 0);
    bool isOgg = (input.size() >= 28 && std::memcmp(input.data(), "OggS", 4) == 0);
    bool isMp4 = (input.size() >= 12 && std::memcmp(input.data() + 4, "ftyp", 4) == 0);
    bool isWav = (input.size() >= 12 &&
                  std::memcmp(input.data(), "RIFF", 4) == 0 &&
                  std::memcmp(input.data() + 8, "WAVE", 4) == 0);
    bool isMp3 = (!isFlac && !isOgg && !isMp4 && !isWav) &&
                 (id3Skip > 0 ||
                  (input.size() >= 2 && input[0] == 0xFF && (input[1] & 0xE0) == 0xE0) ||
                  ext == L".mp3");

    bool rewritten = false;
    if (isFlac) {
        res.format = "flac";
        rewritten = detail::RewriteFlacWithLyrics(input, lyricsUtf8, output, &fmtErr);
    } else if (isMp3) {
        res.format = "mp3";
        rewritten = detail::RewriteMp3WithLyrics(input, lyricsUtf8, output, &fmtErr);
    } else if (isMp4) {
        res.format = "m4a";
        rewritten = detail::RewriteMp4WithLyrics(input, lyricsUtf8, output, &fmtErr);
    } else if (isOgg) {
        res.format = "ogg";
        rewritten = detail::RewriteOggWithLyrics(input, lyricsUtf8, output, &fmtErr);
    } else if (isWav) {
        res.format = "wav";
        rewritten = detail::RewriteWavWithLyrics(input, lyricsUtf8, output, &fmtErr);
    } else {
        res.errorCode = "UNSUPPORTED_FORMAT";
        res.error = "暂不支持该音频格式的元数据写入（支持 MP3 / FLAC / M4A / OGG / Opus / WAV）";
        return res;
    }

    if (!rewritten) {
        res.errorCode = "FORMAT_PARSE_ERROR";
        res.error = fmtErr.empty() ? "音频元数据解析或重打包失败" : fmtErr;
        return res;
    }

    if (!detail::SafeWriteFileW(audioPath, output, &res.errorCode, &res.error)) {
        return res;
    }

    res.ok = true;
    res.bytesWritten = output.size();
    return res;
}

}  // namespace lyricforge
