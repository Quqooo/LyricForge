#pragma once
#define WIN32_LEAN_AND_MEAN
#include <windows.h>

#include "../ctc_model.h"
#include "local_asr_interface.h"

#include <algorithm>
#include <atomic>
#include <cstdint>
#include <functional>
#include <string>
#include <vector>

namespace lyricforge::local_asr {

class SenseVoiceAsrEngine : public ILocalAsrEngine {
public:
    static constexpr int kSampleRate = 16000;

    SenseVoiceAsrEngine() = default;
    ~SenseVoiceAsrEngine() override { Unload(); }

    SenseVoiceAsrEngine(const SenseVoiceAsrEngine&) = delete;
    SenseVoiceAsrEngine& operator=(const SenseVoiceAsrEngine&) = delete;

    void SetDllDir(const std::wstring& dllDir) { dllDir_ = dllDir; }

    static bool IsFilesPresent(const std::wstring& dir) {
        if (dir.empty()) return false;
        std::wstring m1 = dir + L"\\model.int8.onnx";
        std::wstring m2 = dir + L"\\model.onnx";
        std::wstring tok = dir + L"\\tokens.txt";
        bool hasModel = (GetFileAttributesW(m1.c_str()) != INVALID_FILE_ATTRIBUTES) ||
                        (GetFileAttributesW(m2.c_str()) != INVALID_FILE_ATTRIBUTES);
        bool hasTok = (GetFileAttributesW(tok.c_str()) != INVALID_FILE_ATTRIBUTES);
        return hasModel && hasTok;
    }

    bool IsLoaded() const override { return model_.IsLoaded(); }

    bool Load(const std::wstring& modelDir, int numThreads, std::string& errOut) override {
        return LoadWithDllDir(dllDir_, modelDir, numThreads, errOut);
    }

    bool LoadWithDllDir(const std::wstring& dllDir, const std::wstring& modelDir,
                        int numThreads, std::string& errOut) {
        if (model_.IsLoaded() && loadedDir_ == modelDir && loadedThreads_ == numThreads) {
            return true;
        }
        Unload();
        if (!dllDir.empty()) dllDir_ = dllDir;
        if (!model_.Load(dllDir_, modelDir, numThreads, errOut)) {
            return false;
        }
        BuildIdToTokenMap();
        loadedDir_ = modelDir;
        loadedThreads_ = numThreads;
        return true;
    }

    void Unload() override {
        model_.Unload();
        idToToken_.clear();
        loadedDir_.clear();
        loadedThreads_ = 0;
    }

    bool TranscribeSegments(const std::vector<float>& vocalPcm16k,
                            const std::vector<VadSegment>& segments,
                            const std::string& langHint,
                            std::vector<LocalAsrLine>& outLines,
                            std::string& errOut) override {
        return TranscribeSegmentsEx(vocalPcm16k, segments, langHint, nullptr, nullptr, outLines, errOut);
    }

    bool TranscribeSegmentsEx(const std::vector<float>& vocalPcm16k,
                              const std::vector<VadSegment>& segments,
                              const std::string& langHint,
                              const std::atomic<bool>* cancelFlag,
                              const std::function<void(int segDone, int segTotal, const LocalAsrLine* maybeLine)>& progressCb,
                              std::vector<LocalAsrLine>& outLines,
                              std::string& errOut) {
        outLines.clear();
        if (!model_.IsLoaded()) {
            errOut = "SenseVoice 模型未加载";
            return false;
        }
        if (vocalPcm16k.empty() || segments.empty()) {
            return true;
        }

        const std::string normLang = NormalizeLang(langHint);
        const int segTotal = static_cast<int>(segments.size());
        std::vector<float> logits;

        for (int idx = 0; idx < segTotal; ++idx) {
            if (cancelFlag && cancelFlag->load()) {
                errOut = "任务已取消";
                return false;
            }
            const auto& seg = segments[static_cast<size_t>(idx)];
            size_t s0 = static_cast<size_t>((std::max)(0, seg.startMs)) * kSampleRate / 1000;
            size_t s1 = (std::min)(vocalPcm16k.size(),
                                   static_cast<size_t>((std::max)(0, seg.endMs)) * kSampleRate / 1000);
            if (s1 <= s0 || (s1 - s0) < static_cast<size_t>(kSampleRate / 10)) {
                if (progressCb) progressCb(idx + 1, segTotal, nullptr);
                continue;
            }

            int outT = 0, outV = 0;
            std::string segErr;
            // 注：CtcAcousticModel::RunWindow 内部已剔除 SenseVoice 前 4 个前缀帧，此处直接消费 outLogits
            if (!model_.RunWindow(vocalPcm16k.data() + s0, s1 - s0, normLang, logits, outT, outV, segErr)) {
                if (progressCb) progressCb(idx + 1, segTotal, nullptr);
                continue;
            }

            std::string text = GreedyCtcDecode(logits, outT, outV);
            if (!text.empty()) {
                LocalAsrLine line{seg.startMs, seg.endMs, std::move(text)};
                outLines.push_back(line);
                if (progressCb) progressCb(idx + 1, segTotal, &outLines.back());
            } else {
                if (progressCb) progressCb(idx + 1, segTotal, nullptr);
            }
        }
        return true;
    }

private:
    std::wstring dllDir_;
    std::wstring loadedDir_;
    int loadedThreads_ = 0;
    aligner::CtcAcousticModel model_;
    std::vector<std::string> idToToken_;

