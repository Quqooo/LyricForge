#pragma once

#include "aligner.h"
#include "nla_model.h"
#include "nla_aligner/lyricalign/neri_lyricalign_pron.h"
#include "nla_aligner/lyricalign/neri_lyricalign_session.h"
#include "nla_aligner/lyricalign/neri_lyricalign_song.h"

#include <windows.h>

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <memory>
#include <string>
#include <thread>
#include <vector>

namespace aligner {

// NLA v3 整首逐字对齐引擎：
// 1. 加载 nla-t-v3.pte（主模型）+ nla-c-v3.pte（可选复核模型）+ nla-pron-v3.bin（4MB 读音表）
// 2. 用官方 neri::lyricalign::SongSession 逐窗口计算 80-band Mel 与双模型 IPA + voicing 分数
// 3. 用官方 PronunciationTable + timeSongTwice / timeSong 一次性求解整首逐字时间轴
class NlaEngine {
public:
    bool IsLoaded() const { return primary_.IsLoaded() && pron_ && pron_->valid(); }

    void Unload() {
        primary_.Unload();
        secondary_.Unload();
        pron_.reset();
        pronBytes_.clear();
        winCache_.Clear();
    }

    static bool IsFilesPresent(const std::wstring& dir) {
        if (dir.empty()) return false;
        std::wstring m1 = dir + L"\\nla-t-v3.pte";
        std::wstring pr = dir + L"\\nla-pron-v3.bin";
        return (GetFileAttributesW(m1.c_str()) != INVALID_FILE_ATTRIBUTES) &&
               (GetFileAttributesW(pr.c_str()) != INVALID_FILE_ATTRIBUTES);
    }

    bool Load(const std::wstring& modelDir, std::string& errOut) {
        Unload();
        if (!primary_.Load(modelDir + L"\\nla-t-v3.pte", errOut)) {
            return false;
        }
        // 第二模型 nla-c-v3.pte 可选（存在则启用双模型核对）
        std::wstring secPath = modelDir + L"\\nla-c-v3.pte";
        if (GetFileAttributesW(secPath.c_str()) != INVALID_FILE_ATTRIBUTES) {
            std::string secErr;
            secondary_.Load(secPath, secErr);
        }
        if (!ReadBinaryFile(modelDir + L"\\nla-pron-v3.bin", pronBytes_)) {
            Unload();
            errOut = "无法读取读音表 nla-pron-v3.bin";
            return false;
        }
        pron_ = std::make_unique<neri::lyricalign::PronunciationTable>(pronBytes_.data(), pronBytes_.size());
        if (!pron_->valid()) {
            Unload();
            errOut = "读音表 nla-pron-v3.bin 校验失败";
            return false;
        }
        return true;
    }

