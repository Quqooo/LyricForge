#pragma once
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#ifndef _MSC_VER
#ifndef _stdcall
#define _stdcall __stdcall
#endif
#endif
#include "third_party/include/onnxruntime_c_api.h"
#include "fbank.h"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <sstream>
#include <string>
#include <unordered_map>
#include <vector>

namespace aligner {

class CtcAcousticModel {
public:
    CtcAcousticModel() = default;
    ~CtcAcousticModel() { Unload(); }

    CtcAcousticModel(const CtcAcousticModel&) = delete;
    CtcAcousticModel& operator=(const CtcAcousticModel&) = delete;

    bool IsLoaded() const { return session_ != nullptr; }
    int FrameStrideMs() const { return lfrShift_ * 10; }
    int VocabSize() const { return vocabSize_; }
    const std::unordered_map<std::string, int>& TokenToId() const { return tokenToId_; }
    const std::string& LoadedModelDir() const { return modelDirUtf8_; }

    bool Load(const std::wstring& dllDir, const std::wstring& modelDir, int numThreads, std::string& errOut) {
        Unload();
        if (!EnsureOrtApi(dllDir, errOut)) return false;

        std::wstring modelPath = modelDir + L"\\model.int8.onnx";
        if (GetFileAttributesW(modelPath.c_str()) == INVALID_FILE_ATTRIBUTES) {
            modelPath = modelDir + L"\\model.onnx";
        }
        std::wstring tokensPath = modelDir + L"\\tokens.txt";
        if (GetFileAttributesW(modelPath.c_str()) == INVALID_FILE_ATTRIBUTES ||
            GetFileAttributesW(tokensPath.c_str()) == INVALID_FILE_ATTRIBUTES) {
            errOut = "模型文件缺失（需要 model.int8.onnx 与 tokens.txt）";
            return false;
        }

        if (!LoadTokens(tokensPath, errOut)) return false;

        OrtStatus* st = nullptr;
        st = api_->CreateEnv(ORT_LOGGING_LEVEL_ERROR, "LyricForge", &env_);
        if (st) { errOut = ConsumeStatus(st); Unload(); return false; }

        st = api_->CreateSessionOptions(&sessOpts_);
        if (st) { errOut = ConsumeStatus(st); Unload(); return false; }

        int threads = (std::max)(1, (std::min)(numThreads, 4));
        api_->SetIntraOpNumThreads(sessOpts_, threads);
        api_->SetInterOpNumThreads(sessOpts_, 1);
        api_->SetSessionGraphOptimizationLevel(sessOpts_, ORT_ENABLE_ALL);

        st = api_->CreateSession(env_, modelPath.c_str(), sessOpts_, &session_);
        if (st) { errOut = "加载 ONNX 会话失败: " + ConsumeStatus(st); Unload(); return false; }

        st = api_->CreateCpuMemoryInfo(OrtArenaAllocator, OrtMemTypeDefault, &memInfo_);
        if (st) { errOut = ConsumeStatus(st); Unload(); return false; }

        ReadMetadata();

        int u8len = WideCharToMultiByte(CP_UTF8, 0, modelDir.c_str(), -1, nullptr, 0, nullptr, nullptr);
        if (u8len > 1) {
            modelDirUtf8_.assign(u8len - 1, '\0');
            WideCharToMultiByte(CP_UTF8, 0, modelDir.c_str(), -1, &modelDirUtf8_[0], u8len, nullptr, nullptr);
        }
        return true;
    }

    void Unload() {
        if (api_) {
            if (memInfo_) { api_->ReleaseMemoryInfo(memInfo_); memInfo_ = nullptr; }
            if (session_) { api_->ReleaseSession(session_); session_ = nullptr; }
            if (sessOpts_) { api_->ReleaseSessionOptions(sessOpts_); sessOpts_ = nullptr; }
            if (env_) { api_->ReleaseEnv(env_); env_ = nullptr; }
        }
        tokenToId_.clear();
        negMean_.clear();
        invStddev_.clear();
        modelDirUtf8_.clear();
    }

