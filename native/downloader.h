#pragma once
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <winhttp.h>

#include <atomic>
#include <cstdint>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

namespace aligner {

struct DownloadTaskItem {
    std::wstring url;
    std::wstring destPath;
    std::string label;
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

private:
    mutable std::mutex mu_;
    DownloadProgress prog_;
    std::atomic<bool> cancelFlag_{false};
    std::thread worker_;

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
            if (!MoveFileExW(partPath.c_str(), item.destPath.c_str(), MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)) {
                DeleteFileW(partPath.c_str());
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
