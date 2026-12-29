#pragma once
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <winhttp.h>

#include "audio_decoder.h"
#include "local_asr/nvs_engine.h"
#include "local_asr/vocal_cache.h"
#include "mini_json.h"
#include "mp3_encoder.h"

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cstdint>
#include <cstring>
#include <memory>
#include <mutex>
#include <sstream>
#include <string>
#include <thread>
#include <unordered_map>
#include <utility>
#include <vector>

namespace lyricforge {

inline std::wstring Utf8ToWideHttp(const std::string& s) {
    if (s.empty()) return L"";
    int n = MultiByteToWideChar(CP_UTF8, 0, s.c_str(), static_cast<int>(s.size()), nullptr, 0);
    if (n <= 0) return L"";
    std::wstring out(n, L'\0');
    MultiByteToWideChar(CP_UTF8, 0, s.c_str(), static_cast<int>(s.size()), &out[0], n);
    return out;
}

inline std::string WideToUtf8Http(const std::wstring& s) {
    if (s.empty()) return "";
    int n = WideCharToMultiByte(CP_UTF8, 0, s.c_str(), static_cast<int>(s.size()), nullptr, 0, nullptr, nullptr);
    if (n <= 0) return "";
    std::string out(n, '\0');
    WideCharToMultiByte(CP_UTF8, 0, s.c_str(), static_cast<int>(s.size()), &out[0], n, nullptr, nullptr);
    return out;
}

inline std::string TrimStr(const std::string& s) {
    size_t a = 0;
    while (a < s.size() && (s[a] == ' ' || s[a] == '\t' || s[a] == '\r' || s[a] == '\n')) ++a;
    size_t b = s.size();
    while (b > a && (s[b - 1] == ' ' || s[b - 1] == '\t' || s[b - 1] == '\r' || s[b - 1] == '\n')) --b;
    return s.substr(a, b - a);
}

inline std::string ToLowerAscii(std::string s) {
    for (char& c : s) {
        if (c >= 'A' && c <= 'Z') c = static_cast<char>(c - 'A' + 'a');
    }
    return s;
}

inline std::string ToUpperAscii(std::string s) {
    for (char& c : s) {
        if (c >= 'a' && c <= 'z') c = static_cast<char>(c - 'a' + 'A');
    }
    return s;
}

inline bool StartsWithIgnoreCase(const std::string& s, const std::string& prefix) {
    if (s.size() < prefix.size()) return false;
    for (size_t i = 0; i < prefix.size(); ++i) {
        char a = s[i];
        char b = prefix[i];
        if (a >= 'A' && a <= 'Z') a = static_cast<char>(a - 'A' + 'a');
        if (b >= 'A' && b <= 'Z') b = static_cast<char>(b - 'A' + 'a');
        if (a != b) return false;
    }
    return true;
}

inline void ReplaceAllInPlace(std::string& target, const std::string& from, const std::string& to) {
    if (from.empty()) return;
    size_t count = 0;
    size_t pos = 0;
    while ((pos = target.find(from, pos)) != std::string::npos) {
        ++count;
        pos += from.size();
    }
    if (count == 0) return;

    std::string result;
    if (to.size() >= from.size()) {
        result.reserve(target.size() + count * (to.size() - from.size()));
    } else {
        result.reserve(target.size() - count * (from.size() - to.size()));
    }

    size_t last = 0;
    pos = 0;
    while ((pos = target.find(from, last)) != std::string::npos) {
        result.append(target, last, pos - last);
        result.append(to);
        last = pos + from.size();
    }
    result.append(target, last, target.size() - last);
    target.swap(result);
}

// 维护 1~3 字节 UTF-8 不完整尾字节暂存：
// 保证输出的 validOut 仅包含完整 UTF-8 字符序列；不完整尾字节留在 pending 中等待下次拼接
inline void SplitUtf8Boundary(std::string& pending, const char* data, size_t len, std::string& validOut) {
    validOut.clear();
    if (len == 0 && pending.empty()) return;

    std::string buf;
    buf.reserve(pending.size() + len);
    buf.append(pending);
    if (data && len > 0) buf.append(data, len);
    pending.clear();

    if (buf.empty()) return;

    size_t n = buf.size();
    size_t cont = 0;
    while (cont < 3 && cont < n) {
        unsigned char c = static_cast<unsigned char>(buf[n - 1 - cont]);
        if ((c & 0xC0) == 0x80) {
            ++cont;
        } else {
            break;
        }
    }

    size_t cut = n;
    if (cont < n) {
        size_t leadPos = n - 1 - cont;
        unsigned char lead = static_cast<unsigned char>(buf[leadPos]);
        size_t expected = 1;
        if ((lead & 0x80) == 0x00) expected = 1;
        else if ((lead & 0xE0) == 0xC0) expected = 2;
        else if ((lead & 0xF0) == 0xE0) expected = 3;
        else if ((lead & 0xF8) == 0xF0) expected = 4;
        else expected = 1;

        size_t have = n - leadPos;
        if (have < expected) {
            cut = leadPos;
        }
    }

    if (cut < n) {
        pending.assign(buf, cut, n - cut);
        buf.resize(cut);
    }
    validOut.swap(buf);
}

struct HttpAudioSourceSpec {
    bool present = false;
    std::string songId;
    std::wstring audioPath;
    std::wstring cacheDir;
    int targetSampleRate = 16000;
    int bitrateKbps = 40;
    int maxDurationSec = 600;
    bool useVocalSep = false;
    std::string nvsModel;
    std::wstring nvsDir;
    std::wstring vocalCacheDir;
    // 上传编码模式："base64"（默认，替换 body 中 {{AUDIO_BASE64}}）| "multipart" | "binary"
    std::string bodyMode = "base64";
    std::string fileFieldName = "file";
    std::string fileName = "audio.mp3";
    std::string contentType = "audio/mpeg";
    std::vector<std::pair<std::string, std::string>> formFields;
};

struct HttpRequestSpec {
    std::string method = "POST";
    std::string url;
    std::vector<std::pair<std::string, std::string>> headers;
    std::string body;
    std::string proxyMode = "system";
    std::string proxyUrl;
    int connectTimeoutMs = 15000;
    int sendTimeoutMs = 30000;
    int receiveTimeoutMs = 120000;
    HttpAudioSourceSpec audioSource;
};

struct HttpAudioInfo {
    bool valid = false;
    int durationMs = 0;
    size_t mp3Bytes = 0;
    int sampleRate = 16000;
    int bitrateKbps = 40;
};

struct HttpRequestState {
    int reqId = 0;
    std::atomic<bool> cancelled{false};
    std::atomic<bool> finished{false};
    std::atomic<bool> threadExited{false};