    // 整首/前缀增量对齐：
    // - pcm16k 为 16kHz mono float32（未经高通滤波也可，内部会做标准 80-band Mel + RMS 归一化）
    // - 同首歌在流式缓冲增长重算时，复用已定型 20 秒窗口的帧分数，仅推理新增/尾部窗口
    // - 若音频时长短于歌词末句（流式未下完），仅截断对齐落入当前音频时长内的前缀歌词，避免未下载尾段拉垮全局投票
    bool AlignWholeSong(
        const std::string& songId,
        const std::vector<float>& pcm16k,
        const std::vector<LyricLineInput>& lines,
        bool hasLineTimes,
        std::vector<LyricLineResult>& outResults,
        std::string& errOut,
        int numThreads = 2,
        bool* outPartialAudio = nullptr) {

        outResults.clear();
        if (outPartialAudio) *outPartialAudio = false;
        if (!IsLoaded()) { errOut = "NLA 模型未加载"; return false; }
        if (pcm16k.empty() || lines.empty()) { errOut = "音频或歌词为空"; return false; }

        const int audioDurMs = static_cast<int>(pcm16k.size() * 1000ULL / neri::lyricalign::kSampleRate);
        const double audioDurSec = static_cast<double>(pcm16k.size()) / static_cast<double>(neri::lyricalign::kSampleRate);

        // 先初始化全部输出行占位（未命中的尾段行保持 usedModel=false，由前端在缓存增长后补齐）
        outResults.resize(lines.size());
        for (size_t i = 0; i < lines.size(); ++i) {
            outResults[i].index = lines[i].index;
            outResults[i].usedModel = false;
            outResults[i].confidence = 0.0f;
        }

        int maxLineStartMs = 0;
        for (const auto& l : lines) {
            if (l.startMs > maxLineStartMs) maxLineStartMs = l.startMs;
        }
        const bool isPartialAudio = hasLineTimes && (audioDurMs + 500 < maxLineStartMs);
        if (outPartialAudio) *outPartialAudio = isPartialAudio;

        // 1. 构建每行 UTF-16 文本与显示单元切分
        struct LineUnits {
            std::u16string text16;
            std::vector<int> unitEnds;       // UTF-16 单元结束索引
            std::vector<std::string> texts;  // UTF-8 显示文本
            std::vector<uint8_t> asides;     // 括号垫词标记
            neri::lyricalign::Language lang = neri::lyricalign::Language::kMandarin;
        };

        std::vector<LineUnits> parsed(lines.size());
        int zhLines = 0, jaLines = 0;
        for (size_t i = 0; i < lines.size(); ++i) {
            parsed[i].text16 = Utf8ToUtf16(lines[i].text);
            SplitUnitsUtf16(parsed[i].text16, parsed[i].unitEnds, parsed[i].texts, parsed[i].asides);
            parsed[i].lang = DetectLineLanguage(parsed[i].text16);
            if (parsed[i].lang == neri::lyricalign::Language::kJapanese) ++jaLines;
            else if (parsed[i].lang == neri::lyricalign::Language::kMandarin) ++zhLines;
        }
        // 若全曲以日文为主，含纯汉字的行也按日文读音处理
        if (jaLines > 0 && jaLines >= zhLines) {
            for (auto& p : parsed) {
                if (p.lang == neri::lyricalign::Language::kMandarin) {
                    p.lang = neri::lyricalign::Language::kJapanese;
                }
            }
        }

        // 若处于前奏阶段，当前已缓冲音频尚未覆盖到任何一句歌词，直接返回全未对齐等待下一次缓冲
        if (isPartialAudio) {
            bool anyInRange = false;
            for (const auto& l : lines) {
                if (l.startMs < audioDurMs - 300) { anyInRange = true; break; }
            }
            if (!anyInRange) return true;
        }

        // 2. 用 SongSession 计算梅尔谱，并结合窗口级缓存仅推理新增/未定型窗口
        const int listeners = secondary_.IsLoaded() ? 2 : 1;
        neri::lyricalign::SongSession session(16000);
        if (!session.valid()) { errOut = "初始化 MelRecorder 失败"; return false; }
        session.push(pcm16k.data(), static_cast<int>(pcm16k.size()));
        const int numWindows = session.finishAudio(listeners);
        if (numWindows <= 0) { errOut = "音频过短"; return false; }

        const int totalFrames = static_cast<int>(
            static_cast<int64_t>(pcm16k.size()) * neri::lyricalign::kScoreFramesPerSecond / neri::lyricalign::kSampleRate);
        if (totalFrames <= 0) { errOut = "音频过短"; return false; }

        double sumSq = 0.0;
        for (float x : pcm16k) sumSq += static_cast<double>(x) * x;
        const double curRms = std::sqrt(sumSq / static_cast<double>(pcm16k.size()));

        if (songId.empty() || winCache_.songId != songId || winCache_.listeners != listeners) {
            winCache_.Clear();
            winCache_.songId = songId;
            winCache_.listeners = listeners;
            winCache_.refRms = curRms;
        } else if (winCache_.refRms > 1e-5 &&
                   std::fabs(std::log((curRms + 1e-6) / (winCache_.refRms + 1e-6))) > 0.6) {
            // 若全曲响度较早期静音前奏漂移超过 ~5dB，刷新缓存以采用更准确的全局归一化
            winCache_.windows.clear();
            winCache_.refRms = curRms;
        }

        if (static_cast<int>(winCache_.windows.size()) < numWindows) {
            winCache_.windows.resize(static_cast<size_t>(numWindows));
        }

        std::vector<int> dirtyWindows;
        dirtyWindows.reserve(static_cast<size_t>(numWindows));
        for (int w = 0; w < numWindows; ++w) {
            const int count = (std::clamp)(totalFrames - w * neri::lyricalign::kCoreScoreFrames, 0,
                                           neri::lyricalign::kCoreScoreFrames);
            const auto& cw = winCache_.windows[static_cast<size_t>(w)];
            if (!(cw.finalized && cw.frames == count && !cw.scores[0].empty())) {
                dirtyWindows.push_back(w);
            }
        }

        if (!dirtyWindows.empty()) {
            const size_t melSize = static_cast<size_t>(NlaModel::kMels) * NlaModel::kInFrames;
            const size_t scoreSize = static_cast<size_t>(NlaModel::kOutFrames) * NlaModel::kOutCols;
            std::vector<float> dirtyMels(dirtyWindows.size() * melSize);
            for (size_t di = 0; di < dirtyWindows.size(); ++di) {
                if (!session.readWindow(dirtyWindows[di], dirtyMels.data() + di * melSize)) {
                    errOut = "读取梅尔窗口失败";
                    return false;
                }
            }

            const int dirtyCount = static_cast<int>(dirtyWindows.size());
            const int workers = (std::max)(1, (std::min)(numThreads, (std::min)(4, dirtyCount)));
            std::vector<float> dirtyScores(dirtyWindows.size() * scoreSize);
            for (int listener = 0; listener < listeners; ++listener) {
                const NlaModel& m = (listener == 0) ? primary_ : secondary_;
                if (workers <= 1) {
                    for (int di = 0; di < dirtyCount; ++di) {
                        m.RunWindow(dirtyMels.data() + static_cast<size_t>(di) * melSize,
                                    dirtyScores.data() + static_cast<size_t>(di) * scoreSize);
                    }
                } else {
                    std::atomic<int> nextIdx{0};
                    std::vector<std::thread> pool;
                    pool.reserve(workers);
                    for (int t = 0; t < workers; ++t) {
                        pool.emplace_back([&]() {
                            while (true) {
                                int di = nextIdx.fetch_add(1);
                                if (di >= dirtyCount) break;
                                m.RunWindow(dirtyMels.data() + static_cast<size_t>(di) * melSize,
                                            dirtyScores.data() + static_cast<size_t>(di) * scoreSize);
                            }
                        });
                    }
                    for (auto& th : pool) th.join();
                }

                for (int di = 0; di < dirtyCount; ++di) {
                    const int w = dirtyWindows[static_cast<size_t>(di)];
                    const int count = (std::clamp)(totalFrames - w * neri::lyricalign::kCoreScoreFrames, 0,
                                                   neri::lyricalign::kCoreScoreFrames);
                    auto& cw = winCache_.windows[static_cast<size_t>(w)];
                    cw.scores[listener].resize(static_cast<size_t>(count) * NlaModel::kSymbols);
                    cw.voicing[listener].resize(static_cast<size_t>(count));
                    const float* rawWin = dirtyScores.data() + static_cast<size_t>(di) * scoreSize;
                    const float* core = rawWin + static_cast<size_t>(neri::lyricalign::kContextScoreFrames) * NlaModel::kOutCols;
                    neri::lyricalign::packScores(core, count, NlaModel::kSymbols, NlaModel::kOutCols,
                                                 cw.scores[listener].data());
                    for (int f = 0; f < count; ++f) {
                        cw.voicing[listener][static_cast<size_t>(f)] =
                            core[static_cast<size_t>(f) * NlaModel::kOutCols + NlaModel::kSymbols];
                    }
                    if (listener == listeners - 1) {
                        cw.frames = count;
                        // 仅当音频已超过本窗核心段 + 2.5s 右侧上下文时，才标记为定型可永久复用
                        cw.finalized = (audioDurSec >= static_cast<double>(w + 1) * 16.0 + 2.5);
                    }
                }
            }
        }

        // 拼接全部窗口的帧分数与发声概率
        std::vector<uint16_t> fullScores[2];
        std::vector<float> fullVoicing[2];
        neri::lyricalign::FrameScores frameScores[2];
        for (int listener = 0; listener < listeners; ++listener) {
            fullScores[listener].reserve(static_cast<size_t>(totalFrames) * NlaModel::kSymbols);
            fullVoicing[listener].reserve(static_cast<size_t>(totalFrames));
            for (int w = 0; w < numWindows; ++w) {
                const auto& cw = winCache_.windows[static_cast<size_t>(w)];
                fullScores[listener].insert(fullScores[listener].end(),
                                            cw.scores[listener].begin(), cw.scores[listener].end());
                fullVoicing[listener].insert(fullVoicing[listener].end(),
                                             cw.voicing[listener].begin(), cw.voicing[listener].end());
            }
            const int assembledFrames = static_cast<int>(fullVoicing[listener].size());
            frameScores[listener] = {
                fullScores[listener].data(),
                assembledFrames,
                NlaModel::kSymbols,
                fullVoicing[listener].data()
            };
        }

        // 3. 构造 Lyrics 结构并执行整首/前缀对齐（普通话与粤语自动择优）
        //    注意：Lyrics::valid() 要求每个 unit 至少 1 个 symbol、每行至少 1 个非 aside 的 unit
        struct MappedLyrics {
            neri::lyricalign::Lyrics lyr;
            std::vector<int> activeLineIdx;                 // lyr 行索引 -> 原始 lines 索引
            std::vector<std::vector<int>> lineUnitToOrig;   // lyr 每行内各 unit -> parsed[orig].texts 索引
            std::vector<int> activeLineStarts;
        };

        auto buildLyrics = [&](bool useCantonese) -> MappedLyrics {
            MappedLyrics ml;
            for (size_t i = 0; i < lines.size(); ++i) {
                // 流式未下完时仅截取落入当前已缓冲音频时长内的前缀歌词
                if (isPartialAudio && lines[i].startMs >= audioDurMs - 300) continue;

                auto lang = parsed[i].lang;
                if (useCantonese && lang == neri::lyricalign::Language::kMandarin) {
                    lang = neri::lyricalign::Language::kCantonese;
                }
                auto unitSyms = pron_->read(parsed[i].text16, parsed[i].unitEnds, lang);
                std::vector<int> keptOrig;
                std::vector<uint8_t> keptAsides;
                std::vector<std::vector<int>> keptSyms;
                int regularCount = 0;
                for (size_t u = 0; u < unitSyms.size(); ++u) {
                    if (unitSyms[u].empty()) continue;
                    // 校验所有 symbol id 在 [1, 126] 范围内
                    std::vector<int> clean;
                    for (int sym : unitSyms[u]) {
                        if (sym > 0 && sym < NlaModel::kSymbols) clean.push_back(sym);
                    }
                    if (clean.empty()) continue;
                    uint8_t isAside = (u < parsed[i].asides.size()) ? parsed[i].asides[u] : 0;
                    if (!isAside) ++regularCount;
                    keptOrig.push_back(static_cast<int>(u));
                    keptAsides.push_back(isAside);
                    keptSyms.push_back(std::move(clean));
                }
                if (keptOrig.empty()) continue;
                // 若整行均位于括号内（如整行和声 "(Remember.)" 或跨行括号首句 "(I will see your eyes,"），
                // 将该行全部单元降级为常规单元参与对齐，避免整行被 NLA 跳过
                if (regularCount == 0) {
                    std::fill(keptAsides.begin(), keptAsides.end(), static_cast<uint8_t>(0));
                }

                for (size_t k = 0; k < keptSyms.size(); ++k) {
                    for (int sym : keptSyms[k]) ml.lyr.symbols.push_back(sym);
                    ml.lyr.unitEnds.push_back(static_cast<int>(ml.lyr.symbols.size()));
                    ml.lyr.asides.push_back(keptAsides[k]);
                }
                ml.lyr.lineEnds.push_back(static_cast<int>(ml.lyr.unitEnds.size()));
                ml.activeLineIdx.push_back(static_cast<int>(i));
                ml.lineUnitToOrig.push_back(std::move(keptOrig));
                if (hasLineTimes) ml.activeLineStarts.push_back(lines[i].startMs);
            }
            return ml;
        };

        auto runAlign = [&](const MappedLyrics& ml) -> neri::lyricalign::SongTiming {
            if (ml.lyr.lines() == 0) return {};
            if (listeners == 2) {
                return neri::lyricalign::timeSongTwice(frameScores[0], frameScores[1], ml.lyr, ml.activeLineStarts);
            }
            return neri::lyricalign::timeSong(frameScores[0], ml.lyr, ml.activeLineStarts);
        };

        MappedLyrics bestMl = buildLyrics(false);
        if (bestMl.lyr.lines() == 0) {
            if (isPartialAudio) return true;
            errOut = "当前歌词不含 NLA 支持的音标（中/粤/英/日）";
            return false;
        }
        neri::lyricalign::SongTiming timing = runAlign(bestMl);

        // 若为中文歌曲，尝试粤语读音对比平均对数可信度，择优使用
        if (zhLines > 0 && jaLines == 0) {
            MappedLyrics yueMl = buildLyrics(true);
            if (yueMl.lyr.symbols.size() * 10 >= bestMl.lyr.symbols.size() * 9 && !yueMl.lyr.symbols.empty()) {
                neri::lyricalign::SongTiming yueTiming = runAlign(yueMl);
                auto avgLogConf = [](const neri::lyricalign::SongTiming& t) {
                    if (t.confidence.empty()) return -100.0;
                    double s = 0.0;
                    for (float c : t.confidence) s += std::log((std::max)(static_cast<double>(c), 0.001));
                    return s / static_cast<double>(t.confidence.size());
                };
                if (avgLogConf(yueTiming) > avgLogConf(timing) + 0.05) {
                    bestMl = std::move(yueMl);
                    timing = std::move(yueTiming);
                }
            }
        }

        // 4. 将整首/前缀单元结果映射回原始每一行 LyricLineResult

        int unitOffset = 0;
        for (size_t ai = 0; ai < bestMl.activeLineIdx.size(); ++ai) {
            const int origLineIdx = bestMl.activeLineIdx[ai];
            const auto& uMap = bestMl.lineUnitToOrig[ai];
            const int keptCount = static_cast<int>(uMap.size());
            const int totalUnits = static_cast<int>(parsed[origLineIdx].texts.size());
            const bool isTrusted = (ai < timing.trusted.size() && timing.trusted[ai] != 0);
            const float conf = (ai < timing.confidence.size()) ? timing.confidence[ai] : 0.0f;

            auto& res = outResults[origLineIdx];
            res.confidence = conf;
            res.usedModel = isTrusted;

            if (isTrusted && keptCount > 0 && unitOffset + keptCount <= static_cast<int>(timing.startMs.size())) {
                std::vector<int> sMs(totalUnits, -1), eMs(totalUnits, -1);
                bool anyValid = false;
                for (int k = 0; k < keptCount; ++k) {
                    int origU = uMap[k];
                    int s = timing.startMs[unitOffset + k];
                    int e = timing.endMs[unitOffset + k];
                    if (s >= 0) {
                        sMs[origU] = s;
                        eMs[origU] = (e > s) ? e : (s + 60);
                        anyValid = true;
                    }
                }
                if (anyValid) {
                    // 对被跳过读音的纯符号单元，按相邻有效单元填补时间
                    int prevEnd = lines[origLineIdx].startMs;
                    for (int u = 0; u < totalUnits; ++u) {
                        if (sMs[u] >= 0) {
                            if (sMs[u] < prevEnd && u > 0) sMs[u] = prevEnd;
                            if (eMs[u] <= sMs[u]) eMs[u] = sMs[u] + 40;
                            res.words.push_back({parsed[origLineIdx].texts[u], sMs[u], eMs[u] - sMs[u]});
                            prevEnd = sMs[u];
                        } else {
                            // 找下一个有效单元起点
                            int nextS = prevEnd;
                            for (int v = u + 1; v < totalUnits; ++v) {
                                if (sMs[v] >= 0) { nextS = sMs[v]; break; }
                            }
                            res.words.push_back({parsed[origLineIdx].texts[u], nextS, 0});
                        }
                    }
                }
            }
            unitOffset += keptCount;
        }
        return true;
    }

private:
    static std::u16string Utf8ToUtf16(const std::string& utf8) {
        if (utf8.empty()) return {};
        int n = MultiByteToWideChar(CP_UTF8, 0, utf8.c_str(), static_cast<int>(utf8.size()), nullptr, 0);
        if (n <= 0) return {};
        std::u16string out(static_cast<size_t>(n), 0);
        MultiByteToWideChar(CP_UTF8, 0, utf8.c_str(), static_cast<int>(utf8.size()),
                            reinterpret_cast<wchar_t*>(out.data()), n);
        return out;
    }