    // lang: "auto", "zh", "en", "ja", "yue", "ko"
    // 输出 logits: [outT, outV]（已剔除 SenseVoice 前 4 个前缀帧）
    bool RunWindow(const float* pcm, size_t numSamples, const std::string& lang,
                   std::vector<float>& outLogits, int& outT, int& outV, std::string& errOut) {
        outLogits.clear();
        outT = 0;
        outV = 0;
        if (!session_ || !api_) {
            errOut = "模型未加载";
            return false;
        }

        std::vector<float> feats;
        int numFrames = fbank_.ComputeLfrCmvn(pcm, numSamples, lfrWindow_, lfrShift_, negMean_, invStddev_, feats);
        if (numFrames <= 0) {
            errOut = "音频片段过短";
            return false;
        }

        const int featDim = SenseVoiceFbank::kNumMels * lfrWindow_;
        int64_t xShape[3] = {1, numFrames, featDim};
        int64_t s1Shape[1] = {1};
        int32_t xLenVal = numFrames;
        int32_t langVal = ResolveLangId(lang);
        int32_t normVal = withoutItnId_;

        OrtValue* xTensor = nullptr;
        OrtValue* lenTensor = nullptr;
        OrtValue* langTensor = nullptr;
        OrtValue* normTensor = nullptr;
        OrtValue* outTensor = nullptr;

        auto cleanup = [&]() {
            if (xTensor) api_->ReleaseValue(xTensor);
            if (lenTensor) api_->ReleaseValue(lenTensor);
            if (langTensor) api_->ReleaseValue(langTensor);
            if (normTensor) api_->ReleaseValue(normTensor);
            if (outTensor) api_->ReleaseValue(outTensor);
        };

        OrtStatus* st = nullptr;
        st = api_->CreateTensorWithDataAsOrtValue(memInfo_, feats.data(), feats.size() * sizeof(float),
                                                  xShape, 3, ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT, &xTensor);
        if (st) { errOut = ConsumeStatus(st); cleanup(); return false; }

        st = api_->CreateTensorWithDataAsOrtValue(memInfo_, &xLenVal, sizeof(int32_t),
                                                  s1Shape, 1, ONNX_TENSOR_ELEMENT_DATA_TYPE_INT32, &lenTensor);
        if (st) { errOut = ConsumeStatus(st); cleanup(); return false; }

        st = api_->CreateTensorWithDataAsOrtValue(memInfo_, &langVal, sizeof(int32_t),
                                                  s1Shape, 1, ONNX_TENSOR_ELEMENT_DATA_TYPE_INT32, &langTensor);
        if (st) { errOut = ConsumeStatus(st); cleanup(); return false; }

        st = api_->CreateTensorWithDataAsOrtValue(memInfo_, &normVal, sizeof(int32_t),
                                                  s1Shape, 1, ONNX_TENSOR_ELEMENT_DATA_TYPE_INT32, &normTensor);
        if (st) { errOut = ConsumeStatus(st); cleanup(); return false; }

        const char* inputNames[4] = {"x", "x_length", "language", "text_norm"};
        const OrtValue* inputs[4] = {xTensor, lenTensor, langTensor, normTensor};
        const char* outputNames[1] = {"logits"};

        st = api_->Run(session_, nullptr, inputNames, inputs, 4, outputNames, 1, &outTensor);
        if (st) { errOut = "ONNX 推理失败: " + ConsumeStatus(st); cleanup(); return false; }

        OrtTensorTypeAndShapeInfo* info = nullptr;
        st = api_->GetTensorTypeAndShape(outTensor, &info);
        if (st) { errOut = ConsumeStatus(st); cleanup(); return false; }

        size_t numDims = 0;
        api_->GetDimensionsCount(info, &numDims);
        std::vector<int64_t> dims(numDims);
        api_->GetDimensions(info, dims.data(), numDims);
        api_->ReleaseTensorTypeAndShapeInfo(info);

        if (numDims != 3 || dims[0] != 1) {
            errOut = "非预期的 logits 输出维度";
            cleanup();
            return false;
        }

        const int totalT = static_cast<int>(dims[1]);
        const int vocab = static_cast<int>(dims[2]);
        const int skipPrefix = (totalT > numFrames) ? (totalT - numFrames) : 0;
        const int validT = totalT - skipPrefix;

        float* rawLogits = nullptr;
        st = api_->GetTensorMutableData(outTensor, reinterpret_cast<void**>(&rawLogits));
        if (st || !rawLogits) { errOut = st ? ConsumeStatus(st) : "无法读取输出张量"; cleanup(); return false; }

        outT = validT;
        outV = vocab;
        outLogits.assign(
            rawLogits + static_cast<size_t>(skipPrefix) * vocab,
            rawLogits + static_cast<size_t>(totalT) * vocab
        );

        cleanup();
        return true;
    }

private:
    HMODULE hOrtDll_ = nullptr;
    const OrtApi* api_ = nullptr;
    OrtEnv* env_ = nullptr;
    OrtSessionOptions* sessOpts_ = nullptr;
    OrtSession* session_ = nullptr;
    OrtMemoryInfo* memInfo_ = nullptr;

    SenseVoiceFbank fbank_;
    int lfrWindow_ = 7;
    int lfrShift_ = 6;
    int vocabSize_ = 0;
    int langAutoId_ = 0;
    int langZhId_ = 3;
    int langEnId_ = 4;
    int langYueId_ = 7;
    int langJaId_ = 11;
    int langKoId_ = 12;
    int withoutItnId_ = 15;

    std::vector<float> negMean_;
    std::vector<float> invStddev_;
    std::unordered_map<std::string, int> tokenToId_;
    std::string modelDirUtf8_;

    std::string ConsumeStatus(OrtStatus* st) {
        if (!st || !api_) return "";
        std::string msg = api_->GetErrorMessage(st);
        api_->ReleaseStatus(st);
        return msg;
    }

