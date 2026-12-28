#pragma once
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <winhttp.h>
#include <bcrypt.h>
#include <zlib.h>

#include <algorithm>
#include <atomic>
#include <cctype>
#include <cstdint>
#include <cstring>
#include <fstream>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

namespace aligner {

struct DownloadTaskItem {
    std::wstring url;
    std::wstring destPath;
    std::string label;
    std::string extractEntry;    // 非空时视下载文件为 ZIP 并提取该条目到 destPath
    std::string expectedSha256;  // 非空时对最终产出文件校验 SHA-256（小写十六进制）
};

struct DownloadProgress {
    bool active = false;
    bool done = false;
    bool failed = false;
    bool cancelled = false;
    int fileIndex = 0;
    int totalFiles = 0;
    uint64_t downloadedBytes = 0;
    uint64_t totalBytes = 0;
    std::string currentFile;
    std::string error;
};

class ModelDownloader {
public:
    ModelDownloader() = default;
    ~ModelDownloader() { CancelAndJoin(); }

    bool Start(std::vector<DownloadTaskItem> items) {
        CancelAndJoin();
        if (items.empty()) return false;
        cancelFlag_.store(false);
        {
            std::lock_guard<std::mutex> lk(mu_);
            prog_ = DownloadProgress{};
            prog_.active = true;
            prog_.totalFiles = static_cast<int>(items.size());
        }
        worker_ = std::thread([this, items = std::move(items)]() mutable {
            Run(items);
        });
        return true;
    }

    void Cancel() {
        cancelFlag_.store(true);
    }

    void CancelAndJoin() {
        cancelFlag_.store(true);
        if (worker_.joinable()) worker_.join();
    }

    DownloadProgress GetProgress() const {
        std::lock_guard<std::mutex> lk(mu_);
        return prog_;
    }

    static bool VerifyFileSha256(const std::wstring& path, const std::string& expectedHex, std::string& errOut) {
        if (expectedHex.empty()) return true;
        HANDLE h = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
        if (h == INVALID_HANDLE_VALUE) {
            errOut = "无法打开已下载文件进行哈希校验";
            return false;
        }
        BCRYPT_ALG_HANDLE hAlg = nullptr;
        BCRYPT_HASH_HANDLE hHash = nullptr;
        bool ok = false;
        std::string actualHex;
        do {
            if (BCryptOpenAlgorithmProvider(&hAlg, BCRYPT_SHA256_ALGORITHM, nullptr, 0) < 0) {
                errOut = "初始化 SHA-256 校验器失败";
                break;
            }
            if (BCryptCreateHash(hAlg, &hHash, nullptr, 0, nullptr, 0, 0) < 0) {
                errOut = "创建 SHA-256 哈希句柄失败";
                break;
            }
            std::vector<uint8_t> buf(65536);
            DWORD rd = 0;
            bool readOk = true;
            while (ReadFile(h, buf.data(), static_cast<DWORD>(buf.size()), &rd, nullptr) && rd > 0) {
                if (BCryptHashData(hHash, buf.data(), rd, 0) < 0) {
                    errOut = "计算 SHA-256 失败";
                    readOk = false;
                    break;
                }
            }
            if (!readOk) break;
            uint8_t digest[32] = {0};
            if (BCryptFinishHash(hHash, digest, sizeof(digest), 0) < 0) {
                errOut = "完成 SHA-256 计算失败";
                break;
            }
            static const char kHex[] = "0123456789abcdef";
            actualHex.resize(64);
            for (int i = 0; i < 32; ++i) {
                actualHex[i * 2] = kHex[(digest[i] >> 4) & 0xF];
                actualHex[i * 2 + 1] = kHex[digest[i] & 0xF];
            }
            std::string expLower = expectedHex;
            std::transform(expLower.begin(), expLower.end(), expLower.begin(), [](unsigned char c) {
                return static_cast<char>(std::tolower(c));
            });
            if (actualHex != expLower) {
                errOut = "文件 SHA-256 校验不匹配";
                break;
            }
            ok = true;
        } while (false);

        if (hHash) BCryptDestroyHash(hHash);
        if (hAlg) BCryptCloseAlgorithmProvider(hAlg, 0);
        CloseHandle(h);
        return ok;
    }