    // WinHTTP 异步事件与完成状态（仅由所属工作线程拥有并关闭 HINTERNET 句柄，彻底杜绝跨线程 TOCTOU / double-close）
    HANDLE hOpEvent = nullptr;
    HANDLE hCancelEvent = nullptr;
    HANDLE hReqClosedEvent = nullptr;
    std::atomic<DWORD> asyncOpError{0};
    std::atomic<DWORD> asyncOpBytes{0};
    bool reqCallbackInstalled = false;

    std::mutex mu;
    std::string state = "connecting";  // preparing_audio | connecting | streaming | done | error | cancelled
    int status = 0;
    std::vector<std::pair<std::string, std::string>> responseHeaders;
    std::vector<std::string> chunks;
    std::string utf8Pending;
    std::string error;
    std::string errorCode;
    HttpAudioInfo audioInfo;
    std::chrono::steady_clock::time_point finishedAt;

    std::mutex handleMu;
    HINTERNET hSession = nullptr;
    HINTERNET hConnect = nullptr;
    HINTERNET hRequest = nullptr;

    HttpRequestState() {
        hOpEvent = CreateEventW(nullptr, FALSE, FALSE, nullptr);         // auto-reset
        hCancelEvent = CreateEventW(nullptr, TRUE, FALSE, nullptr);     // manual-reset
        hReqClosedEvent = CreateEventW(nullptr, TRUE, FALSE, nullptr);  // manual-reset
    }

    ~HttpRequestState() {
        CloseHandles();
        if (hOpEvent) { CloseHandle(hOpEvent); hOpEvent = nullptr; }
        if (hCancelEvent) { CloseHandle(hCancelEvent); hCancelEvent = nullptr; }
        if (hReqClosedEvent) { CloseHandle(hReqClosedEvent); hReqClosedEvent = nullptr; }
    }

    bool EventsValid() const {
        return hOpEvent != nullptr && hCancelEvent != nullptr && hReqClosedEvent != nullptr;
    }

    void CloseHandlesLocked() {
        if (hRequest) { WinHttpCloseHandle(hRequest); hRequest = nullptr; }
        if (hConnect) { WinHttpCloseHandle(hConnect); hConnect = nullptr; }
        if (hSession) { WinHttpCloseHandle(hSession); hSession = nullptr; }
    }

    void CloseHandles() {
        std::lock_guard<std::mutex> lk(handleMu);
        CloseHandlesLocked();
    }

    void CloseHandlesAndWaitCallback() {
        bool waitCallback = false;
        {
            std::lock_guard<std::mutex> lk(handleMu);
            waitCallback = reqCallbackInstalled && (hRequest != nullptr);
            CloseHandlesLocked();
            reqCallbackInstalled = false;
        }
        if (waitCallback && hReqClosedEvent) {
            // 等待 WINHTTP_CALLBACK_STATUS_HANDLE_CLOSING，确保 WinHTTP 不再持有 dwContext 指针
            WaitForSingleObject(hReqClosedEvent, 15000);
        }
    }
};

inline void CALLBACK WinHttpAsyncCallback(
    HINTERNET /*hInternet*/,
    DWORD_PTR dwContext,
    DWORD dwInternetStatus,
    LPVOID lpvStatusInformation,
    DWORD dwStatusInformationLength) {
    if (dwContext == 0) return;
    auto* req = reinterpret_cast<HttpRequestState*>(dwContext);

    switch (dwInternetStatus) {
        case WINHTTP_CALLBACK_STATUS_SENDREQUEST_COMPLETE:
        case WINHTTP_CALLBACK_STATUS_HEADERS_AVAILABLE:
            req->asyncOpError.store(0);
            if (req->hOpEvent) SetEvent(req->hOpEvent);
            break;

        case WINHTTP_CALLBACK_STATUS_WRITE_COMPLETE: {
            DWORD written = (lpvStatusInformation && dwStatusInformationLength >= sizeof(DWORD))
                                ? *static_cast<const DWORD*>(lpvStatusInformation)
                                : 0;
            req->asyncOpBytes.store(written);
            req->asyncOpError.store(0);
            if (req->hOpEvent) SetEvent(req->hOpEvent);
            break;
        }

        case WINHTTP_CALLBACK_STATUS_DATA_AVAILABLE: {
            DWORD avail = (lpvStatusInformation && dwStatusInformationLength >= sizeof(DWORD))
                              ? *static_cast<const DWORD*>(lpvStatusInformation)
                              : 0;
            req->asyncOpBytes.store(avail);
            req->asyncOpError.store(0);
            if (req->hOpEvent) SetEvent(req->hOpEvent);
            break;
        }

        case WINHTTP_CALLBACK_STATUS_READ_COMPLETE:
            req->asyncOpBytes.store(dwStatusInformationLength);
            req->asyncOpError.store(0);
            if (req->hOpEvent) SetEvent(req->hOpEvent);
            break;

        case WINHTTP_CALLBACK_STATUS_REQUEST_ERROR: {
            DWORD err = ERROR_WINHTTP_OPERATION_CANCELLED;
            if (lpvStatusInformation && dwStatusInformationLength >= sizeof(WINHTTP_ASYNC_RESULT)) {
                err = static_cast<const WINHTTP_ASYNC_RESULT*>(lpvStatusInformation)->dwError;
            }
            req->asyncOpError.store(err ? err : ERROR_WINHTTP_OPERATION_CANCELLED);
            if (req->hOpEvent) SetEvent(req->hOpEvent);
            break;
        }

        case WINHTTP_CALLBACK_STATUS_HANDLE_CLOSING:
            if (req->hReqClosedEvent) SetEvent(req->hReqClosedEvent);
            break;

        default:
            break;
    }
}

class AsyncHttpClient {
public:
    AsyncHttpClient() = default;
    ~AsyncHttpClient() { StopAll(); }