    static std::string Utf16ToUtf8(std::u16string_view s) {
        if (s.empty()) return {};
        int n = WideCharToMultiByte(CP_UTF8, 0, reinterpret_cast<const wchar_t*>(s.data()),
                                    static_cast<int>(s.size()), nullptr, 0, nullptr, nullptr);
        if (n <= 0) return {};
        std::string out(static_cast<size_t>(n), '\0');
        WideCharToMultiByte(CP_UTF8, 0, reinterpret_cast<const wchar_t*>(s.data()),
                            static_cast<int>(s.size()), out.data(), n, nullptr, nullptr);
        return out;
    }

    static bool IsKana(char16_t ch) {
        return (ch >= 0x3040 && ch <= 0x309F) || (ch >= 0x30A0 && ch <= 0x30FF);
    }
    static bool IsSmallKanaOrProlong(char16_t ch) {
        if (ch == 0x30FC) return true;  // ー
        switch (ch) {
            case 0x3041: case 0x3043: case 0x3045: case 0x3047: case 0x3049:
            case 0x3063: case 0x3083: case 0x3085: case 0x3087: case 0x308E:
            case 0x30A1: case 0x30A3: case 0x30A5: case 0x30A7: case 0x30A9:
            case 0x30C3: case 0x30E3: case 0x30E5: case 0x30E7: case 0x30EE:
                return true;
            default:
                return false;
        }
    }
    static bool IsHan(char16_t ch) {
        return (ch >= 0x4E00 && ch <= 0x9FFF) || (ch >= 0x3400 && ch <= 0x4DBF);
    }
    static bool IsAsciiWordChar(char16_t ch) {
        return (ch >= u'A' && ch <= u'Z') || (ch >= u'a' && ch <= u'z') ||
               (ch >= u'0' && ch <= u'9') || ch == u'\'' || ch == 0x2019 || ch == u'-';
    }
    static bool IsSpace(char16_t ch) { return ch == u' ' || ch == u'\t' || ch == 0x3000; }

