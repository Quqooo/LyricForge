#pragma once
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#ifndef _MSC_VER
#ifndef _stdcall
#define _stdcall __stdcall
#endif
#endif
#include "../ort_loader.h"
#include "local_asr_interface.h"

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>

namespace lyricforge::local_asr {

class SileroVadDetector : public IVadDetector {
public:
    static constexpr int kSampleRate = 16000;
    static constexpr int kWindowSamples = 512;
    static constexpr int kContextSamplesV5 = 64;
    static constexpr int kMinSpeechMs = 250;
    static constexpr int kMinSilenceMs = 280;
    static constexpr int kSpeechPadMs = 120;
    static constexpr int kMaxSegmentMs = 9000;
    static constexpr int kSplitMinOffsetMs = 5500;

    SileroVadDetector() = default;
    ~SileroVadDetector() override { Unload(); }

    SileroVadDetector(const SileroVadDetector&) = delete;
    SileroVadDetector& operator=(const SileroVadDetector&) = delete;

    void SetDllDir(const std::wstring& dllDir) { dllDir_ = dllDir; }

    bool IsLoaded() const override { return session_ != nullptr; }

    bool Load(const std::wstring& modelPath, std::string& errOut) override {
        return LoadWithDllDir(dllDir_, modelPath, errOut);
    }

    bool LoadWithDllDir(const std::wstring& dllDir, const std::wstring& modelPath, std::string& errOut) {
        if (session_ != nullptr && loadedPath_ == modelPath) {
            return true;
        }
        Unload();
        if (!dllDir.empty()) dllDir_ = dllDir;

        if (modelPath.empty() || GetFileAttributesW(modelPath.c_str()) == INVALID_FILE_ATTRIBUTES) {
            errOut = "Silero VAD 模型文件缺失 (silero_vad.onnx)";
            return false;
        }
        if (!EnsureOrtApi(dllDir_, errOut)) return false;

        OrtStatus* st = api_->CreateEnv(ORT_LOGGING_LEVEL_ERROR, "LyricForgeVad", &env_);
        if (st) { errOut = ConsumeStatus(st); Unload(); return false; }

        st = api_->CreateSessionOptions(&sessOpts_);
        if (st) { errOut = ConsumeStatus(st); Unload(); return false; }

        if (OrtStatus* st2 = api_->SetIntraOpNumThreads(sessOpts_, 1)) api_->ReleaseStatus(st2);
        if (OrtStatus* st2 = api_->SetInterOpNumThreads(sessOpts_, 1)) api_->ReleaseStatus(st2);
        if (OrtStatus* st2 = api_->SetSessionGraphOptimizationLevel(sessOpts_, ORT_ENABLE_ALL)) api_->ReleaseStatus(st2);

        st = api_->CreateSession(env_, modelPath.c_str(), sessOpts_, &session_);
        if (st) { errOut = "加载 Silero VAD ONNX 失败: " + ConsumeStatus(st); Unload(); return false; }

        st = api_->CreateCpuMemoryInfo(OrtArenaAllocator, OrtMemTypeDefault, &memInfo_);
        if (st) { errOut = ConsumeStatus(st); Unload(); return false; }

        size_t inCount = 0;
        size_t outCount = 0;
        if (OrtStatus* st2 = api_->SessionGetInputCount(session_, &inCount)) api_->ReleaseStatus(st2);
        if (OrtStatus* st2 = api_->SessionGetOutputCount(session_, &outCount)) api_->ReleaseStatus(st2);

        OrtAllocator* alloc = nullptr;
        if (OrtStatus* st2 = api_->GetAllocatorWithDefaultOptions(&alloc)) {
            errOut = ConsumeStatus(st2);
            Unload();
            return false;
        }
        inputNames_.clear();
        outputNames_.clear();
        for (size_t i = 0; i < inCount; ++i) {
            char* nm = nullptr;
            if (api_->SessionGetInputName(session_, i, alloc, &nm) == nullptr && nm) {
                inputNames_.emplace_back(nm);
                alloc->Free(alloc, nm);
            }
        }
        for (size_t i = 0; i < outCount; ++i) {
            char* nm = nullptr;
            if (api_->SessionGetOutputName(session_, i, alloc, &nm) == nullptr && nm) {
                outputNames_.emplace_back(nm);
                alloc->Free(alloc, nm);
            }
        }

        // 自动识别 v5 (3 inputs: input, state, sr) vs v4 (4 inputs: input, sr, h, c)
        isV5_ = (inCount == 3);
        if (inCount != 3 && inCount != 4) {
            errOut = "不支持的 Silero VAD 输入数量: " + std::to_string(inCount);
            Unload();
            return false;
        }

        loadedPath_ = modelPath;
        return true;
    }