    void BuildIdToTokenMap() {
        const int vocab = model_.VocabSize();
        idToToken_.assign(static_cast<size_t>((std::max)(vocab, 0)), "");
        for (const auto& kv : model_.TokenToId()) {
            if (kv.second >= 0 && kv.second < vocab) {
                idToToken_[static_cast<size_t>(kv.second)] = kv.first;
            }
        }
    }

    static std::string NormalizeLang(const std::string& lang) {
        if (lang == "zh" || lang == "en" || lang == "ja" || lang == "yue" || lang == "ko") {
            return lang;
        }
        return "auto";
    }

    static bool IsControlToken(const std::string& tok) {
        if (tok.empty()) return true;
        if (tok.size() >= 4 && tok[0] == '<' && tok[1] == '|' &&
            tok[tok.size() - 2] == '|' && tok[tok.size() - 1] == '>') {
            return true;
        }
        if (tok == "<unk>" || tok == "<s>" || tok == "</s>" || tok == "<blk>") return true;
        return false;
    }

    std::string GreedyCtcDecode(const std::vector<float>& logits, int T, int V) const {
        if (T <= 0 || V <= 0 || idToToken_.empty()) return "";
        std::string raw;
        int prevId = -1;
        for (int t = 0; t < T; ++t) {
            const float* row = logits.data() + static_cast<size_t>(t) * V;
            int bestId = 0;
            float bestVal = row[0];
            for (int v = 1; v < V; ++v) {
                if (row[v] > bestVal) {
                    bestVal = row[v];
                    bestId = v;
                }
            }
            if (bestId == prevId) continue;
            prevId = bestId;
            if (bestId == 0 || bestId >= static_cast<int>(idToToken_.size())) continue;
            const std::string& tok = idToToken_[static_cast<size_t>(bestId)];
            if (IsControlToken(tok)) continue;
            raw += tok;
        }
        return CleanSentencePieceText(raw);
    }

    static std::string CleanSentencePieceText(const std::string& raw) {
        // 将 U+2581 ('▁' = \xE2\x96\x81) 替换为空格并规范化空白
        std::string spaced;
        spaced.reserve(raw.size());
        for (size_t i = 0; i < raw.size();) {
            if (i + 2 < raw.size() &&
                static_cast<unsigned char>(raw[i]) == 0xE2 &&
                static_cast<unsigned char>(raw[i + 1]) == 0x96 &&
                static_cast<unsigned char>(raw[i + 2]) == 0x81) {
                spaced.push_back(' ');
                i += 3;
            } else {
                spaced.push_back(raw[i]);
                ++i;
            }
        }
        // 折叠连续空白并剔除首尾空白
        std::string out;
        out.reserve(spaced.size());
        bool prevSpace = true;
        for (unsigned char c : spaced) {
            if (c == ' ' || c == '\t' || c == '\r' || c == '\n') {
                if (!prevSpace) {
                    out.push_back(' ');
                    prevSpace = true;
                }
            } else {
                out.push_back(static_cast<char>(c));
                prevSpace = false;
            }
        }
        while (!out.empty() && out.back() == ' ') out.pop_back();
        return out;
    }
};

}  // namespace lyricforge::local_asr