    static neri::lyricalign::Language DetectLineLanguage(std::u16string_view s) {
        int kana = 0, han = 0, latin = 0;
        for (char16_t ch : s) {
            if (IsKana(ch)) ++kana;
            else if (IsHan(ch)) ++han;
            else if ((ch >= u'A' && ch <= u'Z') || (ch >= u'a' && ch <= u'z')) ++latin;
        }
        if (kana > 0) return neri::lyricalign::Language::kJapanese;
        if (han > 0) return neri::lyricalign::Language::kMandarin;
        return neri::lyricalign::Language::kEnglish;
    }

    // 切分显示单元（与 NLA PronunciationTable 约定一致：空格归属前一个单元，括号内记为可跳过垫词）
    static void SplitUnitsUtf16(
        std::u16string_view text,
        std::vector<int>& unitEnds,
        std::vector<std::string>& texts,
        std::vector<uint8_t>& asides) {

        unitEnds.clear();
        texts.clear();
        asides.clear();

        size_t i = 0;
        const size_t n = text.size();
        int bracketDepth = 0;

        while (i < n) {
            const size_t start = i;
            char16_t ch = text[i];

            if (ch == u'(' || ch == 0xFF08) {
                ++bracketDepth;
                ++i;
            } else if (ch == u')' || ch == 0xFF09) {
                if (bracketDepth > 0) --bracketDepth;
                ++i;
                if (!unitEnds.empty()) {
                    unitEnds.back() = static_cast<int>(i);
                    texts.back() += Utf16ToUtf8(text.substr(start, i - start));
                    continue;
                }
            } else if (IsSpace(ch)) {
                while (i < n && IsSpace(text[i])) ++i;
                if (!unitEnds.empty()) {
                    unitEnds.back() = static_cast<int>(i);
                    texts.back() += Utf16ToUtf8(text.substr(start, i - start));
                }
                continue;
            } else if (IsAsciiWordChar(ch)) {
                ++i;
                while (i < n && IsAsciiWordChar(text[i])) ++i;
            } else if (IsKana(ch)) {
                ++i;
                while (i < n && IsSmallKanaOrProlong(text[i])) ++i;
            } else if (IsHan(ch)) {
                ++i;
                // 若汉字紧跟全假名括号注音（如 宙(そら)），保持在同一单元由 NLA 读音表按注音解析
                if (i < n && (text[i] == u'(' || text[i] == 0xFF08)) {
                    size_t j = i + 1;
                    bool allKana = (j < n);
                    while (j < n && text[j] != u')' && text[j] != 0xFF09) {
                        if (!IsKana(text[j]) && !IsSmallKanaOrProlong(text[j])) { allKana = false; break; }
                        ++j;
                    }
                    if (allKana && j < n && j > i + 1) i = j + 1;
                }
            } else {
                // 标点或符号
                ++i;
                if (!unitEnds.empty()) {
                    unitEnds.back() = static_cast<int>(i);
                    texts.back() += Utf16ToUtf8(text.substr(start, i - start));
                    continue;
                }
            }

            // 吸收紧随其后的空格
            while (i < n && IsSpace(text[i])) ++i;

            unitEnds.push_back(static_cast<int>(i));
            texts.push_back(Utf16ToUtf8(text.substr(start, i - start)));
            asides.push_back(bracketDepth > 0 ? 1 : 0);
        }
    }

