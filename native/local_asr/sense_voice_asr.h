#pragma once
#define WIN32_LEAN_AND_MEAN
#include <windows.h>

#include "../ctc_model.h"
#include "local_asr_interface.h"

#include <algorithm>
#include <atomic>
#include <cstdlib>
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
            // 注：本地 ASR 转写模式启用 withItn=true 让 SenseVoice 原生输出标点；
            // CtcAcousticModel::RunWindow 内部已剔除 SenseVoice 前 4 个前缀帧
            if (!model_.RunWindow(vocalPcm16k.data() + s0, s1 - s0, normLang, logits, outT, outV, segErr, /*withItn=*/true)) {
                if (progressCb) progressCb(idx + 1, segTotal, nullptr);
                continue;
            }

            std::vector<TimedToken> timedTokens;
            GreedyCtcDecodeTimed(logits, outT, outV, timedTokens);
            std::vector<LocalAsrLine> subLines;
            SplitTimedTokensToLines(timedTokens, seg.startMs, seg.endMs, model_.FrameStrideMs(), subLines);

            if (!subLines.empty()) {
                for (auto& sl : subLines) {
                    outLines.push_back(std::move(sl));
                    if (progressCb) progressCb(idx + 1, segTotal, &outLines.back());
                }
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

    struct TimedToken {
        int frameIdx = 0;
        std::string rawTok;
    };

    void GreedyCtcDecodeTimed(const std::vector<float>& logits, int T, int V,
                              std::vector<TimedToken>& outTokens) const {
        outTokens.clear();
        if (T <= 0 || V <= 0 || idToToken_.empty()) return;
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
            outTokens.push_back({t, tok});
        }
    }

    static bool HasSentencePunctuationUtf8(const std::string& s) {
        if (s.find("。") != std::string::npos ||
            s.find("！") != std::string::npos ||
            s.find("？") != std::string::npos ||
            s.find("；") != std::string::npos ||
            s.find("，") != std::string::npos) {
            return true;
        }
        for (char c : s) {
            if (c == '!' || c == '?' || c == ';' || c == ',') return true;
        }
        return false;
    }

    static bool StartsWithWordBoundary(const std::string& rawTok) {
        // SentencePiece 词首标记 U+2581 ('▁') 或非 ASCII（中日韩单字）均可视作安全切分边界
        if (rawTok.empty()) return true;
        if (rawTok.size() >= 3 &&
            static_cast<unsigned char>(rawTok[0]) == 0xE2 &&
            static_cast<unsigned char>(rawTok[1]) == 0x96 &&
            static_cast<unsigned char>(rawTok[2]) == 0x81) {
            return true;
        }
        return static_cast<unsigned char>(rawTok[0]) >= 0x80;
    }

    static int EstimateVisualUnitsUtf8(const std::string& s) {
        int units = 0;
        bool inAsciiWord = false;
        for (size_t i = 0; i < s.size();) {
            unsigned char b = static_cast<unsigned char>(s[i]);
            if (b < 0x80) {
                if ((b >= 'A' && b <= 'Z') || (b >= 'a' && b <= 'z') || (b >= '0' && b <= '9')) {
                    if (!inAsciiWord) {
                        units += 2;  // 约 1 个英文词 ≈ 2 个中文视觉单位
                        inAsciiWord = true;
                    }
                } else {
                    inAsciiWord = false;
                }
                ++i;
            } else {
                inAsciiWord = false;
                size_t step = 1;
                if ((b & 0xE0) == 0xC0) step = 2;
                else if ((b & 0xF0) == 0xE0) step = 3;
                else if ((b & 0xF8) == 0xF0) step = 4;
                units += 1;
                i += step;
            }
        }
        return units;
    }

    static std::string JoinTokensCleaned(const std::vector<TimedToken>& tokens, size_t lo, size_t hi) {
        std::string raw;
        for (size_t i = lo; i < hi; ++i) {
            raw += tokens[i].rawTok;
        }
        return CleanSentencePieceText(raw);
    }

    // 针对无标点超长句，利用 CTC token 帧间停顿（气口）递归拆分为自然歌词行
    static void SplitTokenSpanRecursive(const std::vector<TimedToken>& tokens,
                                        size_t lo, size_t hi,
                                        int segStartMs, int segEndMs, int frameStrideMs,
                                        std::vector<LocalAsrLine>& outLines) {
        if (lo >= hi) return;
        std::string text = JoinTokensCleaned(tokens, lo, hi);
        if (text.empty()) return;

        const int units = EstimateVisualUnitsUtf8(text);
        const bool hasPunct = HasSentencePunctuationUtf8(text);
        const size_t count = hi - lo;

        // 有标点时交由后续 JS 标点分句器做精细均衡切分；无标点且偏长时利用 CTC 帧间气口切开
        const bool shouldSplit = !hasPunct && count >= 6 && (units > 20);
        if (shouldSplit) {
            // 优先在中间 [25%, 75%] 范围内寻找帧间隔 >= 3 帧（~180ms）的最大停顿气口
            size_t minSplit = lo + (std::max)(static_cast<size_t>(2), count / 4);
            size_t maxSplit = hi - (std::max)(static_cast<size_t>(2), count / 4);
            if (minSplit < maxSplit) {
                int bestGap = -1;
                size_t bestIdx = 0;
                const size_t mid = lo + count / 2;

                for (size_t i = minSplit; i <= maxSplit; ++i) {
                    if (!StartsWithWordBoundary(tokens[i].rawTok)) continue;
                    const int gap = tokens[i].frameIdx - tokens[i - 1].frameIdx;
                    if (gap > bestGap ||
                        (gap == bestGap && bestIdx > 0 &&
                         std::abs(static_cast<int>(i) - static_cast<int>(mid)) <
                         std::abs(static_cast<int>(bestIdx) - static_cast<int>(mid)))) {
                        bestGap = gap;
                        bestIdx = i;
                    }
                }

                // 满足明显停顿（>= 3 帧 ≈ 180ms）或严重超长（> 26 单位）时执行切分
                if (bestIdx > lo && bestIdx < hi && (bestGap >= 3 || units > 26)) {
                    SplitTokenSpanRecursive(tokens, lo, bestIdx, segStartMs, segEndMs, frameStrideMs, outLines);
                    SplitTokenSpanRecursive(tokens, bestIdx, hi, segStartMs, segEndMs, frameStrideMs, outLines);
                    return;
                }
            }
        }

        const int stride = (frameStrideMs > 0) ? frameStrideMs : 60;
        int startMs = segStartMs + tokens[lo].frameIdx * stride;
        int endMs = segStartMs + (tokens[hi - 1].frameIdx + 1) * stride;
        startMs = (std::max)(segStartMs, (std::min)(segEndMs, startMs));
        endMs = (std::max)(startMs, (std::min)(segEndMs, endMs));
        outLines.push_back({startMs, endMs, std::move(text)});
    }

    static void SplitTimedTokensToLines(const std::vector<TimedToken>& tokens,
                                        int segStartMs, int segEndMs, int frameStrideMs,
                                        std::vector<LocalAsrLine>& outLines) {
        outLines.clear();
        if (tokens.empty()) return;
        SplitTokenSpanRecursive(tokens, 0, tokens.size(), segStartMs, segEndMs, frameStrideMs, outLines);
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
