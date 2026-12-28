#pragma once
#include "ctc_model.h"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <limits>
#include <string>
#include <unordered_map>
#include <vector>

namespace aligner {

struct AlignedWord {
    std::string word;
    int startMs = 0;
    int durationMs = 0;
};

struct LyricLineInput {
    int index = 0;
    int startMs = 0;
    int endMs = 0;
    std::string text;
};

struct LyricLineResult {
    int index = 0;
    bool usedModel = false;
    float confidence = 0.0f;
    std::vector<AlignedWord> words;
};

// UTF-8 解码辅助
inline uint32_t NextUtf8(const std::string& s, size_t& pos) {
    unsigned char c = static_cast<unsigned char>(s[pos]);
    if (c < 0x80) { ++pos; return c; }
    if ((c >> 5) == 0x6 && pos + 1 < s.size()) {
        uint32_t cp = ((c & 0x1F) << 6) | (static_cast<unsigned char>(s[pos + 1]) & 0x3F);
        pos += 2;
        return cp;
    }
    if ((c >> 4) == 0xE && pos + 2 < s.size()) {
        uint32_t cp = ((c & 0x0F) << 12) |
                      ((static_cast<unsigned char>(s[pos + 1]) & 0x3F) << 6) |
                      (static_cast<unsigned char>(s[pos + 2]) & 0x3F);
        pos += 3;
        return cp;
    }
    if ((c >> 3) == 0x1E && pos + 3 < s.size()) {
        uint32_t cp = ((c & 0x07) << 18) |
                      ((static_cast<unsigned char>(s[pos + 1]) & 0x3F) << 12) |
                      ((static_cast<unsigned char>(s[pos + 2]) & 0x3F) << 6) |
                      (static_cast<unsigned char>(s[pos + 3]) & 0x3F);
        pos += 4;
        return cp;
    }
    ++pos;
    return c;
}

inline bool IsCjkOrKana(uint32_t cp) {
    return (cp >= 0x4E00 && cp <= 0x9FFF) ||   // CJK 统一表意文字
           (cp >= 0x3400 && cp <= 0x4DBF) ||   // CJK 扩展A
           (cp >= 0x3040 && cp <= 0x309F) ||   // 平假名
           (cp >= 0x30A0 && cp <= 0x30FF) ||   // 片假名
           (cp >= 0xAC00 && cp <= 0xD7AF);     // 韩文
}

inline bool IsAsciiWordChar(uint32_t cp) {
    return (cp >= 'a' && cp <= 'z') || (cp >= 'A' && cp <= 'Z') ||
           (cp >= '0' && cp <= '9') || cp == '\'' || cp == '-';
}

inline bool IsSpace(uint32_t cp) {
    return cp == ' ' || cp == '\t' || cp == 0x3000;
}

inline std::string ToLowerAscii(const std::string& s) {
    std::string out = s;
    for (char& c : out) {
        if (c >= 'A' && c <= 'Z') c = static_cast<char>(c - 'A' + 'a');
    }
    return out;
}

// 根据歌词字符统计猜测语种提示（混排或不确定返回 "auto"）
inline std::string DetectLanguageHint(const std::vector<LyricLineInput>& lines) {
    int kana = 0, han = 0, latin = 0;
    for (const auto& l : lines) {
        size_t pos = 0;
        while (pos < l.text.size()) {
            uint32_t cp = NextUtf8(l.text, pos);
            if ((cp >= 0x3040 && cp <= 0x30FF)) ++kana;
            else if ((cp >= 0x4E00 && cp <= 0x9FFF)) ++han;
            else if ((cp >= 'a' && cp <= 'z') || (cp >= 'A' && cp <= 'Z')) ++latin;
        }
    }
    if (kana >= 3) return "ja";
    if (han >= 4 && latin < han) return "zh";
    if (latin >= 10 && han == 0 && kana == 0) return "en";
    return "auto";
}

struct DisplayUnit {
    std::string displayText;   // 最终渲染给 RNP 的字/词（保留空格与标点）
    std::string cleanText;     // 去除标点用于匹配词表的文本
    std::vector<int> tokenIds; // 对应的 CTC token IDs（可为空表示 OOV）
    float weight = 1.0f;       // 回退均匀分配时的相对权重
};

// 将一行三语歌词拆分为逐字/逐词显示单元并映射到 SenseVoice SentencePiece token ID
inline std::vector<DisplayUnit> TokenizeLine(const std::string& text,
                                             const std::unordered_map<std::string, int>& vocab) {
    std::vector<DisplayUnit> units;
    size_t pos = 0;
    const size_t n = text.size();

    while (pos < n) {
        size_t start = pos;
        uint32_t cp = NextUtf8(text, pos);

        if (IsSpace(cp)) {
            if (!units.empty()) units.back().displayText.append(text, start, pos - start);
            continue;
        }

        if (IsCjkOrKana(cp)) {
            DisplayUnit u;
            u.displayText = text.substr(start, pos - start);
            u.cleanText = u.displayText;
            u.weight = 1.0f;
            units.push_back(std::move(u));
            continue;
        }

        if (IsAsciiWordChar(cp)) {
            while (pos < n) {
                size_t p2 = pos;
                uint32_t c2 = NextUtf8(text, p2);
                if (!IsAsciiWordChar(c2)) break;
                pos = p2;
            }
            DisplayUnit u;
            u.displayText = text.substr(start, pos - start);
            u.cleanText = ToLowerAscii(u.displayText);
            u.weight = static_cast<float>((std::max)(1.0, u.cleanText.size() * 0.45));
            units.push_back(std::move(u));
            continue;
        }

        // 标点/符号附着在前一个单元上（若在行首则附着到下一个或独立保留）
        std::string punct = text.substr(start, pos - start);
        if (!units.empty()) {
            units.back().displayText += punct;
        } else {
            DisplayUnit u;
            u.displayText = punct;
            u.weight = 0.3f;
            units.push_back(std::move(u));
        }
    }

    // 映射 cleanText -> SentencePiece token IDs（贪心最长匹配）
    const std::string spPrefix = "\xE2\x96\x81"; // U+2581 '▁'
    for (auto& u : units) {
        if (u.cleanText.empty()) continue;

        // 1. 直接查整词（带或不带 '▁' 前缀）
        auto it = vocab.find(u.cleanText);
        if (it != vocab.end() && it->second > 0) {
            u.tokenIds.push_back(it->second);
            continue;
        }
        it = vocab.find(spPrefix + u.cleanText);
        if (it != vocab.end() && it->second > 0) {
            u.tokenIds.push_back(it->second);
            continue;
        }

        // 2. 贪心 BPE 子词切分（主要用于英文单词）
        std::string s = u.cleanText;
        size_t p = 0;
        while (p < s.size()) {
            int matchedId = -1;
            size_t matchedLen = 0;
            size_t maxTry = (std::min)(s.size() - p, static_cast<size_t>(16));
            for (size_t len = maxTry; len >= 1; --len) {
                std::string piece = s.substr(p, len);
                if (p == 0) {
                    auto itP = vocab.find(spPrefix + piece);
                    if (itP != vocab.end() && itP->second > 0) {
                        matchedId = itP->second;
                        matchedLen = len;
                        break;
                    }
                }
                auto it2 = vocab.find(piece);
                if (it2 != vocab.end() && it2->second > 0) {
                    matchedId = it2->second;
                    matchedLen = len;
                    break;
                }
            }
            if (matchedId > 0) {
                u.tokenIds.push_back(matchedId);
                p += matchedLen;
            } else {
                // 跳过当前 UTF-8 字符
                NextUtf8(s, p);
            }
        }
    }

    return units;
}

// 平滑均匀分布回退（用于模型未命中、纯伴奏或低置信度行）
inline LyricLineResult BuildFallbackLine(const LyricLineInput& line, const std::vector<DisplayUnit>& units) {
    LyricLineResult res;
    res.index = line.index;
    res.usedModel = false;
    res.confidence = 0.0f;
    if (units.empty()) return res;

    const int totalDur = (std::max)(200, line.endMs - line.startMs);
    float sumW = 0.0f;
    for (const auto& u : units) sumW += (std::max)(0.2f, u.weight);

    int cur = line.startMs;
    for (size_t i = 0; i < units.size(); ++i) {
        int dur = (i + 1 == units.size())
            ? (std::max)(60, line.startMs + totalDur - cur)
            : (std::max)(60, static_cast<int>(std::round(totalDur * ((std::max)(0.2f, units[i].weight) / sumW))));
        if (cur + dur > line.startMs + totalDur && i + 1 < units.size()) {
            dur = (std::max)(40, (line.startMs + totalDur - cur) / static_cast<int>(units.size() - i));
        }
        res.words.push_back({units[i].displayText, cur, dur});
        cur += dur;
    }
    return res;
}

// 在给定窗口的 CTC logits [T, V] 上，对单个或多个连续 LRC 句执行 Viterbi 强制对齐
inline std::vector<LyricLineResult> AlignWindowLines(
    const std::vector<LyricLineInput>& lines,
    int windowStartMs,
    int frameStrideMs,
    const std::vector<float>& logits,
    int T,
    int V,
    const std::unordered_map<std::string, int>& vocab) {

    std::vector<LyricLineResult> results;
    results.reserve(lines.size());

    // 预先计算每帧的 logsumexp，避免对整个 25055 词表做 softmax
    std::vector<float> frameLse(T, 0.0f);
    for (int t = 0; t < T; ++t) {
        const float* row = logits.data() + static_cast<size_t>(t) * V;
        float maxv = row[0];
        for (int v = 1; v < V; ++v) {
            if (row[v] > maxv) maxv = row[v];
        }
        double sumExp = 0.0;
        for (int v = 0; v < V; ++v) {
            sumExp += std::exp(static_cast<double>(row[v] - maxv));
        }
        frameLse[t] = maxv + static_cast<float>(std::log(sumExp));
    }

    auto logProb = [&](int t, int tokId) -> float {
        if (t < 0 || t >= T || tokId < 0 || tokId >= V) return -30.0f;
        return logits[static_cast<size_t>(t) * V + tokId] - frameLse[t];
    };

    for (const auto& line : lines) {
        auto units = TokenizeLine(line.text, vocab);
        if (units.empty()) {
            results.push_back({line.index, false, 0.0f, {}});
            continue;
        }

        // 展平 token 序列并记录每个 token 所属的 displayUnit 索引
        std::vector<int> tokenSeq;
        std::vector<int> tokenToUnit;
        for (int ui = 0; ui < static_cast<int>(units.size()); ++ui) {
            for (int tid : units[ui].tokenIds) {
                tokenSeq.push_back(tid);
                tokenToUnit.push_back(ui);
            }
        }

        // 计算该句在窗口内的帧区间 [f0, f1)
        const int padMs = 240;
        int f0 = (std::max)(0, (line.startMs - padMs - windowStartMs) / frameStrideMs);
        int f1 = (std::min)(T, (line.endMs + padMs - windowStartMs + frameStrideMs - 1) / frameStrideMs);
        int subT = f1 - f0;
        int L = static_cast<int>(tokenSeq.size());

        // 若无有效 token 或帧数不足，回退均匀分配
        if (L == 0 || subT < L) {
            results.push_back(BuildFallbackLine(line, units));
            continue;
        }

        // 构建 CTC 扩展状态序列：S = [0, tok_0, 0, tok_1, ..., tok_{L-1}, 0]，长度 M = 2*L + 1
        const int M = 2 * L + 1;
        std::vector<int> S(M, 0);
        for (int i = 0; i < L; ++i) S[2 * i + 1] = tokenSeq[i];

        const float NEG_INF = -1e30f;
        std::vector<float> dpPrev(M, NEG_INF), dpCurr(M, NEG_INF);
        std::vector<int8_t> backPtr(static_cast<size_t>(subT) * M, 0);

        dpPrev[0] = logProb(f0, S[0]);
        if (M > 1) dpPrev[1] = logProb(f0, S[1]);

        for (int t = 1; t < subT; ++t) {
            std::fill(dpCurr.begin(), dpCurr.end(), NEG_INF);
            int absT = f0 + t;
            int8_t* bp = backPtr.data() + static_cast<size_t>(t) * M;
            for (int s = 0; s < M; ++s) {
                float best = dpPrev[s];
                int8_t step = 0;
                if (s >= 1 && dpPrev[s - 1] > best) {
                    best = dpPrev[s - 1];
                    step = 1;
                }
                if (s >= 2 && S[s] != 0 && S[s] != S[s - 2] && dpPrev[s - 2] > best) {
                    best = dpPrev[s - 2];
                    step = 2;
                }
                if (best > NEG_INF * 0.5f) {
                    dpCurr[s] = best + logProb(absT, S[s]);
                    bp[s] = step;
                }
            }
            dpPrev.swap(dpCurr);
        }

        int bestEnd = M - 1;
        if (M >= 2 && dpPrev[M - 2] > dpPrev[M - 1]) bestEnd = M - 2;
        float bestScore = dpPrev[bestEnd];
        if (bestScore <= NEG_INF * 0.5f) {
            results.push_back(BuildFallbackLine(line, units));
            continue;
        }

        // 回溯得到每个状态对应的起止帧
        std::vector<int> path(subT, 0);
        int curS = bestEnd;
        for (int t = subT - 1; t >= 0; --t) {
            path[t] = curS;
            if (t > 0) curS -= backPtr[static_cast<size_t>(t) * M + curS];
        }

        // 统计每个 displayUnit 的起止帧
        const int U = static_cast<int>(units.size());
        std::vector<int> unitStartF(U, -1), unitEndF(U, -1);
        for (int t = 0; t < subT; ++t) {
            int s = path[t];
            if ((s & 1) == 1) {
                int tokIdx = s >> 1;
                int ui = tokenToUnit[tokIdx];
                if (unitStartF[ui] < 0) unitStartF[ui] = f0 + t;
                unitEndF[ui] = f0 + t + 1;
            }
        }

        // 转换为绝对 ms，并对 OOV 单元按相邻锚点平滑插值
        const int lineStart = line.startMs;
        const int lineEnd = (std::max)(line.startMs + 200, line.endMs);
        std::vector<int> startMs(U, -1), endMs(U, -1);
        int validUnits = 0;
        for (int ui = 0; ui < U; ++ui) {
            if (unitStartF[ui] >= 0) {
                startMs[ui] = windowStartMs + unitStartF[ui] * frameStrideMs;
                endMs[ui] = windowStartMs + unitEndF[ui] * frameStrideMs;
                ++validUnits;
            }
        }

        if (validUnits == 0) {
            results.push_back(BuildFallbackLine(line, units));
            continue;
        }

        // 插值填补 OOV 单元
        for (int ui = 0; ui < U; ++ui) {
            if (startMs[ui] >= 0) continue;
            int prev = ui - 1;
            while (prev >= 0 && startMs[prev] < 0) --prev;
            int next = ui + 1;
            while (next < U && startMs[next] < 0) ++next;
            int t0 = (prev >= 0) ? endMs[prev] : lineStart;
            int t1 = (next < U) ? startMs[next] : lineEnd;
            if (t1 < t0) t1 = t0;
            int span = next - prev - 1;
            int k = ui - prev - 1;
            startMs[ui] = t0 + (t1 - t0) * k / span;
            endMs[ui] = t0 + (t1 - t0) * (k + 1) / span;
        }

        // 后处理：钳位在 [lineStart, lineEnd]、保证严格单调递增、自然衔接下一字（消除生硬停顿）
        LyricLineResult res;
        res.index = line.index;
        res.usedModel = true;
        res.confidence = static_cast<float>(std::exp((std::max)(-10.0, static_cast<double>(bestScore) / subT)));

        for (int ui = 0; ui < U; ++ui) {
            int s = (std::max)(lineStart, (std::min)(lineEnd - 50, startMs[ui]));
            if (ui > 0 && s < res.words[ui - 1].startMs + 40) {
                s = (std::min)(lineEnd - 50, res.words[ui - 1].startMs + 40);
            }
            int nextS = (ui + 1 < U)
                ? (std::max)(s + 60, (std::min)(lineEnd, startMs[ui + 1]))
                : lineEnd;
            int rawE = (std::max)(s + 60, (std::min)(nextS, endMs[ui]));
            int e = rawE;
            if (ui + 1 < U) {
                // CTC 发射呈脉冲峰（常仅占 1 帧 60ms），非末尾词平滑延展至下一词起点；
                // 若句中存在明显换气停顿（> 900ms），则最多延展 750ms，保留自然停顿感
                int span = nextS - s;
                if (span <= 900) {
                    e = nextS;
                } else {
                    e = (std::min)(nextS, (std::max)(rawE, s + 750));
                }
            } else {
                // 句末词：若距行尾 <= 1400ms 则延展至行尾，否则（如间奏前长空白）封顶 850ms
                int rem = lineEnd - s;
                if (rem <= 1400) {
                    e = lineEnd;
                } else {
                    e = (std::min)(lineEnd, (std::max)(rawE, s + 850));
                }
            }
            e = (std::max)(s + 60, (std::min)(lineEnd, e));
            res.words.push_back({units[ui].displayText, s, e - s});
        }

        results.push_back(std::move(res));
    }

    return results;
}

}  // namespace aligner