    void StopAll() {
        std::vector<std::shared_ptr<HttpRequestState>> active;
        std::vector<WorkerEntry> entries;
        {
            std::lock_guard<std::mutex> lk(mapMu_);
            for (auto& kv : requests_) {
                kv.second->cancelled.store(true);
                if (kv.second->hCancelEvent) SetEvent(kv.second->hCancelEvent);
                active.push_back(kv.second);
            }
            requests_.clear();
            entries.swap(workers_);
        }
        for (auto& w : entries) {
            if (w.req) {
                w.req->cancelled.store(true);
                if (w.req->hCancelEvent) SetEvent(w.req->hCancelEvent);
            }
            if (w.thread.joinable()) w.thread.join();
        }
    }

    int ActiveCount() {
        std::lock_guard<std::mutex> lk(mapMu_);
        int count = 0;
        for (const auto& kv : requests_) {
            if (!kv.second->finished.load()) ++count;
        }
        return count;
    }

    std::string Start(const std::string& reqJson) {
        GcStaleRequests();

        JsonValue root;
        std::string parseErr;
        if (!JsonParser::Parse(reqJson, root, &parseErr) || !root.IsObject()) {
            return "{\"ok\":false,\"error\":\"" + JsonEscape("请求 JSON 解析失败: " + parseErr) + "\"}";
        }

        HttpRequestSpec spec;
        spec.method = ToUpperAscii(TrimStr(root.GetString("method", "POST")));
        if (spec.method.empty()) spec.method = "POST";
        spec.url = TrimStr(root.GetString("url", ""));
        if (spec.url.empty()) {
            return "{\"ok\":false,\"error\":\"请求 URL 不能为空\"}";
        }
        spec.body = root.GetString("body", "");

        if (const JsonValue* hdrObj = root.Find("headers")) {
            if (hdrObj->IsObject()) {
                for (const auto& kv : hdrObj->objVal) {
                    if (kv.second.IsString()) {
                        spec.headers.emplace_back(kv.first, kv.second.strVal);
                    }
                }
            }
        }

        if (const JsonValue* proxyObj = root.Find("proxy")) {
            if (proxyObj->IsObject()) {
                spec.proxyMode = ToLowerAscii(TrimStr(proxyObj->GetString("mode", "system")));
                spec.proxyUrl = TrimStr(proxyObj->GetString("url", ""));
            }
        }
        if (spec.proxyMode.empty()) spec.proxyMode = "system";

        if (const JsonValue* toObj = root.Find("timeoutMs")) {
            if (toObj->IsObject()) {
                spec.connectTimeoutMs = (std::max)(1000, toObj->GetInt("connect", 15000));
                spec.sendTimeoutMs = (std::max)(1000, toObj->GetInt("send", 30000));
                spec.receiveTimeoutMs = (std::max)(1000, toObj->GetInt("receive", 120000));
            }
        }

        if (const JsonValue* audioObj = root.Find("audioSource")) {
            if (audioObj->IsObject()) {
                spec.audioSource.present = true;
                spec.audioSource.songId = audioObj->GetString("songId", "");
                spec.audioSource.audioPath = Utf8ToWideHttp(audioObj->GetString("audioPath", ""));
                spec.audioSource.cacheDir = Utf8ToWideHttp(audioObj->GetString("cacheDir", ""));
                int sr = audioObj->GetInt("targetSampleRate", 16000);
                if (sr <= 0) sr = 16000;
                spec.audioSource.targetSampleRate = (std::max)(8000, (std::min)(sr, 48000));
                spec.audioSource.bitrateKbps = audioObj->GetInt("bitrateKbps", 40);
                if (spec.audioSource.bitrateKbps <= 0) spec.audioSource.bitrateKbps = 40;
                int maxDur = audioObj->GetInt("maxDurationSec", 600);
                if (maxDur <= 0) maxDur = 600;
                spec.audioSource.maxDurationSec = (std::max)(1, (std::min)(maxDur, 1800));
                spec.audioSource.useVocalSep = audioObj->GetBool("useVocalSep", false);
                spec.audioSource.nvsModel = audioObj->GetString("nvsModel", "");
                spec.audioSource.nvsDir = Utf8ToWideHttp(audioObj->GetString("nvsDir", ""));
                spec.audioSource.vocalCacheDir = Utf8ToWideHttp(audioObj->GetString("vocalCacheDir", ""));
                std::string bm = ToLowerAscii(TrimStr(audioObj->GetString("bodyMode", "base64")));
                if (bm == "multipart" || bm == "binary") {
                    spec.audioSource.bodyMode = bm;
                } else {
                    spec.audioSource.bodyMode = "base64";
                }
                std::string ffn = TrimStr(audioObj->GetString("fileFieldName", "file"));
                if (!ffn.empty()) spec.audioSource.fileFieldName = ffn;
                std::string fn = TrimStr(audioObj->GetString("fileName", "audio.mp3"));
                if (!fn.empty()) spec.audioSource.fileName = fn;
                std::string ct = TrimStr(audioObj->GetString("contentType", "audio/mpeg"));
                if (!ct.empty()) spec.audioSource.contentType = ct;
                if (const JsonValue* fieldsVal = audioObj->Find("formFields")) {
                    if (fieldsVal->IsArray()) {
                        for (const auto& item : fieldsVal->arrVal) {
                            if (!item.IsObject()) continue;
                            std::string k = item.GetString("name", "");
                            std::string v = item.GetString("value", "");
                            if (!k.empty()) spec.audioSource.formFields.emplace_back(k, v);
                        }
                    } else if (fieldsVal->IsObject()) {
                        for (const auto& kv : fieldsVal->objVal) {
                            if (kv.second.IsString()) {
                                spec.audioSource.formFields.emplace_back(kv.first, kv.second.strVal);
                            } else if (kv.second.IsBool()) {
                                spec.audioSource.formFields.emplace_back(kv.first, kv.second.boolVal ? "true" : "false");
                            } else if (kv.second.IsNumber()) {
                                std::ostringstream ns;
                                ns << kv.second.numVal;
                                spec.audioSource.formFields.emplace_back(kv.first, ns.str());
                            }
                        }
                    }
                }
            }
        }

        auto reqState = std::make_shared<HttpRequestState>();
        if (!reqState->EventsValid()) {
            return "{\"ok\":false,\"error\":\"创建同步事件句柄失败\"}";
        }

        int reqId = 0;
        {
            std::lock_guard<std::mutex> lk(mapMu_);
            reqId = nextReqId_++;
            reqState->reqId = reqId;
            reqState->state = spec.audioSource.present ? "preparing_audio" : "connecting";
            requests_[reqId] = reqState;
            std::thread th([reqState, spec = std::move(spec)]() mutable {
                RunRequest(reqState, spec);
                reqState->threadExited.store(true);
            });
            workers_.push_back(WorkerEntry{std::move(th), reqState});
        }

        return "{\"ok\":true,\"reqId\":" + std::to_string(reqId) + "}";
    }