    static bool ReadBinaryFile(const std::wstring& path, std::vector<uint8_t>& out) {
        HANDLE h = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE,
                               nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
        if (h == INVALID_HANDLE_VALUE) return false;
        LARGE_INTEGER sz;
        if (!GetFileSizeEx(h, &sz) || sz.QuadPart <= 0 || sz.QuadPart > 64 * 1024 * 1024) {
            CloseHandle(h);
            return false;
        }
        out.resize(static_cast<size_t>(sz.QuadPart));
        DWORD got = 0;
        BOOL ok = ReadFile(h, out.data(), static_cast<DWORD>(out.size()), &got, nullptr);
        CloseHandle(h);
        return ok && got == out.size();
    }

    struct CachedWindow {
        std::vector<uint16_t> scores[2];
        std::vector<float> voicing[2];
        int frames = 0;
        bool finalized = false;
    };

    struct WindowScoreCache {
        std::string songId;
        int listeners = 0;
        double refRms = 0.0;
        std::vector<CachedWindow> windows;

        void Clear() {
            songId.clear();
            listeners = 0;
            refRms = 0.0;
            windows.clear();
        }
    };

    NlaModel primary_;
    NlaModel secondary_;
    std::vector<uint8_t> pronBytes_;
    std::unique_ptr<neri::lyricalign::PronunciationTable> pron_;
    WindowScoreCache winCache_;
};

}  // namespace aligner