    void Unload() override {
        if (api_) {
            if (memInfo_) { api_->ReleaseMemoryInfo(memInfo_); memInfo_ = nullptr; }
            if (session_) { api_->ReleaseSession(session_); session_ = nullptr; }
            if (sessOpts_) { api_->ReleaseSessionOptions(sessOpts_); sessOpts_ = nullptr; }
            if (env_) { api_->ReleaseEnv(env_); env_ = nullptr; }
        }
        inputNames_.clear();
        outputNames_.clear();
        loadedPath_.clear();
    }

    bool DetectSegments16k(const std::vector<float>& pcm16k,
                           std::vector<VadSegment>& outSegments,
                           std::string& errOut) override {
        return DetectSegments16kEx(pcm16k, 0.45f, nullptr, outSegments, errOut);
    }

    bool DetectSegments16kEx(const std::vector<float>& pcm16k,
                             float threshold,
                             const std::atomic<bool>* cancelFlag,
                             std::vector<VadSegment>& outSegments,
                             std::string& errOut) {
        outSegments.clear();
        if (!session_ || !api_) {
            errOut = "Silero VAD 模型未加载";
            return false;
        }
        if (pcm16k.size() < static_cast<size_t>(kWindowSamples)) {
            errOut = "NO_SPEECH_DETECTED";
            return false;
        }

        threshold = (std::max)(0.10f, (std::min)(0.90f, threshold));
        const float negThreshold = (std::max)(threshold - 0.15f, 0.01f);

        const size_t totalSamples = pcm16k.size();
        const size_t numChunks = (totalSamples + kWindowSamples - 1) / kWindowSamples;
        std::vector<float> probs(numChunks, 0.0f);

        if (isV5_) {
            if (!InferChunksV5(pcm16k, numChunks, cancelFlag, probs, errOut)) return false;
        } else {
            if (!InferChunksV4(pcm16k, numChunks, cancelFlag, probs, errOut)) return false;
        }

        // 滞回状态机切出人声句段（完全剔除纯前奏/间奏/尾奏）
        const int minSpeechSamples = kSampleRate * kMinSpeechMs / 1000;
        const int minSilenceSamples = kSampleRate * kMinSilenceMs / 1000;
        const int speechPadSamples = kSampleRate * kSpeechPadMs / 1000;

        struct RawSeg {
            int startSample = 0;
            int endSample = 0;
        };
        std::vector<RawSeg> rawSegs;

        bool triggered = false;
        int curStart = 0;
        int tempEnd = 0;
        for (size_t c = 0; c < numChunks; ++c) {
            const int curSample = static_cast<int>(c * kWindowSamples);
            const float p = probs[c];
            if (p >= threshold && tempEnd != 0) {
                tempEnd = 0;
            }
            if (p >= threshold && !triggered) {
                triggered = true;
                curStart = curSample;
            } else if (p < negThreshold && triggered) {
                if (tempEnd == 0) tempEnd = curSample;
                if (curSample - tempEnd >= minSilenceSamples) {
                    if (tempEnd - curStart >= minSpeechSamples) {
                        rawSegs.push_back({curStart, tempEnd});
                    }
                    triggered = false;
                    tempEnd = 0;
                }
            }
        }
        if (triggered) {
            int endSample = static_cast<int>(totalSamples);
            if (endSample - curStart >= minSpeechSamples) {
                rawSegs.push_back({curStart, endSample});
            }
        }

        if (rawSegs.empty()) {
            errOut = "NO_SPEECH_DETECTED";
            return false;
        }

        // 应用前后 speechPadMs 并处理相邻句段重叠边界
        for (size_t i = 0; i < rawSegs.size(); ++i) {
            rawSegs[i].startSample = (std::max)(0, rawSegs[i].startSample - speechPadSamples);
            rawSegs[i].endSample = (std::min)(static_cast<int>(totalSamples), rawSegs[i].endSample + speechPadSamples);
        }
        for (size_t i = 1; i < rawSegs.size(); ++i) {
            if (rawSegs[i].startSample < rawSegs[i - 1].endSample) {
                int mid = (rawSegs[i - 1].endSample + rawSegs[i].startSample) / 2;
                rawSegs[i - 1].endSample = mid;
                rawSegs[i].startSample = mid;
            }
        }

        // 将超过 kMaxSegmentMs (9000ms) 的超长句段在 [5500ms, 9000ms] 内按 VAD 概率最低谷或最低能量气口切分
        auto chunkEnergy = [&](size_t chunkIdx) -> float {
            const size_t startOff = chunkIdx * kWindowSamples;
            if (startOff >= totalSamples) return 0.0f;
            const size_t endOff = (std::min)(totalSamples, startOff + static_cast<size_t>(kWindowSamples));
            double sumSq = 0.0;
            for (size_t k = startOff; k < endOff; ++k) {
                const float v = pcm16k[k];
                sumSq += static_cast<double>(v) * static_cast<double>(v);
            }
            const size_t count = endOff - startOff;
            return count > 0 ? static_cast<float>(sumSq / static_cast<double>(count)) : 0.0f;
        };

        for (const auto& rs : rawSegs) {
            int sMs = static_cast<int>(static_cast<int64_t>(rs.startSample) * 1000 / kSampleRate);
            int eMs = static_cast<int>(static_cast<int64_t>(rs.endSample) * 1000 / kSampleRate);
            while (eMs - sMs > kMaxSegmentMs) {
                int searchStartMs = sMs + kSplitMinOffsetMs;
                int searchEndMs = sMs + kMaxSegmentMs;
                size_t c0 = static_cast<size_t>(static_cast<int64_t>(searchStartMs) * kSampleRate / (1000 * kWindowSamples));
                size_t c1 = static_cast<size_t>(static_cast<int64_t>(searchEndMs) * kSampleRate / (1000 * kWindowSamples));
                c0 = (std::min)(c0, numChunks - 1);
                c1 = (std::min)(c1, numChunks - 1);

                size_t bestProbChunk = c1;
                float minProb = 2.0f;
                for (size_t c = c0; c <= c1; ++c) {
                    if (probs[c] < minProb) {
                        minProb = probs[c];
                        bestProbChunk = c;
                    }
                }

                size_t chosenChunk = c1;
                if (minProb < threshold && bestProbChunk >= c0 && bestProbChunk <= c1) {
                    // VAD 区间内存在明显人声停顿谷底
                    chosenChunk = bestProbChunk;
                } else {
                    // 连续说唱/高密人声场景 VAD 概率持续高于阈值：改选窗口内短时能量最低的气口/辅音谷底
                    float minE = 1e30f;
                    size_t bestEChunk = (c0 + c1) / 2;
                    for (size_t c = c0; c <= c1; ++c) {
                        const float e = chunkEnergy(c);
                        if (e < minE) {
                            minE = e;
                            bestEChunk = c;
                        }
                    }
                    chosenChunk = bestEChunk;
                }

                int splitMs = searchEndMs;
                if (chosenChunk >= c0 && chosenChunk <= c1) {
                    int candidateMs = static_cast<int>(static_cast<int64_t>(chosenChunk) * kWindowSamples * 1000 / kSampleRate);
                    if (candidateMs >= searchStartMs && candidateMs <= searchEndMs) {
                        splitMs = candidateMs;
                    }
                }
                if (splitMs - sMs >= kMinSpeechMs) {
                    outSegments.push_back({sMs, splitMs});
                }
                sMs = splitMs;
            }
            if (eMs - sMs >= kMinSpeechMs) {
                outSegments.push_back({sMs, eMs});
            }
        }

        if (outSegments.empty()) {
            errOut = "NO_SPEECH_DETECTED";
            return false;
        }
        return true;
    }

private:
    std::wstring dllDir_;
    std::wstring loadedPath_;
    HMODULE hOrtDll_ = nullptr;
    const OrtApi* api_ = nullptr;
    OrtEnv* env_ = nullptr;
    OrtSessionOptions* sessOpts_ = nullptr;
    OrtSession* session_ = nullptr;
    OrtMemoryInfo* memInfo_ = nullptr;
    bool isV5_ = true;
    std::vector<std::string> inputNames_;
    std::vector<std::string> outputNames_;