    std::string Poll(int reqId) {
        std::shared_ptr<HttpRequestState> req;
        {
            std::lock_guard<std::mutex> lk(mapMu_);
            auto it = requests_.find(reqId);
            if (reqId > 0 && it != requests_.end()) {
                req = it->second;
            }
        }

        if (!req) {
            std::ostringstream oss;
            oss << "{\"ok\":false,\"reqId\":" << reqId
                << ",\"state\":\"cancelled\",\"status\":0,\"headers\":{},\"chunks\":[]"
                << ",\"error\":\"" << JsonEscape("请求不存在或已结束") << "\""
                << ",\"errorCode\":\"NOT_FOUND\",\"audioInfo\":null}";
            return oss.str();
        }

        std::string curState;
        int curStatus = 0;
        std::vector<std::pair<std::string, std::string>> curHeaders;
        std::vector<std::string> curChunks;
        std::string curErr;
        std::string curErrCode;
        HttpAudioInfo curAudioInfo;
        bool isTerminal = false;

        {
            std::lock_guard<std::mutex> lk(req->mu);
            curState = req->state;
            curStatus = req->status;
            curHeaders = req->responseHeaders;
            curChunks.swap(req->chunks);
            curErr = req->error;
            curErrCode = req->errorCode;
            curAudioInfo = req->audioInfo;
            isTerminal = (curState == "done" || curState == "error" || curState == "cancelled");
        }

        if (isTerminal) {
            std::lock_guard<std::mutex> lk(mapMu_);
            requests_.erase(reqId);
            ReapFinishedWorkersLocked();
        }

        std::ostringstream oss;
        oss << "{\"ok\":true,\"reqId\":" << reqId
            << ",\"state\":\"" << JsonEscape(curState) << "\""
            << ",\"status\":" << curStatus
            << ",\"headers\":{";
        for (size_t i = 0; i < curHeaders.size(); ++i) {
            if (i > 0) oss << ',';
            oss << "\"" << JsonEscape(curHeaders[i].first) << "\":\"" << JsonEscape(curHeaders[i].second) << "\"";
        }
        oss << "},\"chunks\":[";
        for (size_t i = 0; i < curChunks.size(); ++i) {
            if (i > 0) oss << ',';
            oss << "\"" << JsonEscape(curChunks[i]) << "\"";
        }
        oss << "],\"error\":\"" << JsonEscape(curErr) << "\""
            << ",\"errorCode\":\"" << JsonEscape(curErrCode) << "\"";
        if (curAudioInfo.valid) {
            oss << ",\"audioInfo\":{\"durationMs\":" << curAudioInfo.durationMs
                << ",\"mp3Bytes\":" << curAudioInfo.mp3Bytes
                << ",\"sampleRate\":" << curAudioInfo.sampleRate
                << ",\"bitrateKbps\":" << curAudioInfo.bitrateKbps << "}";
        } else {
            oss << ",\"audioInfo\":null";
        }
        oss << "}";
        return oss.str();
    }

    std::string Cancel(int reqId) {
        std::shared_ptr<HttpRequestState> req;
        {
            std::lock_guard<std::mutex> lk(mapMu_);
            auto it = requests_.find(reqId);
            if (reqId > 0 && it != requests_.end()) {
                req = it->second;
            }
        }
        if (req) {
            req->cancelled.store(true);
            {
                std::lock_guard<std::mutex> lk(req->mu);
                if (req->state != "done" && req->state != "error") {
                    req->state = "cancelled";
                    req->finishedAt = std::chrono::steady_clock::now();
                }
            }
            if (req->hCancelEvent) SetEvent(req->hCancelEvent);
        }
        return "{\"ok\":true}";
    }

private:
    struct WorkerEntry {
        std::thread thread;
        std::shared_ptr<HttpRequestState> req;
    };

    std::mutex mapMu_;
    int nextReqId_ = 1;
    std::unordered_map<int, std::shared_ptr<HttpRequestState>> requests_;
    std::vector<WorkerEntry> workers_;

    void ReapFinishedWorkersLocked() {
        for (auto it = workers_.begin(); it != workers_.end();) {
            if (it->req && it->req->threadExited.load()) {
                if (it->thread.joinable()) it->thread.join();
                it = workers_.erase(it);
            } else {
                ++it;
            }
        }
    }

    void GcStaleRequests() {
        std::lock_guard<std::mutex> lk(mapMu_);
        auto now = std::chrono::steady_clock::now();
        for (auto it = requests_.begin(); it != requests_.end();) {
            if (it->second->finished.load()) {
                std::lock_guard<std::mutex> rlk(it->second->mu);
                auto age = std::chrono::duration_cast<std::chrono::seconds>(now - it->second->finishedAt).count();
                if (age >= 60) {
                    it = requests_.erase(it);
                    continue;
                }
            }
            ++it;
        }
        ReapFinishedWorkersLocked();
    }

    static void SetError(const std::shared_ptr<HttpRequestState>& req,
                         const std::string& errCode,
                         const std::string& errMsg) {
        std::lock_guard<std::mutex> lk(req->mu);
        if (req->cancelled.load()) {
            req->state = "cancelled";
        } else {
            req->state = "error";
            req->status = 0;
            req->errorCode = errCode;
            req->error = errMsg;
        }
        req->finishedAt = std::chrono::steady_clock::now();
        req->finished.store(true);
    }

    static void SetCancelled(const std::shared_ptr<HttpRequestState>& req) {
        std::lock_guard<std::mutex> lk(req->mu);
        req->state = "cancelled";
        req->finishedAt = std::chrono::steady_clock::now();
        req->finished.store(true);
    }

    static bool WaitAsyncOp(const std::shared_ptr<HttpRequestState>& req, DWORD& outErr) {
        outErr = 0;
        if (req->cancelled.load()) return false;
        HANDLE events[2] = {req->hOpEvent, req->hCancelEvent};
        DWORD res = WaitForMultipleObjects(2, events, FALSE, INFINITE);
        if (res != WAIT_OBJECT_0 || req->cancelled.load()) {
            return false;
        }
        outErr = req->asyncOpError.load();
        return true;
    }