    static bool ExtractZipEntryToFile(const std::wstring& zipPath, const std::string& entryName,
                                      const std::wstring& outPath, std::string& errOut) {
        HANDLE hZip = CreateFileW(zipPath.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
        if (hZip == INVALID_HANDLE_VALUE) {
            errOut = "无法打开下载的 ZIP 文件";
            return false;
        }
        LARGE_INTEGER szLi = {};
        if (!GetFileSizeEx(hZip, &szLi) || szLi.QuadPart < 22) {
            CloseHandle(hZip);
            errOut = "ZIP 文件不完整";
            return false;
        }
        uint64_t fileSize = static_cast<uint64_t>(szLi.QuadPart);
        DWORD tailLen = static_cast<DWORD>((std::min<uint64_t>)(fileSize, 65557ULL));
        std::vector<uint8_t> tail(tailLen);
        LARGE_INTEGER off = {};
        off.QuadPart = static_cast<LONGLONG>(fileSize - tailLen);
        DWORD rd = 0;
        if (!SetFilePointerEx(hZip, off, nullptr, FILE_BEGIN) || !ReadFile(hZip, tail.data(), tailLen, &rd, nullptr) || rd != tailLen) {
            CloseHandle(hZip);
            errOut = "读取 ZIP 目录尾失败";
            return false;
        }
        int eocdPos = -1;
        for (int i = static_cast<int>(tailLen) - 22; i >= 0; --i) {
            if (ReadLe32(tail.data() + i) == 0x06054b50U) {
                eocdPos = i;
                break;
            }
        }
        if (eocdPos < 0) {
            CloseHandle(hZip);
            errOut = "无效的 ZIP 格式（缺少 EOCD）";
            return false;
        }
        uint32_t cdSize = ReadLe32(tail.data() + eocdPos + 12);
        uint32_t cdOffset = ReadLe32(tail.data() + eocdPos + 16);
        if (static_cast<uint64_t>(cdOffset) + cdSize > fileSize || cdSize > 32U * 1024U * 1024U) {
            CloseHandle(hZip);
            errOut = "ZIP 中央目录越界";
            return false;
        }
        std::vector<uint8_t> cd(cdSize);
        off.QuadPart = static_cast<LONGLONG>(cdOffset);
        if (!SetFilePointerEx(hZip, off, nullptr, FILE_BEGIN) || !ReadFile(hZip, cd.data(), cdSize, &rd, nullptr) || rd != cdSize) {
            CloseHandle(hZip);
            errOut = "读取 ZIP 中央目录失败";
            return false;
        }

        std::string targetNorm = entryName;
        std::replace(targetNorm.begin(), targetNorm.end(), '\\', '/');

        uint16_t method = 0;
        uint32_t compSize = 0, uncompSize = 0, lfhOffset = 0;
        bool found = false;
        size_t pos = 0;
        while (pos + 46 <= cd.size()) {
            if (ReadLe32(cd.data() + pos) != 0x02014b50U) break;
            uint16_t m = ReadLe16(cd.data() + pos + 10);
            uint32_t cs = ReadLe32(cd.data() + pos + 20);
            uint32_t us = ReadLe32(cd.data() + pos + 24);
            uint16_t nameLen = ReadLe16(cd.data() + pos + 28);
            uint16_t extraLen = ReadLe16(cd.data() + pos + 30);
            uint16_t commentLen = ReadLe16(cd.data() + pos + 32);
            uint32_t loff = ReadLe32(cd.data() + pos + 42);
            if (pos + 46 + nameLen > cd.size()) break;
            std::string name(reinterpret_cast<const char*>(cd.data() + pos + 46), nameLen);
            std::replace(name.begin(), name.end(), '\\', '/');
            if (name == targetNorm || (name.size() > targetNorm.size() && name.compare(name.size() - targetNorm.size(), targetNorm.size(), targetNorm) == 0)) {
                method = m;
                compSize = cs;
                uncompSize = us;
                lfhOffset = loff;
                found = true;
                break;
            }
            pos += 46 + nameLen + extraLen + commentLen;
        }
        if (!found) {
            CloseHandle(hZip);
            errOut = "ZIP 中未找到目标文件: " + entryName;
            return false;
        }

        uint8_t lfh[30] = {0};
        off.QuadPart = static_cast<LONGLONG>(lfhOffset);
        if (!SetFilePointerEx(hZip, off, nullptr, FILE_BEGIN) || !ReadFile(hZip, lfh, 30, &rd, nullptr) || rd != 30 ||
            ReadLe32(lfh) != 0x04034b50U) {
            CloseHandle(hZip);
            errOut = "读取 ZIP 本地文件头失败";
            return false;
        }
        uint16_t lfhNameLen = ReadLe16(lfh + 26);
        uint16_t lfhExtraLen = ReadLe16(lfh + 28);
        uint64_t dataOffset = static_cast<uint64_t>(lfhOffset) + 30ULL + lfhNameLen + lfhExtraLen;
        if (dataOffset + compSize > fileSize) {
            CloseHandle(hZip);
            errOut = "ZIP 压缩数据越界";
            return false;
        }
        off.QuadPart = static_cast<LONGLONG>(dataOffset);
        if (!SetFilePointerEx(hZip, off, nullptr, FILE_BEGIN)) {
            CloseHandle(hZip);
            errOut = "定位 ZIP 数据区失败";
            return false;
        }

        HANDLE hOut = CreateFileW(outPath.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
        if (hOut == INVALID_HANDLE_VALUE) {
            CloseHandle(hZip);
            errOut = "创建解压目标文件失败";
            return false;
        }

        bool ok = false;
        if (method == 0) {
            std::vector<uint8_t> buf(65536);
            uint32_t rem = compSize;
            ok = true;
            while (rem > 0) {
                DWORD chunk = (rem > buf.size()) ? static_cast<DWORD>(buf.size()) : rem;
                DWORD got = 0, wr = 0;
                if (!ReadFile(hZip, buf.data(), chunk, &got, nullptr) || got == 0 ||
                    !WriteFile(hOut, buf.data(), got, &wr, nullptr) || wr != got) {
                    ok = false;
                    errOut = "解压存储条目失败";
                    break;
                }
                rem -= got;
            }
        } else if (method == 8) {
            z_stream zs = {};
            if (inflateInit2(&zs, -MAX_WBITS) != Z_OK) {
                errOut = "初始化 zlib 解压失败";
            } else {
                std::vector<uint8_t> inBuf(65536);
                std::vector<uint8_t> outBuf(65536);
                uint32_t rem = compSize;
                uint64_t totalOut = 0;
                int zret = Z_OK;
                while (zret != Z_STREAM_END) {
                    if (zs.avail_in == 0) {
                        if (rem == 0) {
                            errOut = "ZIP Deflate 流提前结束";
                            break;
                        }
                        DWORD chunk = (rem > inBuf.size()) ? static_cast<DWORD>(inBuf.size()) : rem;
                        DWORD got = 0;
                        if (!ReadFile(hZip, inBuf.data(), chunk, &got, nullptr) || got == 0) {
                            errOut = "读取 ZIP 压缩数据失败";
                            break;
                        }
                        rem -= got;
                        zs.next_in = inBuf.data();
                        zs.avail_in = got;
                    }
                    zs.next_out = outBuf.data();
                    zs.avail_out = static_cast<uInt>(outBuf.size());
                    zret = inflate(&zs, Z_NO_FLUSH);
                    if (zret != Z_OK && zret != Z_STREAM_END) {
                        errOut = "ZIP Deflate 解压错误 (" + std::to_string(zret) + ")";
                        break;
                    }
                    DWORD produced = static_cast<DWORD>(outBuf.size() - zs.avail_out);
                    if (produced > 0) {
                        DWORD wr = 0;
                        if (!WriteFile(hOut, outBuf.data(), produced, &wr, nullptr) || wr != produced) {
                            errOut = "写入解压文件失败";
                            zret = Z_ERRNO;
                            break;
                        }
                        totalOut += produced;
                    }
                }
                inflateEnd(&zs);
                if (zret == Z_STREAM_END && (uncompSize == 0 || totalOut == uncompSize)) {
                    ok = true;
                } else if (errOut.empty()) {
                    errOut = "ZIP 解压尺寸不匹配";
                }
            }
        } else {
            errOut = "不支持的 ZIP 压缩方式: " + std::to_string(method);
        }

        CloseHandle(hOut);
        CloseHandle(hZip);
        if (!ok) DeleteFileW(outPath.c_str());
        return ok;
    }

private:
    mutable std::mutex mu_;
    DownloadProgress prog_;
    std::atomic<bool> cancelFlag_{false};
    std::thread worker_;

    static uint16_t ReadLe16(const uint8_t* p) {
        return static_cast<uint16_t>(p[0]) | (static_cast<uint16_t>(p[1]) << 8);
    }
    static uint32_t ReadLe32(const uint8_t* p) {
        return static_cast<uint32_t>(p[0]) |
               (static_cast<uint32_t>(p[1]) << 8) |
               (static_cast<uint32_t>(p[2]) << 16) |
               (static_cast<uint32_t>(p[3]) << 24);
    }

    static void EnsureParentDirs(const std::wstring& filePath) {
        size_t pos = 0;
        while ((pos = filePath.find_first_of(L"\\/", pos + 1)) != std::wstring::npos) {
            std::wstring sub = filePath.substr(0, pos);
            if (sub.size() >= 2 && sub.back() != L':') {
                CreateDirectoryW(sub.c_str(), nullptr);
            }
        }
    }

    bool DownloadSingleFile(const DownloadTaskItem& item, std::string& errOut) {
        EnsureParentDirs(item.destPath);
        std::wstring partPath = item.destPath + L".part";
        DeleteFileW(partPath.c_str());

        URL_COMPONENTSW uc = {};
        uc.dwStructSize = sizeof(uc);
        wchar_t hostBuf[256] = {0};
        wchar_t pathBuf[2048] = {0};
        uc.lpszHostName = hostBuf;
        uc.dwHostNameLength = 256;
        uc.lpszUrlPath = pathBuf;
        uc.dwUrlPathLength = 2048;

        if (!WinHttpCrackUrl(item.url.c_str(), 0, 0, &uc)) {
            errOut = "无效的下载地址";
            return false;
        }

        HINTERNET hSession = WinHttpOpen(
            L"LyricForge/1.0", WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0
        );
        if (!hSession) {
            errOut = "WinHttpOpen 失败";
            return false;
        }

        // 允许自动跟随重定向（GitHub Releases / HF / 镜像站必需）
        DWORD redirectPolicy = WINHTTP_OPTION_REDIRECT_POLICY_ALWAYS;
        WinHttpSetOption(hSession, WINHTTP_OPTION_REDIRECT_POLICY, &redirectPolicy, sizeof(redirectPolicy));
        WinHttpSetTimeouts(hSession, 15000, 15000, 30000, 60000);

        HINTERNET hConnect = WinHttpConnect(hSession, uc.lpszHostName, uc.nPort, 0);
        if (!hConnect) {
            WinHttpCloseHandle(hSession);
            errOut = "连接服务器失败";
            return false;
        }

        DWORD flags = (uc.nScheme == INTERNET_SCHEME_HTTPS) ? WINHTTP_FLAG_SECURE : 0;
        HINTERNET hReq = WinHttpOpenRequest(
            hConnect, L"GET", uc.lpszUrlPath, nullptr,
            WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, flags
        );
        if (!hReq) {
            WinHttpCloseHandle(hConnect);
            WinHttpCloseHandle(hSession);
            errOut = "创建 HTTP 请求失败";
            return false;
        }

        bool ok = false;
        HANDLE hOut = INVALID_HANDLE_VALUE;
        do {
            if (!WinHttpSendRequest(hReq, WINHTTP_NO_ADDITIONAL_HEADERS, 0, WINHTTP_NO_REQUEST_DATA, 0, 0, 0) ||
                !WinHttpReceiveResponse(hReq, nullptr)) {
                errOut = "网络请求失败 (code=" + std::to_string(GetLastError()) + ")";
                break;
            }

            DWORD statusCode = 0, scSize = sizeof(statusCode);
            WinHttpQueryHeaders(hReq, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                                WINHTTP_HEADER_NAME_BY_INDEX, &statusCode, &scSize, WINHTTP_NO_HEADER_INDEX);
            if (statusCode < 200 || statusCode >= 300) {
                errOut = "服务器返回 HTTP " + std::to_string(statusCode);
                break;
            }

            wchar_t clBuf[64] = {0};
            DWORD clSize = sizeof(clBuf);
            uint64_t contentLen = 0;
            if (WinHttpQueryHeaders(hReq, WINHTTP_QUERY_CONTENT_LENGTH,
                                    WINHTTP_HEADER_NAME_BY_INDEX, clBuf, &clSize, WINHTTP_NO_HEADER_INDEX)) {
                contentLen = _wcstoui64(clBuf, nullptr, 10);
            }
            {
                std::lock_guard<std::mutex> lk(mu_);
                prog_.downloadedBytes = 0;
                prog_.totalBytes = contentLen;
            }

            hOut = CreateFileW(partPath.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
            if (hOut == INVALID_HANDLE_VALUE) {
                errOut = "无法创建本地临时文件";
                break;
            }

            std::vector<char> buf(65536);
            uint64_t totalRead = 0;
            bool writeErr = false;
            while (!cancelFlag_.load()) {
                DWORD avail = 0;
                if (!WinHttpQueryDataAvailable(hReq, &avail)) {
                    errOut = "读取响应流失败";
                    writeErr = true;
                    break;
                }
                if (avail == 0) break;
                DWORD toRead = (avail > buf.size()) ? static_cast<DWORD>(buf.size()) : avail;
                DWORD rd = 0;
                if (!WinHttpReadData(hReq, buf.data(), toRead, &rd)) {
                    errOut = "下载数据中断";
                    writeErr = true;
                    break;
                }
                if (rd == 0) break;
                DWORD wr = 0;
                if (!WriteFile(hOut, buf.data(), rd, &wr, nullptr) || wr != rd) {
                    errOut = "写入磁盘失败";
                    writeErr = true;
                    break;
                }
                totalRead += rd;
                {
                    std::lock_guard<std::mutex> lk(mu_);
                    prog_.downloadedBytes = totalRead;
                }
            }

            CloseHandle(hOut);
            hOut = INVALID_HANDLE_VALUE;

            if (cancelFlag_.load()) {
                DeleteFileW(partPath.c_str());
                errOut = "已取消下载";
                break;
            }
            if (writeErr) {
                DeleteFileW(partPath.c_str());
                break;
            }
            if (contentLen > 0 && totalRead < contentLen) {
                DeleteFileW(partPath.c_str());
                errOut = "下载文件不完整";
                break;
            }
            std::wstring finalStagePath = partPath;
            if (!item.extractEntry.empty()) {
                std::wstring extractPath = item.destPath + L".extract";
                DeleteFileW(extractPath.c_str());
                bool extOk = ExtractZipEntryToFile(partPath, item.extractEntry, extractPath, errOut);
                DeleteFileW(partPath.c_str());
                if (!extOk) break;
                finalStagePath = extractPath;
            }
            if (!item.expectedSha256.empty()) {
                if (!VerifyFileSha256(finalStagePath, item.expectedSha256, errOut)) {
                    DeleteFileW(finalStagePath.c_str());
                    break;
                }
            }
            if (!MoveFileExW(finalStagePath.c_str(), item.destPath.c_str(), MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)) {
                DeleteFileW(finalStagePath.c_str());
                errOut = "保存模型文件失败";
                break;
            }
            ok = true;
        } while (false);

        if (hOut != INVALID_HANDLE_VALUE) CloseHandle(hOut);
        WinHttpCloseHandle(hReq);
        WinHttpCloseHandle(hConnect);
        WinHttpCloseHandle(hSession);
        return ok;
    }

    void Run(const std::vector<DownloadTaskItem>& items) {
        for (size_t i = 0; i < items.size(); ++i) {
            if (cancelFlag_.load()) break;
            {
                std::lock_guard<std::mutex> lk(mu_);
                prog_.fileIndex = static_cast<int>(i);
                prog_.currentFile = items[i].label;
                prog_.downloadedBytes = 0;
                prog_.totalBytes = 0;
            }
            std::string err;
            if (!DownloadSingleFile(items[i], err)) {
                std::lock_guard<std::mutex> lk(mu_);
                prog_.active = false;
                prog_.cancelled = cancelFlag_.load();
                prog_.failed = !prog_.cancelled;
                prog_.error = err;
                return;
            }
        }
        std::lock_guard<std::mutex> lk(mu_);
        prog_.active = false;
        prog_.done = !cancelFlag_.load();
        prog_.cancelled = cancelFlag_.load();
    }
};

}  // namespace aligner