    bool EnsureOrtApi(const std::wstring& dllDir, std::string& errOut) {
        if (api_) return true;
        std::wstring ortPath = dllDir + L"\\onnxruntime.dll";
        hOrtDll_ = LoadLibraryW(ortPath.c_str());
        if (!hOrtDll_) {
            hOrtDll_ = LoadLibraryW(L"onnxruntime.dll");
        }
        if (!hOrtDll_) {
            errOut = "无法加载 onnxruntime.dll（请检查插件目录）";
            return false;
        }
        using FnOrtGetApiBase = const OrtApiBase*(ORT_API_CALL*)();
        auto pGetBase = reinterpret_cast<FnOrtGetApiBase>(GetProcAddress(hOrtDll_, "OrtGetApiBase"));
        if (!pGetBase) {
            errOut = "onnxruntime.dll 缺少 OrtGetApiBase 导出";
            return false;
        }
        const OrtApiBase* base = pGetBase();
        api_ = base ? base->GetApi(ORT_API_VERSION) : nullptr;
        if (!api_) {
            api_ = base ? base->GetApi(17) : nullptr;
        }
        if (!api_) {
            errOut = "无法初始化 ONNX Runtime C API";
            return false;
        }
        return true;
    }

    bool LoadTokens(const std::wstring& tokensPath, std::string& errOut) {
        tokenToId_.clear();
        vocabSize_ = 0;
        HANDLE h = CreateFileW(tokensPath.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
        if (h == INVALID_HANDLE_VALUE) {
            errOut = "无法读取 tokens.txt";
            return false;
        }
        LARGE_INTEGER sz = {};
        GetFileSizeEx(h, &sz);
        std::string content(static_cast<size_t>(sz.QuadPart), '\0');
        DWORD rd = 0;
        ReadFile(h, &content[0], static_cast<DWORD>(content.size()), &rd, nullptr);
        CloseHandle(h);

        std::istringstream iss(content);
        std::string line;
        while (std::getline(iss, line)) {
            if (!line.empty() && line.back() == '\r') line.pop_back();
            if (line.empty()) continue;
            size_t sp = line.find_last_of(" \t");
            if (sp == std::string::npos) continue;
            std::string tok = line.substr(0, sp);
            int id = std::atoi(line.substr(sp + 1).c_str());
            tokenToId_[tok] = id;
            if (id + 1 > vocabSize_) vocabSize_ = id + 1;
        }
        if (tokenToId_.empty()) {
            errOut = "tokens.txt 为空";
            return false;
        }
        return true;
    }

    void ReadMetadata() {
        OrtAllocator* alloc = nullptr;
        if (api_->GetAllocatorWithDefaultOptions(&alloc) != nullptr || !alloc) return;
        OrtModelMetadata* meta = nullptr;
        OrtStatus* st = api_->SessionGetModelMetadata(session_, &meta);
        if (st) { api_->ReleaseStatus(st); return; }

        auto getStr = [&](const char* key) -> std::string {
            char* val = nullptr;
            OrtStatus* s = api_->ModelMetadataLookupCustomMetadataMap(meta, alloc, key, &val);
            if (s) { api_->ReleaseStatus(s); return ""; }
            if (!val) return "";
            std::string out(val);
            alloc->Free(alloc, val);
            return out;
        };
        auto getInt = [&](const char* key, int def) -> int {
            std::string s = getStr(key);
            return s.empty() ? def : std::atoi(s.c_str());
        };
        auto parseFloats = [&](const std::string& s, std::vector<float>& dst) {
            dst.clear();
            if (s.empty()) return;
            std::string cleaned = s;
            for (char& c : cleaned) {
                if (c == ',' || c == '[' || c == ']') c = ' ';
            }
            std::istringstream iss(cleaned);
            float v = 0.0f;
            while (iss >> v) dst.push_back(v);
        };

        lfrWindow_ = getInt("lfr_window_size", 7);
        lfrShift_ = getInt("lfr_window_shift", 6);
        langAutoId_ = getInt("lang_auto", 0);
        langZhId_ = getInt("lang_zh", 3);
        langEnId_ = getInt("lang_en", 4);
        langYueId_ = getInt("lang_yue", 7);
        langJaId_ = getInt("lang_ja", 11);
        langKoId_ = getInt("lang_ko", 12);
        withoutItnId_ = getInt("without_itn", 15);

        parseFloats(getStr("neg_mean"), negMean_);
        parseFloats(getStr("inv_stddev"), invStddev_);

        api_->ReleaseModelMetadata(meta);
    }

    int ResolveLangId(const std::string& lang) const {
        if (lang == "zh") return langZhId_;
        if (lang == "en") return langEnId_;
        if (lang == "ja") return langJaId_;
        if (lang == "yue") return langYueId_;
        if (lang == "ko") return langKoId_;
        return langAutoId_;
    }
};

}  // namespace aligner