    std::string ConsumeStatus(OrtStatus* st) {
        if (!st || !api_) return "";
        std::string msg = api_->GetErrorMessage(st);
        api_->ReleaseStatus(st);
        return msg;
    }

    bool EnsureOrtApi(const std::wstring& dllDir, std::string& errOut) {
        if (api_) return true;
        return ::aligner::OrtLoader().EnsureApi(dllDir, api_, errOut);
    }

    bool InferChunksV5(const std::vector<float>& pcm16k,
                       size_t numChunks,
                       const std::atomic<bool>* cancelFlag,
                       std::vector<float>& probs,
                       std::string& errOut) {
        constexpr int kInLen = kContextSamplesV5 + kWindowSamples;  // 576
        std::vector<float> winBuf(kInLen, 0.0f);
        std::vector<float> state(2 * 1 * 128, 0.0f);
        std::vector<float> nextState(2 * 1 * 128, 0.0f);
        int64_t srVal = kSampleRate;

        int64_t inShape[2] = {1, kInLen};
        int64_t stateShape[3] = {2, 1, 128};
        int64_t srShape[1] = {1};

        const char* inNames[3] = {
            inputNames_.size() > 0 ? inputNames_[0].c_str() : "input",
            inputNames_.size() > 1 ? inputNames_[1].c_str() : "state",
            inputNames_.size() > 2 ? inputNames_[2].c_str() : "sr"
        };
        const char* outNames[2] = {
            outputNames_.size() > 0 ? outputNames_[0].c_str() : "output",
            outputNames_.size() > 1 ? outputNames_[1].c_str() : "stateN"
        };

        // 按名称定位 state 和 sr，兼容不同导出顺序
        int idxInput = 0, idxState = 1, idxSr = 2;
        for (int i = 0; i < 3 && i < static_cast<int>(inputNames_.size()); ++i) {
            if (inputNames_[i] == "input") idxInput = i;
            else if (inputNames_[i] == "state") idxState = i;
            else if (inputNames_[i] == "sr") idxSr = i;
        }

        for (size_t c = 0; c < numChunks; ++c) {
            if (cancelFlag && cancelFlag->load()) {
                errOut = "任务已取消";
                return false;
            }
            if (c == 0) {
                std::fill(winBuf.begin(), winBuf.begin() + kContextSamplesV5, 0.0f);
            } else {
                std::memcpy(winBuf.data(),
                            winBuf.data() + kWindowSamples,
                            static_cast<size_t>(kContextSamplesV5) * sizeof(float));
            }
            const size_t offset = c * kWindowSamples;
            const size_t take = (std::min)(static_cast<size_t>(kWindowSamples), pcm16k.size() - offset);
            std::memcpy(winBuf.data() + kContextSamplesV5, pcm16k.data() + offset, take * sizeof(float));
            if (take < kWindowSamples) {
                std::fill(winBuf.begin() + kContextSamplesV5 + take, winBuf.end(), 0.0f);
            }

            OrtValue* inTensors[3] = {nullptr, nullptr, nullptr};
            OrtValue* outTensors[2] = {nullptr, nullptr};
            auto cleanup = [&]() {
                for (auto* p : inTensors) if (p) api_->ReleaseValue(p);
                for (auto* p : outTensors) if (p) api_->ReleaseValue(p);
            };

            OrtStatus* st = nullptr;
            st = api_->CreateTensorWithDataAsOrtValue(
                memInfo_, winBuf.data(), winBuf.size() * sizeof(float),
                inShape, 2, ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT, &inTensors[idxInput]);
            if (st) { errOut = ConsumeStatus(st); cleanup(); return false; }

            st = api_->CreateTensorWithDataAsOrtValue(
                memInfo_, state.data(), state.size() * sizeof(float),
                stateShape, 3, ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT, &inTensors[idxState]);
            if (st) { errOut = ConsumeStatus(st); cleanup(); return false; }

            st = api_->CreateTensorWithDataAsOrtValue(
                memInfo_, &srVal, sizeof(int64_t),
                srShape, 1, ONNX_TENSOR_ELEMENT_DATA_TYPE_INT64, &inTensors[idxSr]);
            if (st) { errOut = ConsumeStatus(st); cleanup(); return false; }

            const OrtValue* constIn[3] = {inTensors[0], inTensors[1], inTensors[2]};
            st = api_->Run(session_, nullptr, inNames, constIn, 3, outNames, 2, outTensors);
            if (st) { errOut = "Silero VAD v5 推理失败: " + ConsumeStatus(st); cleanup(); return false; }

            float* pOut = nullptr;
            float* pStateN = nullptr;
            if (OrtStatus* s0 = api_->GetTensorMutableData(outTensors[0], reinterpret_cast<void**>(&pOut))) api_->ReleaseStatus(s0);
            if (OrtStatus* s1 = api_->GetTensorMutableData(outTensors[1], reinterpret_cast<void**>(&pStateN))) api_->ReleaseStatus(s1);
            if (pOut) probs[c] = pOut[0];
            if (pStateN) std::memcpy(nextState.data(), pStateN, state.size() * sizeof(float));
            state.swap(nextState);
            cleanup();
        }
        return true;
    }