    static void ParseRawHeaders(const std::wstring& rawHeaders,
                                std::vector<std::pair<std::string, std::string>>& out) {
        out.clear();
        std::string utf8 = WideToUtf8Http(rawHeaders);
        size_t pos = 0;
        bool firstLine = true;
        while (pos < utf8.size()) {
            size_t eol = utf8.find("\r\n", pos);
            if (eol == std::string::npos) eol = utf8.size();
            std::string line = utf8.substr(pos, eol - pos);
            pos = (eol + 2 <= utf8.size()) ? (eol + 2) : utf8.size();
            if (line.empty()) continue;
            if (firstLine) {
                firstLine = false;
                if (StartsWithIgnoreCase(line, "HTTP/")) continue;
            }
            size_t colon = line.find(':');
            if (colon == std::string::npos) continue;
            std::string key = ToLowerAscii(TrimStr(line.substr(0, colon)));
            std::string val = TrimStr(line.substr(colon + 1));
            if (key.empty()) continue;
            bool updated = false;
            for (auto& kv : out) {
                if (kv.first == key) {
                    kv.second = val;
                    updated = true;
                    break;
                }
            }
            if (!updated) out.emplace_back(std::move(key), std::move(val));
        }
    }

    static void RunRequest(const std::shared_ptr<HttpRequestState>& req, HttpRequestSpec spec) {
        // 1. 代理校验与规范化
        DWORD accessType = WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY;
        std::wstring proxyNameW;
        if (spec.proxyMode == "none") {
            accessType = WINHTTP_ACCESS_TYPE_NO_PROXY;
        } else if (spec.proxyMode == "custom") {
            std::string p = TrimStr(spec.proxyUrl);
            if (StartsWithIgnoreCase(p, "socks4://") || StartsWithIgnoreCase(p, "socks5://") ||
                StartsWithIgnoreCase(p, "socks://")) {
                SetError(req, "PROXY_UNSUPPORTED_SCHEME", "WinHTTP 自定义代理仅支持 HTTP/HTTPS 代理，不支持 SOCKS");
                return;
            }
            if (StartsWithIgnoreCase(p, "http://")) p = p.substr(7);
            else if (StartsWithIgnoreCase(p, "https://")) p = p.substr(8);
            while (!p.empty() && p.back() == '/') p.pop_back();
            p = TrimStr(p);
            if (p.empty()) {
                SetError(req, "PROXY_INVALID_URL", "自定义代理地址不能为空");
                return;
            }
            accessType = WINHTTP_ACCESS_TYPE_NAMED_PROXY;
            proxyNameW = Utf8ToWideHttp(p);
        }

        if (req->cancelled.load()) { SetCancelled(req); return; }

        // 2. 音频准备与 {{AUDIO_BASE64}} 原生注入
        if (spec.audioSource.present) {
            {
                std::lock_guard<std::mutex> lk(req->mu);
                req->state = "preparing_audio";
            }

            std::wstring audioFile = spec.audioSource.audioPath;
            if (audioFile.empty() || GetFileAttributesW(audioFile.c_str()) == INVALID_FILE_ATTRIBUTES) {
                audioFile = aligner::FindNcmCacheFile(spec.audioSource.cacheDir,
                                                      Utf8ToWideHttp(spec.audioSource.songId));
            }
            if (audioFile.empty() || GetFileAttributesW(audioFile.c_str()) == INVALID_FILE_ATTRIBUTES) {
                SetError(req, "AUDIO_NOT_FOUND", "未找到本地音频或网易云缓存文件");
                return;
            }

            if (req->cancelled.load()) { SetCancelled(req); return; }

            std::vector<float> pcm;
            std::string decodeErr;
            if (spec.audioSource.useVocalSep) {
                std::wstring nvsDir = spec.audioSource.nvsDir;
                std::string nvsModel = spec.audioSource.nvsModel;
                std::wstring vCacheDir = spec.audioSource.vocalCacheDir;
                size_t maxVocalFiles = local_asr::VocalCache::kMaxVocalCacheFiles;
                {
                    auto& shared = local_asr::GetSharedNvs();
                    std::lock_guard<std::mutex> nvsLk(shared.mu);
                    if (nvsDir.empty()) nvsDir = shared.configuredDir;
                    if (nvsModel.empty()) nvsModel = shared.configuredModel;
                    if (vCacheDir.empty()) vCacheDir = shared.vocalCacheDir;
                    if (shared.maxVocalCacheFiles >= 0) {
                        maxVocalFiles = static_cast<size_t>(shared.maxVocalCacheFiles);
                    }
                }
                nvsModel = local_asr::NormalizeNvsModelName(nvsModel);
                vCacheDir = local_asr::VocalCache::ResolveCacheDir(vCacheDir, nvsDir);

                bool vocalCacheHit = local_asr::VocalCache::TryLoad(
                    vCacheDir,
                    spec.audioSource.songId,
                    audioFile,
                    nvsModel,
                    spec.audioSource.targetSampleRate,
                    pcm);

                if (!vocalCacheHit) {
                    if (!local_asr::NvsEngine::IsModelFilePresent(nvsDir, nvsModel)) {
                        SetError(req, "NVS_MODEL_MISSING",
                                 "人声分离模型未下载或缺失 (" + nvsModel + ")");
                        return;
                    }

                    int stereoSr = 44100;
                    std::vector<float> stereoPcm;
                    if (!aligner::DecodeAudioToStereo(audioFile,
                                                      stereoSr,
                                                      stereoPcm,
                                                      decodeErr,
                                                      spec.audioSource.maxDurationSec)) {
                        SetError(req, "AUDIO_DECODE_FAILED", decodeErr.empty() ? "音频立体声解码失败" : decodeErr);
                        return;
                    }

                    if (req->cancelled.load()) { SetCancelled(req); return; }

                    std::string nvsErr;
                    bool sepOk = false;
                    {
                        auto& shared = local_asr::GetSharedNvs();
                        std::lock_guard<std::mutex> nvsLk(shared.mu);
                        if (req->cancelled.load()) { SetCancelled(req); return; }
                        if (!shared.engine.Load(nvsDir, nvsModel, nvsErr)) {
                            SetError(req, "NVS_MODEL_MISSING", nvsErr.empty() ? "加载 NVS 模型失败" : nvsErr);
                            return;
                        }
                        sepOk = shared.engine.SeparateStereoToMono(
                            stereoPcm,
                            stereoSr,
                            spec.audioSource.targetSampleRate,
                            pcm,
                            req->cancelled,
                            nullptr,
                            nvsErr);
                    }
                    stereoPcm.clear();
                    stereoPcm.shrink_to_fit();

                    if (req->cancelled.load()) { SetCancelled(req); return; }
                    if (!sepOk) {
                        SetError(req, "NVS_SEPARATION_FAILED", nvsErr.empty() ? "NVS 人声分离失败" : nvsErr);
                        return;
                    }

                    local_asr::VocalCache::Save(
                        vCacheDir,
                        spec.audioSource.songId,
                        audioFile,
                        nvsModel,
                        spec.audioSource.targetSampleRate,
                        pcm,
                        maxVocalFiles);
                }
            } else {
                if (!aligner::DecodeAudioToMono(audioFile,
                                                spec.audioSource.targetSampleRate,
                                                pcm,
                                                decodeErr,
                                                /*applyHpf=*/false,
                                                spec.audioSource.maxDurationSec)) {
                    SetError(req, "AUDIO_DECODE_FAILED", decodeErr.empty() ? "音频解码失败" : decodeErr);
                    return;
                }
            }

            if (req->cancelled.load()) { SetCancelled(req); return; }

            int durationMs = static_cast<int>(
                pcm.size() * 1000ULL / static_cast<uint64_t>(spec.audioSource.targetSampleRate));

            std::vector<uint8_t> mp3Bytes;
            std::string encErr;
            bool encOk = EncodeMonoPcmToMp3(pcm,
                                            spec.audioSource.targetSampleRate,
                                            spec.audioSource.bitrateKbps,
                                            mp3Bytes,
                                            encErr);
            pcm.clear();
            pcm.shrink_to_fit();

            if (!encOk) {
                SetError(req, "AUDIO_ENCODE_FAILED", encErr.empty() ? "MP3 编码失败" : encErr);
                return;
            }

            if (req->cancelled.load()) { SetCancelled(req); return; }

            size_t mp3ByteLen = mp3Bytes.size();
            auto upsertHeader = [&](const std::string& key, const std::string& val) {
                std::string keyLow = ToLowerAscii(key);
                for (auto& kv : spec.headers) {
                    if (ToLowerAscii(kv.first) == keyLow) {
                        kv.second = val;
                        return;
                    }
                }
                spec.headers.emplace_back(key, val);
            };
            auto sanitizeDispositionParam = [](const std::string& s) {
                std::string out;
                out.reserve(s.size());
                for (char ch : s) {
                    if (ch == '"' || ch == '\r' || ch == '\n') continue;
                    out.push_back(ch);
                }
                return out;
            };

            if (spec.audioSource.bodyMode == "binary") {
                spec.body.assign(reinterpret_cast<const char*>(mp3Bytes.data()), mp3Bytes.size());
                upsertHeader("Content-Type", spec.audioSource.contentType);
            } else if (spec.audioSource.bodyMode == "multipart") {
                std::string boundary = "----LyricForgeFormBoundary" +
                                       std::to_string(req->reqId) + "_" +
                                       std::to_string(GetTickCount64());
                std::string out;
                out.reserve(mp3Bytes.size() + 2048);
                for (const auto& kv : spec.audioSource.formFields) {
                    out += "--" + boundary + "\r\n";
                    out += "Content-Disposition: form-data; name=\"" + sanitizeDispositionParam(kv.first) + "\"\r\n\r\n";
                    out += kv.second + "\r\n";
                }
                out += "--" + boundary + "\r\n";
                out += "Content-Disposition: form-data; name=\"" +
                       sanitizeDispositionParam(spec.audioSource.fileFieldName) +
                       "\"; filename=\"" + sanitizeDispositionParam(spec.audioSource.fileName) + "\"\r\n";
                out += "Content-Type: " + spec.audioSource.contentType + "\r\n\r\n";
                out.append(reinterpret_cast<const char*>(mp3Bytes.data()), mp3Bytes.size());
                out += "\r\n--" + boundary + "--\r\n";
                spec.body.swap(out);
                upsertHeader("Content-Type", "multipart/form-data; boundary=" + boundary);
            } else {
                std::string b64 = Base64Encode(mp3Bytes);
                ReplaceAllInPlace(spec.body, "{{AUDIO_BASE64}}", b64);
                b64.clear();
                b64.shrink_to_fit();
            }
            mp3Bytes.clear();
            mp3Bytes.shrink_to_fit();

            {
                std::lock_guard<std::mutex> lk(req->mu);
                req->audioInfo.valid = true;
                req->audioInfo.durationMs = durationMs;
                req->audioInfo.mp3Bytes = mp3ByteLen;
                req->audioInfo.sampleRate = spec.audioSource.targetSampleRate;
                req->audioInfo.bitrateKbps = spec.audioSource.bitrateKbps;
            }
        }

        if (req->cancelled.load()) { SetCancelled(req); return; }

        {
            std::lock_guard<std::mutex> lk(req->mu);
            req->state = "connecting";
        }

        // 3. 解析 URL 并建立异步 WinHTTP 会话 (WINHTTP_FLAG_ASYNC)
        std::wstring urlW = Utf8ToWideHttp(spec.url);
        if (urlW.empty()) {
            SetError(req, "INVALID_URL", "无效的请求 URL");
            return;
        }

        URL_COMPONENTSW uc = {};
        uc.dwStructSize = sizeof(uc);
        std::vector<wchar_t> hostBuf(512, 0);
        std::vector<wchar_t> pathBuf(8192, 0);
        uc.lpszHostName = hostBuf.data();
        uc.dwHostNameLength = static_cast<DWORD>(hostBuf.size());
        uc.lpszUrlPath = pathBuf.data();
        uc.dwUrlPathLength = static_cast<DWORD>(pathBuf.size());

        if (!WinHttpCrackUrl(urlW.c_str(), 0, 0, &uc)) {
            SetError(req, "INVALID_URL", "无法解析请求 URL");
            return;
        }

        HINTERNET hSession = WinHttpOpen(
            L"LyricForge/1.0",
            accessType,
            (accessType == WINHTTP_ACCESS_TYPE_NAMED_PROXY) ? proxyNameW.c_str() : WINHTTP_NO_PROXY_NAME,
            WINHTTP_NO_PROXY_BYPASS,
            WINHTTP_FLAG_ASYNC
        );
        if (!hSession) {
            SetError(req, "WINHTTP_OPEN_FAILED", "WinHttpOpen 失败 (code=" + std::to_string(GetLastError()) + ")");
            return;
        }
        {
            std::lock_guard<std::mutex> lk(req->handleMu);
            req->hSession = hSession;
        }

        DWORD redirectPolicy = WINHTTP_OPTION_REDIRECT_POLICY_ALWAYS;
        WinHttpSetOption(hSession, WINHTTP_OPTION_REDIRECT_POLICY, &redirectPolicy, sizeof(redirectPolicy));
        WinHttpSetTimeouts(hSession,
                           spec.connectTimeoutMs,
                           spec.connectTimeoutMs,
                           spec.sendTimeoutMs,
                           spec.receiveTimeoutMs);

        if (req->cancelled.load()) {
            req->CloseHandlesAndWaitCallback();
            SetCancelled(req);
            return;
        }

        HINTERNET hConnect = WinHttpConnect(hSession, uc.lpszHostName, uc.nPort, 0);
        if (!hConnect) {
            DWORD gle = GetLastError();
            req->CloseHandlesAndWaitCallback();
            if (req->cancelled.load()) SetCancelled(req);
            else SetError(req, "CONNECT_FAILED", "连接服务器失败 (code=" + std::to_string(gle) + ")");
            return;
        }
        {
            std::lock_guard<std::mutex> lk(req->handleMu);
            req->hConnect = hConnect;
        }

        if (req->cancelled.load()) {
            req->CloseHandlesAndWaitCallback();
            SetCancelled(req);
            return;
        }

        std::wstring methodW = Utf8ToWideHttp(spec.method);
        DWORD reqFlags = (uc.nScheme == INTERNET_SCHEME_HTTPS) ? WINHTTP_FLAG_SECURE : 0;
        const wchar_t* acceptTypes[] = {L"*/*", nullptr};
        HINTERNET hReq = WinHttpOpenRequest(
            hConnect,
            methodW.c_str(),
            uc.lpszUrlPath[0] ? uc.lpszUrlPath : L"/",
            nullptr,
            WINHTTP_NO_REFERER,
            acceptTypes,
            reqFlags
        );
        if (!hReq) {
            DWORD gle = GetLastError();
            req->CloseHandlesAndWaitCallback();
            if (req->cancelled.load()) SetCancelled(req);
            else SetError(req, "OPEN_REQUEST_FAILED", "创建 HTTP 请求失败 (code=" + std::to_string(gle) + ")");
            return;
        }
        {
            std::lock_guard<std::mutex> lk(req->handleMu);
            req->hRequest = hReq;
        }

        DWORD_PTR ctx = reinterpret_cast<DWORD_PTR>(req.get());
        if (!WinHttpSetOption(hReq, WINHTTP_OPTION_CONTEXT_VALUE, &ctx, sizeof(ctx))) {
            DWORD gle = GetLastError();
            req->CloseHandlesAndWaitCallback();
            SetError(req, "SET_CONTEXT_FAILED", "设置异步上下文失败 (code=" + std::to_string(gle) + ")");
            return;
        }

        WINHTTP_STATUS_CALLBACK prevCb = WinHttpSetStatusCallback(
            hReq,
            WinHttpAsyncCallback,
            WINHTTP_CALLBACK_FLAG_ALL_COMPLETIONS | WINHTTP_CALLBACK_FLAG_HANDLES,
            0
        );
        if (prevCb == WINHTTP_INVALID_STATUS_CALLBACK) {
            DWORD gle = GetLastError();
            req->CloseHandlesAndWaitCallback();
            SetError(req, "SET_CALLBACK_FAILED", "注册异步回调失败 (code=" + std::to_string(gle) + ")");
            return;
        }
        {
            std::lock_guard<std::mutex> lk(req->handleMu);
            req->reqCallbackInstalled = true;
        }

        // 添加请求头
        if (!spec.headers.empty()) {
            std::string hdrBlock;
            for (const auto& kv : spec.headers) {
                hdrBlock += kv.first;
                hdrBlock += ": ";
                hdrBlock += kv.second;
                hdrBlock += "\r\n";
            }
            std::wstring hdrW = Utf8ToWideHttp(hdrBlock);
            WinHttpAddRequestHeaders(hReq, hdrW.c_str(), static_cast<DWORD>(hdrW.size()),
                                     WINHTTP_ADDREQ_FLAG_ADD | WINHTTP_ADDREQ_FLAG_REPLACE);
        }

        if (req->cancelled.load()) {
            req->CloseHandlesAndWaitCallback();
            SetCancelled(req);
            return;
        }

        // 4. 异步发送请求头
        const DWORD totalLen = static_cast<DWORD>(spec.body.size());
        ResetEvent(req->hOpEvent);
        if (!WinHttpSendRequest(hReq, WINHTTP_NO_ADDITIONAL_HEADERS, 0,
                                WINHTTP_NO_REQUEST_DATA, 0, totalLen, ctx)) {
            DWORD gle = GetLastError();
            req->CloseHandlesAndWaitCallback();
            if (req->cancelled.load()) SetCancelled(req);
            else SetError(req, "SEND_REQUEST_FAILED", "发送 HTTP 请求失败 (code=" + std::to_string(gle) + ")");
            return;
        }

        DWORD asyncErr = 0;
        if (!WaitAsyncOp(req, asyncErr)) {
            req->CloseHandlesAndWaitCallback();
            SetCancelled(req);
            return;
        }
        if (asyncErr != 0) {
            req->CloseHandlesAndWaitCallback();
            if (req->cancelled.load() || asyncErr == ERROR_WINHTTP_OPERATION_CANCELLED) SetCancelled(req);
            else SetError(req, "SEND_REQUEST_FAILED", "发送 HTTP 请求失败 (code=" + std::to_string(asyncErr) + ")");
            return;
        }

        // 64 KB 分片异步上传请求体
        if (totalLen > 0) {
            constexpr size_t kUploadChunk = 65536;
            size_t sent = 0;
            while (sent < spec.body.size()) {
                if (req->cancelled.load()) {
                    req->CloseHandlesAndWaitCallback();
                    SetCancelled(req);
                    return;
                }
                DWORD toWrite = static_cast<DWORD>((std::min)(kUploadChunk, spec.body.size() - sent));
                ResetEvent(req->hOpEvent);
                if (!WinHttpWriteData(hReq, spec.body.data() + sent, toWrite, nullptr)) {
                    DWORD gle = GetLastError();
                    req->CloseHandlesAndWaitCallback();
                    if (req->cancelled.load()) SetCancelled(req);
                    else SetError(req, "WRITE_BODY_FAILED", "上传请求体失败 (code=" + std::to_string(gle) + ")");
                    return;
                }
                if (!WaitAsyncOp(req, asyncErr)) {
                    req->CloseHandlesAndWaitCallback();
                    SetCancelled(req);
                    return;
                }
                if (asyncErr != 0) {
                    req->CloseHandlesAndWaitCallback();
                    if (req->cancelled.load() || asyncErr == ERROR_WINHTTP_OPERATION_CANCELLED) SetCancelled(req);
                    else SetError(req, "WRITE_BODY_FAILED", "上传请求体失败 (code=" + std::to_string(asyncErr) + ")");
                    return;
                }
                DWORD written = req->asyncOpBytes.load();
                if (written == 0) {
                    req->CloseHandlesAndWaitCallback();
                    SetError(req, "WRITE_BODY_FAILED", "上传请求体写入 0 字节");
                    return;
                }
                sent += written;
            }
        }
        spec.body.clear();
        spec.body.shrink_to_fit();

        if (req->cancelled.load()) {
            req->CloseHandlesAndWaitCallback();
            SetCancelled(req);
            return;
        }

        // 5. 异步等待响应头
        ResetEvent(req->hOpEvent);
        if (!WinHttpReceiveResponse(hReq, nullptr)) {
            DWORD gle = GetLastError();
            req->CloseHandlesAndWaitCallback();
            if (req->cancelled.load()) SetCancelled(req);
            else SetError(req, "RECEIVE_RESPONSE_FAILED", "等待响应失败 (code=" + std::to_string(gle) + ")");
            return;
        }
        if (!WaitAsyncOp(req, asyncErr)) {
            req->CloseHandlesAndWaitCallback();
            SetCancelled(req);
            return;
        }
        if (asyncErr != 0) {
            req->CloseHandlesAndWaitCallback();
            if (req->cancelled.load() || asyncErr == ERROR_WINHTTP_OPERATION_CANCELLED) SetCancelled(req);
            else SetError(req, "RECEIVE_RESPONSE_FAILED", "等待响应失败 (code=" + std::to_string(asyncErr) + ")");
            return;
        }

        DWORD statusCode = 0;
        DWORD scSize = sizeof(statusCode);
        WinHttpQueryHeaders(hReq, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                            WINHTTP_HEADER_NAME_BY_INDEX, &statusCode, &scSize, WINHTTP_NO_HEADER_INDEX);

        DWORD rawHdrBytes = 0;
        std::vector<std::pair<std::string, std::string>> parsedHdrs;
        WinHttpQueryHeaders(hReq, WINHTTP_QUERY_RAW_HEADERS_CRLF,
                            WINHTTP_HEADER_NAME_BY_INDEX, nullptr, &rawHdrBytes, WINHTTP_NO_HEADER_INDEX);
        if (GetLastError() == ERROR_INSUFFICIENT_BUFFER && rawHdrBytes > 0) {
            std::wstring rawW(rawHdrBytes / sizeof(wchar_t), L'\0');
            if (WinHttpQueryHeaders(hReq, WINHTTP_QUERY_RAW_HEADERS_CRLF,
                                    WINHTTP_HEADER_NAME_BY_INDEX, &rawW[0], &rawHdrBytes, WINHTTP_NO_HEADER_INDEX)) {
                rawW.resize(rawHdrBytes / sizeof(wchar_t));
                ParseRawHeaders(rawW, parsedHdrs);
            }
        }

        {
            std::lock_guard<std::mutex> lk(req->mu);
            if (!req->cancelled.load()) {
                req->state = "streaming";
                req->status = static_cast<int>(statusCode);
                req->responseHeaders = std::move(parsedHdrs);
            }
        }

        // 6. 异步实时流式读取响应体（先 WinHttpQueryDataAvailable 再按实际可用量 WinHttpReadData，杜绝 16KB 缓冲阻塞）
        std::vector<char> readBuf(16384);
        bool readFailed = false;
        DWORD readGle = 0;
        while (!req->cancelled.load()) {
            ResetEvent(req->hOpEvent);
            if (!WinHttpQueryDataAvailable(hReq, nullptr)) {
                readGle = GetLastError();
                readFailed = true;
                break;
            }
            if (!WaitAsyncOp(req, asyncErr)) {
                break;
            }
            if (asyncErr != 0) {
                readGle = asyncErr;
                readFailed = true;
                break;
            }

            DWORD avail = req->asyncOpBytes.load();
            if (avail == 0) {
                break;  // EOF
            }

            DWORD toRead = (std::min)(avail, static_cast<DWORD>(readBuf.size()));
            ResetEvent(req->hOpEvent);
            if (!WinHttpReadData(hReq, readBuf.data(), toRead, nullptr)) {
                readGle = GetLastError();
                readFailed = true;
                break;
            }
            if (!WaitAsyncOp(req, asyncErr)) {
                break;
            }
            if (asyncErr != 0) {
                readGle = asyncErr;
                readFailed = true;
                break;
            }

            DWORD rd = req->asyncOpBytes.load();
            if (rd == 0) {
                break;  // EOF
            }

            std::string validChunk;
            {
                std::lock_guard<std::mutex> lk(req->mu);
                SplitUtf8Boundary(req->utf8Pending, readBuf.data(), rd, validChunk);
                if (!validChunk.empty()) {
                    req->chunks.push_back(std::move(validChunk));
                }
            }
        }

        req->CloseHandlesAndWaitCallback();

        if (req->cancelled.load()) {
            SetCancelled(req);
            return;
        }
        if (readFailed) {
            if (readGle == ERROR_WINHTTP_OPERATION_CANCELLED) SetCancelled(req);
            else SetError(req, "READ_STREAM_FAILED", "读取响应流中断 (code=" + std::to_string(readGle) + ")");
            return;
        }

        {
            std::lock_guard<std::mutex> lk(req->mu);
            if (!req->utf8Pending.empty()) {
                req->chunks.emplace_back("\xEF\xBF\xBD");
                req->utf8Pending.clear();
            }
            req->state = "done";
            req->finishedAt = std::chrono::steady_clock::now();
            req->finished.store(true);
        }
    }
};

}  // namespace lyricforge
