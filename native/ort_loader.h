#pragma once
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#ifndef _MSC_VER
#ifndef _stdcall
#define _stdcall __stdcall
#endif
#endif
#include "third_party/include/onnxruntime_c_api.h"

#include <mutex>
#include <string>

namespace aligner {

// 统一管理 ONNX Runtime C API 的按需延迟加载（进程内仅在首次使用 ONNX 模型时 LoadLibraryW）
// 查找顺序：<LyricForge>\runtime\onnxruntime.dll -> <pluginDir>\onnxruntime.dll -> 系统 PATH
class OrtRuntimeLoader {
public:
    void SetDllDir(const std::wstring& dir) {
        std::lock_guard<std::mutex> lk(mu_);
        if (!dir.empty()) dllDir_ = dir;
    }

    void SetRuntimeDir(const std::wstring& dir) {
        std::lock_guard<std::mutex> lk(mu_);
        if (!dir.empty()) runtimeDir_ = dir;
    }

    std::wstring GetRuntimeDir() const {
        std::lock_guard<std::mutex> lk(mu_);
        return runtimeDir_;
    }

    bool IsLoaded() const {
        std::lock_guard<std::mutex> lk(mu_);
        return api_ != nullptr;
    }

    bool IsRuntimePresent(const std::wstring& extraRuntimeDir = L"") const {
        std::wstring rtDir, dDir;
        {
            std::lock_guard<std::mutex> lk(mu_);
            rtDir = !extraRuntimeDir.empty() ? extraRuntimeDir : runtimeDir_;
            dDir = dllDir_;
        }
        if (!rtDir.empty() && FileExists(rtDir + L"\\onnxruntime.dll")) return true;
        if (!dDir.empty() && FileExists(dDir + L"\\onnxruntime.dll")) return true;
        return false;
    }

    bool EnsureApi(const std::wstring& fallbackDllDir, const OrtApi*& outApi, std::string& errOut) {
        std::lock_guard<std::mutex> lk(mu_);
        if (api_) {
            outApi = api_;
            return true;
        }

        if (!hDll_) {
            if (!runtimeDir_.empty()) {
                std::wstring p = runtimeDir_ + L"\\onnxruntime.dll";
                if (FileExists(p)) hDll_ = LoadLibraryW(p.c_str());
            }
            if (!hDll_ && !dllDir_.empty()) {
                std::wstring p = dllDir_ + L"\\onnxruntime.dll";
                if (FileExists(p)) hDll_ = LoadLibraryW(p.c_str());
            }
            if (!hDll_ && !fallbackDllDir.empty() && fallbackDllDir != dllDir_) {
                std::wstring p = fallbackDllDir + L"\\onnxruntime.dll";
                if (FileExists(p)) hDll_ = LoadLibraryW(p.c_str());
            }
            if (!hDll_) {
                hDll_ = LoadLibraryW(L"onnxruntime.dll");
            }
        }

        if (!hDll_) {
            errOut = "未找到 ONNX Runtime 运行库（请在设置中重新下载任一 ONNX 模型以自动补齐 runtime\\onnxruntime.dll）";
            return false;
        }

        using FnOrtGetApiBase = const OrtApiBase*(ORT_API_CALL*)();
        auto pGetBase = reinterpret_cast<FnOrtGetApiBase>(GetProcAddress(hDll_, "OrtGetApiBase"));
        if (!pGetBase) {
            errOut = "onnxruntime.dll 缺少 OrtGetApiBase 导出";
            return false;
        }
        const OrtApiBase* base = pGetBase();
        api_ = base ? base->GetApi(ORT_API_VERSION) : nullptr;
        if (!api_) api_ = base ? base->GetApi(17) : nullptr;
        if (!api_) {
            errOut = "无法初始化 ONNX Runtime C API";
            return false;
        }
        outApi = api_;
        return true;
    }

private:
    static bool FileExists(const std::wstring& p) {
        DWORD attr = GetFileAttributesW(p.c_str());
        return attr != INVALID_FILE_ATTRIBUTES && !(attr & FILE_ATTRIBUTE_DIRECTORY);
    }

    mutable std::mutex mu_;
    std::wstring runtimeDir_;
    std::wstring dllDir_;
    HMODULE hDll_ = nullptr;
    const OrtApi* api_ = nullptr;
};

inline OrtRuntimeLoader& OrtLoader() {
    static OrtRuntimeLoader* inst = new OrtRuntimeLoader();
    return *inst;
}

}  // namespace aligner