    bool InferChunksV4(const std::vector<float>& pcm16k,
                       size_t numChunks,
                       const std::atomic<bool>* cancelFlag,
                       std::vector<float>& probs,
                       std::string& errOut) {
        std::vector<float> winBuf(kWindowSamples, 0.0f);
        std::vector<float> h(2 * 1 * 64, 0.0f);
        std::vector<float> cState(2 * 1 * 64, 0.0f);
        int64_t srVal = kSampleRate;

        int64_t inShape[2] = {1, kWindowSamples};
        int64_t hcShape[3] = {2, 1, 64};
        int64_t srShape[1] = {1};

        const char* inNames[4] = {
            inputNames_.size() > 0 ? inputNames_[0].c_str() : "input",
            inputNames_.size() > 1 ? inputNames_[1].c_str() : "sr",
            inputNames_.size() > 2 ? inputNames_[2].c_str() : "h",
            inputNames_.size() > 3 ? inputNames_[3].c_str() : "c"
        };
        const char* outNames[3] = {
            outputNames_.size() > 0 ? outputNames_[0].c_str() : "output",
            outputNames_.size() > 1 ? outputNames_[1].c_str() : "hn",
            outputNames_.size() > 2 ? outputNames_[2].c_str() : "cn"
        };

        int idxInput = 0, idxSr = 1, idxH = 2, idxC = 3;
        for (int i = 0; i < 4 && i < static_cast<int>(inputNames_.size()); ++i) {
            if (inputNames_[i] == "input") idxInput = i;
            else if (inputNames_[i] == "sr") idxSr = i;
            else if (inputNames_[i] == "h") idxH = i;
            else if (inputNames_[i] == "c") idxC = i;
        }

        for (size_t ch = 0; ch < numChunks; ++ch) {
            if (cancelFlag && cancelFlag->load()) {
                errOut = "任务已取消";
                return false;
            }
            const size_t offset = ch * kWindowSamples;
            const size_t take = (std::min)(static_cast<size_t>(kWindowSamples), pcm16k.size() - offset);
            std::memcpy(winBuf.data(), pcm16k.data() + offset, take * sizeof(float));
            if (take < kWindowSamples) {
                std::fill(winBuf.begin() + take, winBuf.end(), 0.0f);
            }

            OrtValue* inTensors[4] = {nullptr, nullptr, nullptr, nullptr};
            OrtValue* outTensors[3] = {nullptr, nullptr, nullptr};
            auto cleanup = [&]() {
                for (auto* p : inTensors) if (p) api_->ReleaseValue(p);
                for (auto* p : outTensors) if (p) api_->ReleaseValue(p);
            };

            OrtStatus* st = nullptr;
            st = api_->CreateTensorWithDataAsOrtValue(
                memInfo_, winBuf.data(), winBuf.size() * sizeof(float),
                inShape, 2, ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT, &inTensors[idxInput]);
            if (st) { errOut = ConsumeStatus(st); cleanup(); return false; }

            st = api_->CreateTensorWithDataAsOrtValue(
                memInfo_, &srVal, sizeof(int64_t),
                srShape, 1, ONNX_TENSOR_ELEMENT_DATA_TYPE_INT64, &inTensors[idxSr]);
            if (st) { errOut = ConsumeStatus(st); cleanup(); return false; }

            st = api_->CreateTensorWithDataAsOrtValue(
                memInfo_, h.data(), h.size() * sizeof(float),
                hcShape, 3, ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT, &inTensors[idxH]);
            if (st) { errOut = ConsumeStatus(st); cleanup(); return false; }

            st = api_->CreateTensorWithDataAsOrtValue(
                memInfo_, cState.data(), cState.size() * sizeof(float),
                hcShape, 3, ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT, &inTensors[idxC]);
            if (st) { errOut = ConsumeStatus(st); cleanup(); return false; }

            const OrtValue* constIn[4] = {inTensors[0], inTensors[1], inTensors[2], inTensors[3]};
            st = api_->Run(session_, nullptr, inNames, constIn, 4, outNames, 3, outTensors);
            if (st) { errOut = "Silero VAD v4 推理失败: " + ConsumeStatus(st); cleanup(); return false; }

            float* pOut = nullptr;
            float* pHn = nullptr;
            float* pCn = nullptr;
            if (OrtStatus* s0 = api_->GetTensorMutableData(outTensors[0], reinterpret_cast<void**>(&pOut))) api_->ReleaseStatus(s0);
            if (OrtStatus* s1 = api_->GetTensorMutableData(outTensors[1], reinterpret_cast<void**>(&pHn))) api_->ReleaseStatus(s1);
            if (OrtStatus* s2 = api_->GetTensorMutableData(outTensors[2], reinterpret_cast<void**>(&pCn))) api_->ReleaseStatus(s2);
            if (pOut) probs[ch] = pOut[0];
            if (pHn) std::memcpy(h.data(), pHn, h.size() * sizeof(float));
            if (pCn) std::memcpy(cState.data(), pCn, cState.size() * sizeof(float));
            cleanup();
        }
        return true;
    }
};

}  // namespace lyricforge::local_asr
