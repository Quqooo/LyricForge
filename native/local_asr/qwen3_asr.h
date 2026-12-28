#pragma once
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <immintrin.h>
#ifndef _MSC_VER
#ifndef _stdcall
#define _stdcall __stdcall
#endif
#endif
#include "../third_party/include/onnxruntime_c_api.h"
#include "../mini_json.h"
#include "local_asr_interface.h"
#include "nvs_engine.h"

#include <algorithm>
#include <array>
#include <atomic>
#include <cctype>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <functional>
#include <limits>
#include <mutex>
#include <sstream>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <vector>

namespace lyricforge::local_asr {

// ── Whisper 128-Mel 特征提取器（16kHz, n_fft=400, hop=160, reflect pad=200, Slaney Mel）──
class WhisperMelExtractor {
public:
    static constexpr int kSampleRate = 16000;
    static constexpr int kNfft = 400;
    static constexpr int kHop = 160;
    static constexpr int kPad = kNfft / 2;   // 200
    static constexpr int kBins = kNfft / 2 + 1;  // 201
    static constexpr int kNumMels = 128;

    WhisperMelExtractor() {
        constexpr double kPi = 3.14159265358979323846;
        // 周期 Hann 窗: 0.5 - 0.5 * cos(2*pi*n / N)
        hann_.resize(kNfft);
        for (int n = 0; n < kNfft; ++n) {
            hann_[static_cast<size_t>(n)] = static_cast<float>(0.5 - 0.5 * std::cos(2.0 * kPi * n / kNfft));
        }

        // 预计算 201 x 400 实数 DFT 基（含窗函数权重以减少内循环乘法）
        cosTable_.resize(static_cast<size_t>(kBins) * kNfft);
        sinTable_.resize(static_cast<size_t>(kBins) * kNfft);
        for (int k = 0; k < kBins; ++k) {
            for (int n = 0; n < kNfft; ++n) {
                const double ang = 2.0 * kPi * k * n / kNfft;
                cosTable_[static_cast<size_t>(k) * kNfft + n] = static_cast<float>(std::cos(ang)) * hann_[static_cast<size_t>(n)];
                sinTable_[static_cast<size_t>(k) * kNfft + n] = static_cast<float>(-std::sin(ang)) * hann_[static_cast<size_t>(n)];
            }
        }

        InitSlaneyMelFilterbank();
    }

    // 输出 feats: [featFrames, 128] (已完成 Whisper log10/clamp/scale 归一化)
    int Compute(const float* pcm, size_t numSamples, std::vector<float>& outFeats) const {
        outFeats.clear();
        if (!pcm || numSamples < 2) return 0;

        // center=True reflect padding 200 on both ends, then drop final frame (mel[:, :-1])
        const size_t padLen = numSamples + 2 * kPad;
        std::vector<float> padded(padLen, 0.0f);
        std::memcpy(padded.data() + kPad, pcm, numSamples * sizeof(float));
        for (int i = 0; i < kPad; ++i) {
            size_t leftSrc = (std::min)(static_cast<size_t>(kPad - i), numSamples - 1);
            padded[static_cast<size_t>(i)] = pcm[leftSrc];
            size_t rightDist = static_cast<size_t>(i + 1);
            size_t rightSrc = (numSamples > rightDist + 1) ? (numSamples - 1 - rightDist) : 0;
            padded[kPad + numSamples + static_cast<size_t>(i)] = pcm[rightSrc];
        }

        const int rawFrames = static_cast<int>((padLen - kNfft) / kHop) + 1;
        const int featFrames = (rawFrames > 1) ? (rawFrames - 1) : 0;  // 丢弃尾帧 mel[:, :-1]
        if (featFrames < 2) return 0;

        outFeats.resize(static_cast<size_t>(featFrames) * kNumMels);
        std::vector<float> power(kBins);

        float globalMax = -1e30f;
        for (int t = 0; t < featFrames; ++t) {
            const float* frame = padded.data() + static_cast<size_t>(t) * kHop;
            for (int k = 0; k < kBins; ++k) {
                const float* cRow = cosTable_.data() + static_cast<size_t>(k) * kNfft;
                const float* sRow = sinTable_.data() + static_cast<size_t>(k) * kNfft;
                float re = nvs_math::DotF32(frame, cRow, kNfft);
                float im = nvs_math::DotF32(frame, sRow, kNfft);
                power[static_cast<size_t>(k)] = re * re + im * im;
            }
            float* dst = outFeats.data() + static_cast<size_t>(t) * kNumMels;
            for (int m = 0; m < kNumMels; ++m) {
                const auto& mf = melFilters_[static_cast<size_t>(m)];
                float e = 0.0f;
                for (int k = mf.startBin; k < mf.endBin; ++k) {
                    e += power[static_cast<size_t>(k)] * mf.weights[static_cast<size_t>(k - mf.startBin)];
                }
                if (e < 1e-10f) e = 1e-10f;
                float lv = std::log10(e);
                dst[m] = lv;
                if (lv > globalMax) globalMax = lv;
            }
        }

        const float minClamp = globalMax - 8.0f;
        for (float& v : outFeats) {
            if (v < minClamp) v = minClamp;
            v = (v + 4.0f) / 4.0f;
        }
        return featFrames;
    }

private:
    struct MelFilter {
        int startBin = 0;
        int endBin = 0;
        std::vector<float> weights;
    };

    std::vector<float> hann_;
    std::vector<float> cosTable_;
    std::vector<float> sinTable_;
    std::vector<MelFilter> melFilters_;

    static double HzToMelSlaney(double hz) {
        constexpr double fMin = 0.0;
        constexpr double fSp = 200.0 / 3.0;
        constexpr double minLogHz = 1000.0;
        constexpr double minLogMel = (minLogHz - fMin) / fSp;
        const double logStep = std::log(6.4) / 27.0;
        if (hz >= minLogHz) return minLogMel + std::log(hz / minLogHz) / logStep;
        return (hz - fMin) / fSp;
    }

    static double MelToHzSlaney(double mel) {
        constexpr double fMin = 0.0;
        constexpr double fSp = 200.0 / 3.0;
        constexpr double minLogHz = 1000.0;
        constexpr double minLogMel = (minLogHz - fMin) / fSp;
        const double logStep = std::log(6.4) / 27.0;
        if (mel >= minLogMel) return minLogHz * std::exp(logStep * (mel - minLogMel));
        return fMin + fSp * mel;
    }

    void InitSlaneyMelFilterbank() {
        melFilters_.resize(kNumMels);
        const double melMin = HzToMelSlaney(0.0);
        const double melMax = HzToMelSlaney(8000.0);
        std::vector<double> fPts(kNumMels + 2);
        for (int i = 0; i < kNumMels + 2; ++i) {
            double m = melMin + (melMax - melMin) * static_cast<double>(i) / static_cast<double>(kNumMels + 1);
            fPts[static_cast<size_t>(i)] = MelToHzSlaney(m);
        }

        const double binHz = static_cast<double>(kSampleRate) / static_cast<double>(kNfft);
        for (int m = 0; m < kNumMels; ++m) {
            const double fLeft = fPts[static_cast<size_t>(m)];
            const double fCenter = fPts[static_cast<size_t>(m + 1)];
            const double fRight = fPts[static_cast<size_t>(m + 2)];
            const double enorm = 2.0 / (fRight - fLeft);

            int firstBin = -1, lastBin = -1;
            std::vector<float> tmp(kBins, 0.0f);
            for (int k = 0; k < kBins; ++k) {
                const double f = static_cast<double>(k) * binHz;
                const double lower = (f - fLeft) / (fCenter - fLeft);
                const double upper = (fRight - f) / (fRight - fCenter);
                const double w = (std::max)(0.0, (std::min)(lower, upper)) * enorm;
                if (w > 0.0) {
                    tmp[static_cast<size_t>(k)] = static_cast<float>(w);
                    if (firstBin < 0) firstBin = k;
                    lastBin = k + 1;
                }
            }
            if (firstBin >= 0 && lastBin > firstBin) {
                melFilters_[static_cast<size_t>(m)].startBin = firstBin;
                melFilters_[static_cast<size_t>(m)].endBin = lastBin;
                melFilters_[static_cast<size_t>(m)].weights.assign(tmp.begin() + firstBin, tmp.begin() + lastBin);
            }
        }
    }
};

// ── GPT-2 Byte-Level BPE 分词器（与 sherpa-onnx QwenAsrTokenizer 一致）──
class Qwen3BpeTokenizer {
public:
    bool Load(const std::wstring& tokDir, std::string& errOut) {
        token2id_.clear();
        id2token_.clear();
        specialTokenSet_.clear();
        specialTokens_.clear();
        mergesRank_.clear();
        bpeCache_.clear();
        InitByteTables();

        std::string vocabContent, mergesContent, configContent;
        if (!ReadTextFile(tokDir + L"\\vocab.json", vocabContent)) {
            errOut = "无法读取 tokenizer\\vocab.json";
            return false;
        }
        if (!ReadTextFile(tokDir + L"\\merges.txt", mergesContent)) {
            errOut = "无法读取 tokenizer\\merges.txt";
            return false;
        }
        ReadTextFile(tokDir + L"\\tokenizer_config.json", configContent);

        if (!ParseVocabFast(vocabContent)) {
            errOut = "解析 tokenizer\\vocab.json 失败";
            return false;
        }
        ParseMerges(mergesContent);
        if (!configContent.empty()) {
            ParseAddedTokens(configContent);
        }
        BuildSpecialTokens();

        eosTokenId_ = GetTokenId("<|im_end|>");
        endOfTextId_ = GetTokenId("<|endoftext|>");
        asrTextTokenId_ = GetTokenId("<asr_text>");
        unkTokenId_ = GetTokenId("<unk>");
        if (unkTokenId_ < 0) unkTokenId_ = GetTokenId("<|unk|>");
        if (asrTextTokenId_ < 0) {
            errOut = "词表中缺少 <asr_text> 标记";
            return false;
        }
        return true;
    }

    int64_t GetTokenId(const std::string& tok) const {
        auto it = token2id_.find(tok);
        return (it == token2id_.end()) ? -1 : it->second;
    }
    int64_t EosTokenId() const { return eosTokenId_; }
    int64_t EndOfTextId() const { return endOfTextId_; }
    int64_t AsrTextTokenId() const { return asrTextTokenId_; }

    std::vector<int64_t> Encode(const std::string& text) {
        std::vector<int64_t> ans;
        size_t pos = 0;
        while (pos < text.size()) {
            bool matchedSpecial = false;
            for (const auto& sp : specialTokens_) {
                if (pos + sp.first.size() <= text.size() &&
                    text.compare(pos, sp.first.size(), sp.first) == 0) {
                    ans.push_back(sp.second);
                    pos += sp.first.size();
                    matchedSpecial = true;
                    break;
                }
            }
            if (matchedSpecial) continue;

            size_t nextSpecial = text.size();
            for (const auto& sp : specialTokens_) {
                size_t p = text.find(sp.first, pos);
                if (p != std::string::npos && p < nextSpecial) nextSpecial = p;
            }
            if (nextSpecial > pos) {
                std::string chunk = text.substr(pos, nextSpecial - pos);
                auto pieces = SplitByQwen3Pattern(chunk);
                for (const auto& piece : pieces) {
                    std::string encoded;
                    encoded.reserve(piece.size() * 2);
                    for (unsigned char c : piece) encoded.append(byteToUnicode_[c]);
                    AppendEncodedPieceIds(encoded, ans);
                }
            }
            pos = nextSpecial;
        }
        return ans;
    }

    std::string Decode(const std::vector<int64_t>& ids) const {
        std::string ans;
        std::string buf;
        for (int64_t id : ids) {
            if (id < 0 || static_cast<size_t>(id) >= id2token_.size()) continue;
            const std::string& tok = id2token_[static_cast<size_t>(id)];
            if (IsSpecialToken(tok)) {
                if (tok == "<|im_start|>" || tok == "<|im_end|>") continue;
                if (!buf.empty()) {
                    ans.append(DecodeBytes(buf));
                    buf.clear();
                }
                ans.append(tok);
            } else {
                buf.append(tok);
            }
        }
        if (!buf.empty()) ans.append(DecodeBytes(buf));
        return ans;
    }

private:
    std::array<std::string, 256> byteToUnicode_;
    std::unordered_map<std::string, uint8_t> unicodeToByte_;
    std::unordered_map<std::string, int32_t> token2id_;
    std::vector<std::string> id2token_;
    std::unordered_set<std::string> specialTokenSet_;
    std::vector<std::pair<std::string, int32_t>> specialTokens_;
    std::unordered_map<std::string, int32_t> mergesRank_;
    std::unordered_map<std::string, std::vector<std::string>> bpeCache_;

    int64_t eosTokenId_ = -1;
    int64_t endOfTextId_ = -1;
    int64_t asrTextTokenId_ = -1;
    int64_t unkTokenId_ = -1;

    static void AppendUtf8(uint32_t cp, std::string& out) {
        if (cp <= 0x7Fu) {
            out.push_back(static_cast<char>(cp));
        } else if (cp <= 0x7FFu) {
            out.push_back(static_cast<char>(0xC0u | (cp >> 6)));
            out.push_back(static_cast<char>(0x80u | (cp & 0x3Fu)));
        } else if (cp <= 0xFFFFu) {
            out.push_back(static_cast<char>(0xE0u | (cp >> 12)));
            out.push_back(static_cast<char>(0x80u | ((cp >> 6) & 0x3Fu)));
            out.push_back(static_cast<char>(0x80u | (cp & 0x3Fu)));
        } else {
            out.push_back(static_cast<char>(0xF0u | (cp >> 18)));
            out.push_back(static_cast<char>(0x80u | ((cp >> 12) & 0x3Fu)));
            out.push_back(static_cast<char>(0x80u | ((cp >> 6) & 0x3Fu)));
            out.push_back(static_cast<char>(0x80u | (cp & 0x3Fu)));
        }
    }

    void InitByteTables() {
        bool used[256] = {};
        std::vector<int> bytes;
        std::vector<uint32_t> cps;
        for (int b = 33; b <= 126; ++b) { bytes.push_back(b); used[b] = true; }
        for (int b = 161; b <= 172; ++b) { bytes.push_back(b); used[b] = true; }
        for (int b = 174; b <= 255; ++b) { bytes.push_back(b); used[b] = true; }
        for (int b : bytes) cps.push_back(static_cast<uint32_t>(b));
        uint32_t n = 0;
        for (int b = 0; b < 256; ++b) {
            if (!used[b]) { bytes.push_back(b); cps.push_back(256u + n++); }
        }
        unicodeToByte_.clear();
        for (size_t i = 0; i < bytes.size(); ++i) {
            std::string u;
            AppendUtf8(cps[i], u);
            byteToUnicode_[static_cast<size_t>(bytes[i])] = u;
            unicodeToByte_[u] = static_cast<uint8_t>(bytes[i]);
        }
    }

    static bool ReadTextFile(const std::wstring& path, std::string& out) {
        out.clear();
        HANDLE h = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE,
                               nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
        if (h == INVALID_HANDLE_VALUE) return false;
        LARGE_INTEGER sz = {};
        if (!GetFileSizeEx(h, &sz) || sz.QuadPart <= 0 || sz.QuadPart > 64 * 1024 * 1024) {
            CloseHandle(h);
            return false;
        }
        out.resize(static_cast<size_t>(sz.QuadPart));
        DWORD total = 0;
        while (total < out.size()) {
            DWORD got = 0;
            if (!ReadFile(h, &out[total], static_cast<DWORD>(out.size() - total), &got, nullptr) || got == 0) {
                CloseHandle(h);
                out.clear();
                return false;
            }
            total += got;
        }
        CloseHandle(h);
        return true;
    }

    static bool ParseHex4(const std::string& s, size_t pos, uint32_t& code) {
        if (pos + 4 > s.size()) return false;
        uint32_t v = 0;
        for (size_t i = 0; i < 4; ++i) {
            char c = s[pos + i];
            v <<= 4;
            if (c >= '0' && c <= '9') v |= static_cast<uint32_t>(c - '0');
            else if (c >= 'a' && c <= 'f') v |= static_cast<uint32_t>(c - 'a' + 10);
            else if (c >= 'A' && c <= 'F') v |= static_cast<uint32_t>(c - 'A' + 10);
            else return false;
        }
        code = v;
        return true;
    }

    static bool ParseJsonString(const std::string& s, size_t& pos, std::string& out) {
        if (pos >= s.size() || s[pos] != '"') return false;
        ++pos;
        out.clear();
        while (pos < s.size()) {
            unsigned char uc = static_cast<unsigned char>(s[pos++]);
            if (uc == '"') return true;
            if (uc != '\\') {
                out.push_back(static_cast<char>(uc));
                continue;
            }
            if (pos >= s.size()) return false;
            char e = s[pos++];
            switch (e) {
                case '"': out.push_back('"'); break;
                case '\\': out.push_back('\\'); break;
                case '/': out.push_back('/'); break;
                case 'b': out.push_back('\b'); break;
                case 'f': out.push_back('\f'); break;
                case 'n': out.push_back('\n'); break;
                case 'r': out.push_back('\r'); break;
                case 't': out.push_back('\t'); break;
                case 'u': {
                    uint32_t cp1 = 0;
                    if (!ParseHex4(s, pos, cp1)) return false;
                    pos += 4;
                    if (cp1 >= 0xD800 && cp1 <= 0xDBFF && pos + 6 <= s.size() &&
                        s[pos] == '\\' && s[pos + 1] == 'u') {
                        uint32_t cp2 = 0;
                        if (ParseHex4(s, pos + 2, cp2) && cp2 >= 0xDC00 && cp2 <= 0xDFFF) {
                            pos += 6;
                            AppendUtf8(0x10000u + (((cp1 - 0xD800u) << 10) | (cp2 - 0xDC00u)), out);
                            break;
                        }
                    }
                    if (cp1 >= 0xD800 && cp1 <= 0xDFFF) AppendUtf8(0xFFFDu, out);
                    else AppendUtf8(cp1, out);
                    break;
                }
                default: out.push_back(e); break;
            }
        }
        return false;
    }

    // 专用于 ~150k 键 vocab.json 的线性 O(N) 解析器，避免通用对象重复键 O(N^2) 扫描
    bool ParseVocabFast(const std::string& content) {
        size_t pos = 0;
        auto skipWs = [&]() {
            while (pos < content.size() && (content[pos] == ' ' || content[pos] == '\t' ||
                                            content[pos] == '\r' || content[pos] == '\n')) {
                ++pos;
            }
        };
        skipWs();
        if (pos >= content.size() || content[pos] != '{') return false;
        ++pos;
        skipWs();
        if (pos < content.size() && content[pos] == '}') return false;

        token2id_.reserve(160000);
        id2token_.reserve(160000);
        std::string key;
        while (pos < content.size()) {
            skipWs();
            if (pos >= content.size() || content[pos] != '"') break;
            if (!ParseJsonString(content, pos, key)) return false;
            skipWs();
            if (pos >= content.size() || content[pos] != ':') return false;
            ++pos;
            skipWs();
            int64_t id64 = 0;
            bool hasDigit = false;
            while (pos < content.size() && content[pos] >= '0' && content[pos] <= '9') {
                id64 = id64 * 10 + (content[pos] - '0');
                hasDigit = true;
                ++pos;
            }
            if (!hasDigit) return false;
            if (id64 >= 0 && id64 <= std::numeric_limits<int32_t>::max()) {
                int32_t id = static_cast<int32_t>(id64);
                token2id_[key] = id;
                if (static_cast<size_t>(id) >= id2token_.size()) {
                    id2token_.resize(static_cast<size_t>(id) + 1);
                }
                id2token_[static_cast<size_t>(id)] = key;
            }
            skipWs();
            if (pos < content.size() && content[pos] == ',') { ++pos; continue; }
            if (pos < content.size() && content[pos] == '}') { ++pos; break; }
            return false;
        }
        return !token2id_.empty();
    }

    void ParseMerges(const std::string& content) {
        std::istringstream iss(content);
        std::string line;
        int32_t rank = 0;
        while (std::getline(iss, line)) {
            if (!line.empty() && line.back() == '\r') line.pop_back();
            if (line.empty() || line[0] == '#') continue;
            std::istringstream ls(line);
            std::string left, right;
            if (!(ls >> left >> right)) continue;
            mergesRank_[left + "\t" + right] = rank++;
        }
    }

    void ParseAddedTokens(const std::string& content) {
        lyricforge::JsonValue root;
        if (!lyricforge::JsonParser::Parse(content, root) || !root.IsObject()) return;
        const auto* added = root.Find("added_tokens_decoder");
        if (!added || !added->IsObject()) return;
        for (const auto& kv : added->objVal) {
            if (!kv.second.IsObject()) continue;
            std::string tok = kv.second.GetString("content", "");
            if (tok.empty()) continue;
            int id = kv.second.GetInt("id", -1);
            if (id < 0) id = std::atoi(kv.first.c_str());
            if (id < 0) continue;
            token2id_[tok] = id;
            if (static_cast<size_t>(id) >= id2token_.size()) {
                id2token_.resize(static_cast<size_t>(id) + 1);
            }
            id2token_[static_cast<size_t>(id)] = tok;
            if (kv.second.GetBool("special", false)) {
                specialTokenSet_.insert(tok);
            }
        }
    }

    static bool HasPipeSpecialDelimiters(const std::string& tok) {
        return tok.size() >= 5 && tok.rfind("<|", 0) == 0 && tok.compare(tok.size() - 2, 2, "|>") == 0;
    }

    bool IsSpecialToken(const std::string& tok) const {
        return HasPipeSpecialDelimiters(tok) || specialTokenSet_.count(tok) > 0;
    }

    void BuildSpecialTokens() {
        specialTokens_.clear();
        for (const auto& kv : token2id_) {
            if (IsSpecialToken(kv.first)) specialTokens_.push_back(kv);
        }
        std::sort(specialTokens_.begin(), specialTokens_.end(),
                  [](const auto& a, const auto& b) { return a.first.size() > b.first.size(); });
    }

    static bool Utf8Next(const std::string& s, size_t& i, uint32_t& cp, size_t& nb) {
        if (i >= s.size()) return false;
        unsigned char b0 = static_cast<unsigned char>(s[i]);
        if (b0 < 0x80) { cp = b0; nb = 1; i += 1; return true; }
        if ((b0 & 0xE0) == 0xC0 && i + 1 < s.size()) {
            cp = ((b0 & 0x1F) << 6) | (static_cast<unsigned char>(s[i + 1]) & 0x3F);
            nb = 2; i += 2; return true;
        }
        if ((b0 & 0xF0) == 0xE0 && i + 2 < s.size()) {
            cp = ((b0 & 0x0F) << 12) | ((static_cast<unsigned char>(s[i + 1]) & 0x3F) << 6) |
                 (static_cast<unsigned char>(s[i + 2]) & 0x3F);
            nb = 3; i += 3; return true;
        }
        if ((b0 & 0xF8) == 0xF0 && i + 3 < s.size()) {
            cp = ((b0 & 0x07) << 18) | ((static_cast<unsigned char>(s[i + 1]) & 0x3F) << 12) |
                 ((static_cast<unsigned char>(s[i + 2]) & 0x3F) << 6) |
                 (static_cast<unsigned char>(s[i + 3]) & 0x3F);
            nb = 4; i += 4; return true;
        }
        return false;
    }

    static bool IsLetter(uint32_t cp) {
        return (cp >= 'a' && cp <= 'z') || (cp >= 'A' && cp <= 'Z') ||
               (cp >= 0x00C0 && cp <= 0x024F) || (cp >= 0x0370 && cp <= 0x052F) ||
               (cp >= 0x3040 && cp <= 0x30FF) || (cp >= 0x3400 && cp <= 0x9FFF) ||
               (cp >= 0xAC00 && cp <= 0xD7AF);
    }
    static bool IsNumber(uint32_t cp) {
        return (cp >= '0' && cp <= '9') || (cp >= 0xFF10 && cp <= 0xFF19);
    }
    static bool IsNewline(uint32_t cp) { return cp == '\n' || cp == '\r'; }
    static bool IsWhitespace(uint32_t cp) {
        return cp == ' ' || cp == '\t' || cp == '\n' || cp == '\r' || cp == '\v' || cp == '\f';
    }

    static std::vector<std::string> SplitByQwen3Pattern(const std::string& text) {
        std::vector<std::string> ans;
        size_t i = 0;
        while (i < text.size()) {
            if (text[i] == '\'') {
                size_t mlen = 0;
                if (i + 1 < text.size()) {
                    char c1 = static_cast<char>(std::tolower(static_cast<unsigned char>(text[i + 1])));
                    if (c1 == 's' || c1 == 't' || c1 == 'm' || c1 == 'd') mlen = 2;
                    else if (i + 2 < text.size()) {
                        char c2 = static_cast<char>(std::tolower(static_cast<unsigned char>(text[i + 2])));
                        if ((c1 == 'r' && c2 == 'e') || (c1 == 'v' && c2 == 'e') || (c1 == 'l' && c2 == 'l')) mlen = 3;
                    }
                }
                if (mlen > 0) { ans.push_back(text.substr(i, mlen)); i += mlen; continue; }
            }
            size_t start = i;
            uint32_t cp = 0; size_t nb = 0;
            if (!Utf8Next(text, i, cp, nb)) { ans.push_back(text.substr(start, 1)); i = start + 1; continue; }

            size_t peek = i; uint32_t nextCp = 0; size_t nextNb = 0;
            bool hasNext = Utf8Next(text, peek, nextCp, nextNb);
            bool curLetter = IsLetter(cp);
            bool okPrefix = (!IsNewline(cp) && !curLetter && !IsNumber(cp));
            if (curLetter || (okPrefix && hasNext && IsLetter(nextCp))) {
                size_t j = i;
                while (j < text.size()) {
                    size_t t = j; uint32_t cx = 0; size_t nx = 0;
                    if (!Utf8Next(text, t, cx, nx) || !IsLetter(cx)) break;
                    j = t;
                }
                ans.push_back(text.substr(start, j - start));
                i = j;
                continue;
            }
            if (IsNumber(cp)) {
                ans.push_back(text.substr(start, i - start));
                continue;
            }
            auto isPunct = [](uint32_t x) { return !IsWhitespace(x) && !IsLetter(x) && !IsNumber(x); };
            if ((cp == ' ' && hasNext && isPunct(nextCp)) || isPunct(cp)) {
                size_t j = i;
                while (j < text.size()) {
                    size_t t = j; uint32_t cx = 0; size_t nx = 0;
                    if (!Utf8Next(text, t, cx, nx) || !isPunct(cx)) break;
                    j = t;
                }
                while (j < text.size()) {
                    size_t t = j; uint32_t cx = 0; size_t nx = 0;
                    if (!Utf8Next(text, t, cx, nx) || !IsNewline(cx)) break;
                    j = t;
                }
                ans.push_back(text.substr(start, j - start));
                i = j;
                continue;
            }
            if (IsWhitespace(cp)) {
                size_t j = start;
                while (j < text.size()) {
                    size_t t = j; uint32_t cx = 0; size_t nx = 0;
                    if (!Utf8Next(text, t, cx, nx) || !IsWhitespace(cx)) break;
                    j = t;
                }
                ans.push_back(text.substr(start, j - start));
                i = j;
                continue;
            }
            ans.push_back(text.substr(start, i - start));
        }
        return ans;
    }

    static std::vector<std::string> SplitUtf8ToChars(const std::string& s) {
        std::vector<std::string> out;
        size_t i = 0;
        while (i < s.size()) {
            size_t start = i;
            uint32_t cp = 0; size_t nb = 0;
            if (Utf8Next(s, i, cp, nb)) out.push_back(s.substr(start, nb));
            else { out.push_back(s.substr(start, 1)); i = start + 1; }
        }
        return out;
    }

    std::vector<std::string> BpeEncode(const std::string& word) {
        auto cit = bpeCache_.find(word);
        if (cit != bpeCache_.end()) return cit->second;
        std::vector<std::string> syms = SplitUtf8ToChars(word);
        while (syms.size() > 1) {
            int32_t bestRank = std::numeric_limits<int32_t>::max();
            int bestPos = -1;
            for (size_t i = 0; i + 1 < syms.size(); ++i) {
                auto mit = mergesRank_.find(syms[i] + "\t" + syms[i + 1]);
                if (mit != mergesRank_.end() && mit->second < bestRank) {
                    bestRank = mit->second;
                    bestPos = static_cast<int>(i);
                }
            }
            if (bestPos < 0) break;
            const std::string left = syms[static_cast<size_t>(bestPos)];
            const std::string right = syms[static_cast<size_t>(bestPos) + 1];
            std::vector<std::string> next;
            for (size_t i = 0; i < syms.size();) {
                if (i + 1 < syms.size() && syms[i] == left && syms[i + 1] == right) {
                    next.push_back(left + right);
                    i += 2;
                } else {
                    next.push_back(syms[i++]);
                }
            }
            syms.swap(next);
        }
        bpeCache_[word] = syms;
        return syms;
    }

    void AppendEncodedPieceIds(const std::string& encoded, std::vector<int64_t>& ids) {
        auto tokens = BpeEncode(encoded);
        size_t oldSz = ids.size();
        bool missing = false;
        for (const auto& t : tokens) {
            auto it = token2id_.find(t);
            if (it != token2id_.end()) ids.push_back(it->second);
            else { missing = true; break; }
        }
        if (!missing) return;
        ids.resize(oldSz);
        for (const auto& ch : SplitUtf8ToChars(encoded)) {
            auto it = token2id_.find(ch);
            if (it != token2id_.end()) ids.push_back(it->second);
            else if (unkTokenId_ >= 0) ids.push_back(unkTokenId_);
        }
    }

    std::string DecodeBytes(const std::string& text) const {
        std::string ans;
        ans.reserve(text.size());
        size_t i = 0;
        while (i < text.size()) {
            size_t start = i;
            uint32_t cp = 0; size_t nb = 0;
            if (Utf8Next(text, i, cp, nb)) {
                std::string piece = text.substr(start, nb);
                auto it = unicodeToByte_.find(piece);
                if (it != unicodeToByte_.end()) ans.push_back(static_cast<char>(it->second));
                else ans.append(piece);
            } else {
                ans.push_back(text[i++]);
            }
        }
        return ans;
    }
};

// ── Qwen3-ASR-0.6B INT8 本地推理引擎 ──────────────────────────────────────────
class Qwen3AsrEngine : public ILocalAsrEngine {
public:
    static constexpr int kSampleRate = 16000;
    static constexpr int kChunkSize = 100;
    static constexpr int kMelDim = 128;
    static constexpr int kMaxNewTokens = 128;

    Qwen3AsrEngine() = default;
    ~Qwen3AsrEngine() override { Unload(); }

    Qwen3AsrEngine(const Qwen3AsrEngine&) = delete;
    Qwen3AsrEngine& operator=(const Qwen3AsrEngine&) = delete;

    void SetDllDir(const std::wstring& dllDir) { dllDir_ = dllDir; }

    static bool IsFilesPresent(const std::wstring& dir) {
        if (dir.empty()) return false;
        const wchar_t* req[] = {
            L"\\conv_frontend.onnx",
            L"\\encoder.int8.onnx",
            L"\\decoder.int8.onnx",
            L"\\tokenizer\\vocab.json",
            L"\\tokenizer\\merges.txt"
        };
        for (const wchar_t* rel : req) {
            std::wstring p = dir + rel;
            if (GetFileAttributesW(p.c_str()) == INVALID_FILE_ATTRIBUTES) return false;
        }
        return true;
    }

    bool IsLoaded() const override {
        return convSess_ != nullptr && encSess_ != nullptr && decSess_ != nullptr;
    }

    bool Load(const std::wstring& modelDir, int numThreads, std::string& errOut) override {
        return LoadWithDllDir(dllDir_, modelDir, numThreads, errOut);
    }

    bool LoadWithDllDir(const std::wstring& dllDir, const std::wstring& modelDir,
                        int numThreads, std::string& errOut) {
        if (IsLoaded() && loadedDir_ == modelDir && loadedThreads_ == numThreads) {
            return true;
        }
        Unload();
        if (!dllDir.empty()) dllDir_ = dllDir;

        if (!IsFilesPresent(modelDir)) {
            errOut = "Qwen3-ASR 模型文件不完整（需要 conv_frontend.onnx / encoder.int8.onnx / decoder.int8.onnx / tokenizer）";
            return false;
        }
        if (!EnsureOrtApi(dllDir_, errOut)) return false;
        if (!tokenizer_.Load(modelDir + L"\\tokenizer", errOut)) return false;

        audioPadIds_ = tokenizer_.Encode("<|audio_pad|>");
        promptIdsAfter_ = tokenizer_.Encode("<|audio_end|><|im_end|>\n<|im_start|>assistant\n");
        if (audioPadIds_.empty()) {
            errOut = "Qwen3-ASR tokenizer 缺少 <|audio_pad|>";
            Unload();
            return false;
        }
        if (tokenizer_.GetTokenId("<digits>") >= 0 &&
            tokenizer_.GetTokenId("<nofiller>") >= 0 &&
            tokenizer_.GetTokenId("<verbatim>") >= 0) {
            defaultCtrlTokens_ = "<digits><nofiller><verbatim>";
        } else {
            defaultCtrlTokens_.clear();
        }

        OrtStatus* st = api_->CreateEnv(ORT_LOGGING_LEVEL_ERROR, "LyricForgeQwen3", &env_);
        if (st) { errOut = ConsumeStatus(st); Unload(); return false; }

        st = api_->CreateSessionOptions(&sessOpts_);
        if (st) { errOut = ConsumeStatus(st); Unload(); return false; }

        int threads = (std::max)(1, (std::min)(numThreads, 4));
        if (OrtStatus* s2 = api_->SetIntraOpNumThreads(sessOpts_, threads)) api_->ReleaseStatus(s2);
        if (OrtStatus* s2 = api_->SetInterOpNumThreads(sessOpts_, 1)) api_->ReleaseStatus(s2);
        if (OrtStatus* s2 = api_->SetSessionGraphOptimizationLevel(sessOpts_, ORT_ENABLE_ALL)) api_->ReleaseStatus(s2);

        st = api_->CreateCpuMemoryInfo(OrtArenaAllocator, OrtMemTypeDefault, &memInfo_);
        if (st) { errOut = ConsumeStatus(st); Unload(); return false; }

        std::wstring convPath = modelDir + L"\\conv_frontend.onnx";
        std::wstring encPath = modelDir + L"\\encoder.int8.onnx";
        std::wstring decPath = modelDir + L"\\decoder.int8.onnx";

        st = api_->CreateSession(env_, convPath.c_str(), sessOpts_, &convSess_);
        if (st) { errOut = "加载 conv_frontend.onnx 失败: " + ConsumeStatus(st); Unload(); return false; }
        st = api_->CreateSession(env_, encPath.c_str(), sessOpts_, &encSess_);
        if (st) { errOut = "加载 encoder.int8.onnx 失败: " + ConsumeStatus(st); Unload(); return false; }
        st = api_->CreateSession(env_, decPath.c_str(), sessOpts_, &decSess_);
        if (st) { errOut = "加载 decoder.int8.onnx 失败: " + ConsumeStatus(st); Unload(); return false; }

        QuerySessionNames(convSess_, convInNames_, convOutNames_);
        QuerySessionNames(encSess_, encInNames_, encOutNames_);
        QuerySessionNames(decSess_, decInNames_, decOutNames_);

        if (decOutNames_.size() < 3 || ((decOutNames_.size() - 1) % 2) != 0) {
            errOut = "decoder.int8.onnx 输出数量异常";
            Unload();
            return false;
        }
        numLayers_ = static_cast<int>((decOutNames_.size() - 1) / 2);
        if (static_cast<int>(decInNames_.size()) != 4 + 2 * numLayers_) {
            errOut = "decoder.int8.onnx 输入数量与层数不匹配";
            Unload();
            return false;
        }

        // 动态读取 past_key_0 形状 [batch, max_total_len, kv_heads, head_dim] 与元素类型
        OrtTypeInfo* tiK = nullptr;
        OrtTypeInfo* tiV = nullptr;
        if (OrtStatus* s2 = api_->SessionGetInputTypeInfo(decSess_, 4, &tiK)) { errOut = ConsumeStatus(s2); Unload(); return false; }
        if (OrtStatus* s2 = api_->SessionGetInputTypeInfo(decSess_, 5, &tiV)) { api_->ReleaseTypeInfo(tiK); errOut = ConsumeStatus(s2); Unload(); return false; }
        const OrtTensorTypeAndShapeInfo* siK = nullptr;
        const OrtTensorTypeAndShapeInfo* siV = nullptr;
        if (OrtStatus* s2 = api_->CastTypeInfoToTensorInfo(tiK, &siK)) api_->ReleaseStatus(s2);
        if (OrtStatus* s2 = api_->CastTypeInfoToTensorInfo(tiV, &siV)) api_->ReleaseStatus(s2);

        if (siK) {
            if (OrtStatus* s2 = api_->GetTensorElementType(siK, &kvKeyType_)) api_->ReleaseStatus(s2);
        }
        if (siV) {
            if (OrtStatus* s2 = api_->GetTensorElementType(siV, &kvValType_)) api_->ReleaseStatus(s2);
        }

        size_t kvDimsCount = 0;
        if (siK) {
            if (OrtStatus* s2 = api_->GetDimensionsCount(siK, &kvDimsCount)) api_->ReleaseStatus(s2);
        }
        std::vector<int64_t> kvShape(kvDimsCount, 0);
        if (siK && kvDimsCount > 0) {
            if (OrtStatus* s2 = api_->GetDimensions(siK, kvShape.data(), kvDimsCount)) api_->ReleaseStatus(s2);
        }
        api_->ReleaseTypeInfo(tiK);
        api_->ReleaseTypeInfo(tiV);

        if (kvShape.size() < 4 || kvShape[2] <= 0 || kvShape[3] <= 0) {
            errOut = "decoder past_key_0 形状无效";
            Unload();
            return false;
        }
        maxTotalLen_ = (kvShape[1] > 0) ? static_cast<int>(kvShape[1]) : 512;
        kvHeads_ = kvShape[2];
        kvHeadDim_ = kvShape[3];

        loadedDir_ = modelDir;
        loadedThreads_ = threads;
        return true;
    }

    void Unload() override {
        if (api_) {
            if (memInfo_) { api_->ReleaseMemoryInfo(memInfo_); memInfo_ = nullptr; }
            if (decSess_) { api_->ReleaseSession(decSess_); decSess_ = nullptr; }
            if (encSess_) { api_->ReleaseSession(encSess_); encSess_ = nullptr; }
            if (convSess_) { api_->ReleaseSession(convSess_); convSess_ = nullptr; }
            if (sessOpts_) { api_->ReleaseSessionOptions(sessOpts_); sessOpts_ = nullptr; }
            if (env_) { api_->ReleaseEnv(env_); env_ = nullptr; }
        }
        convInNames_.clear(); convOutNames_.clear();
        encInNames_.clear(); encOutNames_.clear();
        decInNames_.clear(); decOutNames_.clear();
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
        if (!IsLoaded()) {
            errOut = "Qwen3-ASR 模型未加载";
            return false;
        }
        if (vocalPcm16k.empty() || segments.empty()) return true;

        const std::string language = MapLangHint(langHint);
        const int segTotal = static_cast<int>(segments.size());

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

            std::string segText;
            std::string segErr;
            bool ok = TranscribeSingleSegment(
                vocalPcm16k.data() + s0, s1 - s0, language, cancelFlag, segText, segErr);
            if (!ok) {
                if (cancelFlag && cancelFlag->load()) {
                    errOut = "任务已取消";
                    return false;
                }
                if (progressCb) progressCb(idx + 1, segTotal, nullptr);
                continue;
            }
            if (!segText.empty()) {
                LocalAsrLine line{seg.startMs, seg.endMs, std::move(segText)};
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
    HMODULE hOrtDll_ = nullptr;
    const OrtApi* api_ = nullptr;
    OrtEnv* env_ = nullptr;
    OrtSessionOptions* sessOpts_ = nullptr;
    OrtMemoryInfo* memInfo_ = nullptr;
    OrtSession* convSess_ = nullptr;
    OrtSession* encSess_ = nullptr;
    OrtSession* decSess_ = nullptr;

    std::vector<std::string> convInNames_, convOutNames_;
    std::vector<std::string> encInNames_, encOutNames_;
    std::vector<std::string> decInNames_, decOutNames_;

    int numLayers_ = 0;
    int maxTotalLen_ = 512;
    int64_t kvHeads_ = 8;
    int64_t kvHeadDim_ = 128;
    ONNXTensorElementDataType kvKeyType_ = ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT;
    ONNXTensorElementDataType kvValType_ = ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT;

    WhisperMelExtractor melExtractor_;
    Qwen3BpeTokenizer tokenizer_;
    std::vector<int64_t> audioPadIds_;
    std::vector<int64_t> promptIdsAfter_;
    std::string defaultCtrlTokens_;

    std::string ConsumeStatus(OrtStatus* st) {
        if (!st || !api_) return "";
        std::string msg = api_->GetErrorMessage(st);
        api_->ReleaseStatus(st);
        return msg;
    }

    bool EnsureOrtApi(const std::wstring& dllDir, std::string& errOut) {
        if (api_) return true;
        std::wstring ortPath = dllDir.empty() ? L"onnxruntime.dll" : (dllDir + L"\\onnxruntime.dll");
        hOrtDll_ = LoadLibraryW(ortPath.c_str());
        if (!hOrtDll_) hOrtDll_ = LoadLibraryW(L"onnxruntime.dll");
        if (!hOrtDll_) { errOut = "无法加载 onnxruntime.dll"; return false; }
        using FnOrtGetApiBase = const OrtApiBase*(ORT_API_CALL*)();
        auto pGetBase = reinterpret_cast<FnOrtGetApiBase>(GetProcAddress(hOrtDll_, "OrtGetApiBase"));
        if (!pGetBase) { errOut = "onnxruntime.dll 缺少 OrtGetApiBase"; return false; }
        const OrtApiBase* base = pGetBase();
        api_ = base ? base->GetApi(ORT_API_VERSION) : nullptr;
        if (!api_) api_ = base ? base->GetApi(17) : nullptr;
        if (!api_) { errOut = "初始化 ONNX Runtime C API 失败"; return false; }
        return true;
    }

    void QuerySessionNames(OrtSession* sess, std::vector<std::string>& ins, std::vector<std::string>& outs) {
        ins.clear(); outs.clear();
        OrtAllocator* alloc = nullptr;
        if (OrtStatus* s2 = api_->GetAllocatorWithDefaultOptions(&alloc)) { api_->ReleaseStatus(s2); return; }
        size_t nIn = 0, nOut = 0;
        if (OrtStatus* s2 = api_->SessionGetInputCount(sess, &nIn)) api_->ReleaseStatus(s2);
        if (OrtStatus* s2 = api_->SessionGetOutputCount(sess, &nOut)) api_->ReleaseStatus(s2);
        for (size_t i = 0; i < nIn; ++i) {
            char* s = nullptr;
            if (api_->SessionGetInputName(sess, i, alloc, &s) == nullptr && s) {
                ins.emplace_back(s);
                alloc->Free(alloc, s);
            }
        }
        for (size_t i = 0; i < nOut; ++i) {
            char* s = nullptr;
            if (api_->SessionGetOutputName(sess, i, alloc, &s) == nullptr && s) {
                outs.emplace_back(s);
                alloc->Free(alloc, s);
            }
        }
    }

    static std::string MapLangHint(const std::string& langHint) {
        if (langHint == "zh") return "Chinese";
        if (langHint == "en") return "English";
        if (langHint == "ja") return "Japanese";
        if (langHint == "yue") return "Cantonese";
        if (langHint == "ko") return "Korean";
        return "";
    }

    static int FeatToAudioTokensLen(int featFrames, int chunkSize = 100) {
        if (featFrames <= 0 || chunkSize <= 0) return 0;
        auto stride3 = [](int n) -> int {
            int x = (n - 1) / 2 + 1;
            x = (x - 1) / 2 + 1;
            return (x - 1) / 2 + 1;
        };
        int full = featFrames / chunkSize;
        int rem = featFrames % chunkSize;
        int out = full * 13;
        if (rem > 0) out += stride3(rem);
        return (std::max)(out, 0);
    }

    static size_t ElemBytes(ONNXTensorElementDataType t) {
        return (t == ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT) ? 4 : 2;
    }

    static int64_t ArgmaxLogitsRow(const OrtApi* api, OrtValue* logitsTensor, int timeIdx) {
        OrtTensorTypeAndShapeInfo* info = nullptr;
        if (OrtStatus* s2 = api->GetTensorTypeAndShape(logitsTensor, &info)) { api->ReleaseStatus(s2); return 0; }
        size_t nd = 0;
        if (OrtStatus* s2 = api->GetDimensionsCount(info, &nd)) api->ReleaseStatus(s2);
        std::vector<int64_t> dims(nd);
        if (nd > 0) {
            if (OrtStatus* s2 = api->GetDimensions(info, dims.data(), nd)) api->ReleaseStatus(s2);
        }
        ONNXTensorElementDataType et = ONNX_TENSOR_ELEMENT_DATA_TYPE_UNDEFINED;
        if (OrtStatus* s2 = api->GetTensorElementType(info, &et)) api->ReleaseStatus(s2);
        api->ReleaseTensorTypeAndShapeInfo(info);

        if (dims.size() < 3 || timeIdx < 0 || timeIdx >= dims[1] || dims[2] <= 0) return 0;
        const int64_t vocab = dims[2];
        const size_t offset = static_cast<size_t>(timeIdx) * static_cast<size_t>(vocab);

        void* raw = nullptr;
        if (OrtStatus* s2 = api->GetTensorMutableData(logitsTensor, &raw)) api->ReleaseStatus(s2);
        if (!raw) return 0;

        int64_t best = 0;
        float bestVal = -std::numeric_limits<float>::infinity();
        if (et == ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT) {
            const float* row = static_cast<const float*>(raw) + offset;
            for (int64_t i = 0; i < vocab; ++i) {
                if (std::isfinite(row[i]) && row[i] > bestVal) { bestVal = row[i]; best = i; }
            }
        } else {
            const uint16_t* row = static_cast<const uint16_t*>(raw) + offset;
            for (int64_t i = 0; i < vocab; ++i) {
                float v = nvs_math::HalfToFloat(row[i]);
                if (std::isfinite(v) && v > bestVal) { bestVal = v; best = i; }
            }
        }
        return best;
    }

    static bool IsDegenerateRepetition(const std::vector<int64_t>& ids) {
        constexpr size_t kWin = 64;
        if (ids.size() < kWin) return false;
        int64_t distinct[3] = {};
        int nDist = 0;
        for (size_t i = ids.size() - kWin; i < ids.size(); ++i) {
            bool seen = false;
            for (int k = 0; k < nDist; ++k) {
                if (distinct[k] == ids[i]) { seen = true; break; }
            }
            if (seen) continue;
            if (nDist == 3) return false;
            distinct[nDist++] = ids[i];
        }
        return true;
    }

    static void TrimDegenerateTail(std::vector<int64_t>& ids) {
        constexpr size_t kWin = 64;
        if (ids.size() < kWin) return;
        int64_t distinct[3] = {};
        int nDist = 0;
        for (size_t i = ids.size() - kWin; i < ids.size(); ++i) {
            bool seen = false;
            for (int k = 0; k < nDist; ++k) { if (distinct[k] == ids[i]) { seen = true; break; } }
            if (!seen && nDist < 3) distinct[nDist++] = ids[i];
        }
        size_t winStart = ids.size() - kWin;
        size_t keep = ids.size();
        while (keep > winStart) {
            bool inLoop = false;
            for (int k = 0; k < nDist; ++k) { if (distinct[k] == ids[keep - 1]) { inLoop = true; break; } }
            if (!inLoop) break;
            --keep;
        }
        ids.resize(keep);
    }

    static std::string TrimSpaces(const std::string& s) {
        size_t a = 0;
        while (a < s.size() && (s[a] == ' ' || s[a] == '\t' || s[a] == '\r' || s[a] == '\n')) ++a;
        size_t b = s.size();
        while (b > a && (s[b - 1] == ' ' || s[b - 1] == '\t' || s[b - 1] == '\r' || s[b - 1] == '\n')) --b;
        return s.substr(a, b - a);
    }

    bool TranscribeSingleSegment(const float* pcm, size_t numSamples,
                                 const std::string& language,
                                 const std::atomic<bool>* cancelFlag,
                                 std::string& outText, std::string& errOut) {
        outText.clear();
        if (cancelFlag && cancelFlag->load()) { errOut = "任务已取消"; return false; }

        std::vector<float> feats;
        int featFrames = melExtractor_.Compute(pcm, numSamples, feats);
        if (featFrames < 2) return true;

        // 1. conv_frontend.onnx
        OrtValue* convIn = nullptr;
        OrtValue* convOut = nullptr;
        int64_t convInShape[3] = {1, featFrames, kMelDim};
        OrtStatus* st = api_->CreateTensorWithDataAsOrtValue(
            memInfo_, feats.data(), feats.size() * sizeof(float),
            convInShape, 3, ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT, &convIn);
        if (st) { errOut = ConsumeStatus(st); return false; }

        const char* cInNames[1] = {convInNames_[0].c_str()};
        const char* cOutNames[1] = {convOutNames_[0].c_str()};
        st = api_->Run(convSess_, nullptr, cInNames, &convIn, 1, cOutNames, 1, &convOut);
        api_->ReleaseValue(convIn);
        if (st) { errOut = "conv_frontend 推理失败: " + ConsumeStatus(st); if (convOut) api_->ReleaseValue(convOut); return false; }

        OrtTensorTypeAndShapeInfo* convInfo = nullptr;
        if (OrtStatus* s2 = api_->GetTensorTypeAndShape(convOut, &convInfo)) {
            errOut = ConsumeStatus(s2);
            api_->ReleaseValue(convOut);
            return false;
        }
        size_t convNd = 0;
        if (OrtStatus* s2 = api_->GetDimensionsCount(convInfo, &convNd)) api_->ReleaseStatus(s2);
        std::vector<int64_t> convDims(convNd);
        if (convNd > 0) {
            if (OrtStatus* s2 = api_->GetDimensions(convInfo, convDims.data(), convNd)) api_->ReleaseStatus(s2);
        }
        api_->ReleaseTensorTypeAndShapeInfo(convInfo);

        if (convDims.size() < 3 || convDims[1] <= 0) {
            api_->ReleaseValue(convOut);
            return true;
        }
        const int convFrames = static_cast<int>(convDims[1]);
        const int validFrames = (std::min)(FeatToAudioTokensLen(featFrames, kChunkSize), convFrames);
        if (validFrames <= 0) {
            api_->ReleaseValue(convOut);
            return true;
        }

        if (cancelFlag && cancelFlag->load()) {
            api_->ReleaseValue(convOut);
            errOut = "任务已取消";
            return false;
        }

        // 2. encoder.int8.onnx
        std::vector<uint8_t> featMask(static_cast<size_t>(convFrames), 0);
        for (int i = 0; i < validFrames; ++i) featMask[static_cast<size_t>(i)] = 1;
        int64_t maskShape[2] = {1, convFrames};
        OrtValue* maskTensor = nullptr;
        st = api_->CreateTensorWithDataAsOrtValue(
            memInfo_, featMask.data(), featMask.size(),
            maskShape, 2, ONNX_TENSOR_ELEMENT_DATA_TYPE_BOOL, &maskTensor);
        if (st) {
            api_->ReleaseValue(convOut);
            errOut = ConsumeStatus(st);
            return false;
        }

        const char* eInNames[2] = {encInNames_[0].c_str(), encInNames_[1].c_str()};
        const char* eOutNames[1] = {encOutNames_[0].c_str()};
        const OrtValue* eIns[2] = {convOut, maskTensor};
        OrtValue* audioFeatVal = nullptr;
        st = api_->Run(encSess_, nullptr, eInNames, eIns, 2, eOutNames, 1, &audioFeatVal);
        api_->ReleaseValue(convOut);
        api_->ReleaseValue(maskTensor);
        if (st) {
            errOut = "encoder.int8 推理失败: " + ConsumeStatus(st);
            if (audioFeatVal) api_->ReleaseValue(audioFeatVal);
            return false;
        }

        OrtTensorTypeAndShapeInfo* afInfo = nullptr;
        if (OrtStatus* s2 = api_->GetTensorTypeAndShape(audioFeatVal, &afInfo)) {
            errOut = ConsumeStatus(s2);
            api_->ReleaseValue(audioFeatVal);
            return false;
        }
        size_t afNd = 0;
        if (OrtStatus* s2 = api_->GetDimensionsCount(afInfo, &afNd)) api_->ReleaseStatus(s2);
        std::vector<int64_t> afDims(afNd);
        if (afNd > 0) {
            if (OrtStatus* s2 = api_->GetDimensions(afInfo, afDims.data(), afNd)) api_->ReleaseStatus(s2);
        }
        ONNXTensorElementDataType afType = ONNX_TENSOR_ELEMENT_DATA_TYPE_UNDEFINED;
        if (OrtStatus* s2 = api_->GetTensorElementType(afInfo, &afType)) api_->ReleaseStatus(s2);
        api_->ReleaseTensorTypeAndShapeInfo(afInfo);

        if (afDims.size() != 3 || afDims[0] != 1 || afDims[1] <= 0 || afDims[2] <= 0) {
            api_->ReleaseValue(audioFeatVal);
            return true;
        }

        // 裁剪尾部近静音帧 (max_abs <= 1e-6f)
        const int A = static_cast<int>(afDims[1]);
        const int H = static_cast<int>(afDims[2]);
        void* afRaw = nullptr;
        if (OrtStatus* s2 = api_->GetTensorMutableData(audioFeatVal, &afRaw)) {
            errOut = ConsumeStatus(s2);
            api_->ReleaseValue(audioFeatVal);
            return false;
        }

        int aValid = 0;
        for (int a = A - 1; a >= 0; --a) {
            float maxAbs = 0.0f;
            if (afType == ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT) {
                const float* row = static_cast<const float*>(afRaw) + static_cast<size_t>(a) * H;
                for (int h = 0; h < H; ++h) {
                    float av = std::fabs(row[h]);
                    if (av > maxAbs) maxAbs = av;
                }
            } else {
                const uint16_t* row = static_cast<const uint16_t*>(afRaw) + static_cast<size_t>(a) * H;
                for (int h = 0; h < H; ++h) {
                    float av = std::fabs(nvs_math::HalfToFloat(row[h]));
                    if (av > maxAbs) maxAbs = av;
                }
            }
            if (maxAbs > 1e-6f) { aValid = a + 1; break; }
        }

        int audioTokenLen = (std::min)(validFrames, aValid);
        if (audioTokenLen <= 0) {
            api_->ReleaseValue(audioFeatVal);
            return true;
        }

        // 拷贝裁剪后的 audio_features 数据以便安全释放在线 OrtValue
        const size_t afElemSz = ElemBytes(afType);
        std::vector<uint8_t> afBuf(static_cast<size_t>(aValid) * H * afElemSz);
        std::memcpy(afBuf.data(), afRaw, afBuf.size());
        api_->ReleaseValue(audioFeatVal);

        // 3. 构建 Prompt Tokens
        const std::string beforeStr = std::string("<|im_start|>system\n") + defaultCtrlTokens_ +
                                      "<|im_end|>\n<|im_start|>user\n<|audio_start|>";
        std::vector<int64_t> idsBefore = tokenizer_.Encode(beforeStr);
        std::vector<int64_t> idsAfter = promptIdsAfter_;
        if (!language.empty()) {
            auto langIds = tokenizer_.Encode("language " + language);
            idsAfter.insert(idsAfter.end(), langIds.begin(), langIds.end());
            idsAfter.push_back(tokenizer_.AsrTextTokenId());
        }

        const int onePadLen = static_cast<int>(audioPadIds_.size());
        const int beforeLen = static_cast<int>(idsBefore.size());
        const int afterLen = static_cast<int>(idsAfter.size());
        const int maxAllowAudio = (maxTotalLen_ - beforeLen - afterLen) / (std::max)(1, onePadLen);
        if (maxAllowAudio <= 0) {
            errOut = "Qwen3-ASR max_total_len 不足以容纳提示词";
            return false;
        }
        if (audioTokenLen > maxAllowAudio) {
            audioTokenLen = maxAllowAudio;
            aValid = (std::min)(aValid, audioTokenLen);
        }

        std::vector<int64_t> sourceIds;
        sourceIds.reserve(static_cast<size_t>(beforeLen + audioTokenLen * onePadLen + afterLen));
        sourceIds.insert(sourceIds.end(), idsBefore.begin(), idsBefore.end());
        for (int i = 0; i < audioTokenLen; ++i) {
            sourceIds.insert(sourceIds.end(), audioPadIds_.begin(), audioPadIds_.end());
        }
        sourceIds.insert(sourceIds.end(), idsAfter.begin(), idsAfter.end());
        const int contextLen = static_cast<int>(sourceIds.size());

        // 4. 初始化静态形状 KV-Cache 缓冲 ([1, maxTotalLen_, kvHeads_, kvHeadDim_])
        const size_t kPerPosBytes = static_cast<size_t>(kvHeads_) * static_cast<size_t>(kvHeadDim_) * ElemBytes(kvKeyType_);
        const size_t vPerPosBytes = static_cast<size_t>(kvHeads_) * static_cast<size_t>(kvHeadDim_) * ElemBytes(kvValType_);
        std::vector<std::vector<uint8_t>> cacheKeys(static_cast<size_t>(numLayers_),
                                                    std::vector<uint8_t>(static_cast<size_t>(maxTotalLen_) * kPerPosBytes, 0));
        std::vector<std::vector<uint8_t>> cacheVals(static_cast<size_t>(numLayers_),
                                                    std::vector<uint8_t>(static_cast<size_t>(maxTotalLen_) * vPerPosBytes, 0));

        int64_t afShapeTrimmed[3] = {1, static_cast<int64_t>(aValid), static_cast<int64_t>(H)};
        OrtValue* afTensor = nullptr;
        st = api_->CreateTensorWithDataAsOrtValue(
            memInfo_, afBuf.data(), static_cast<size_t>(aValid) * H * afElemSz,
            afShapeTrimmed, 3, afType, &afTensor);
        if (st) { errOut = ConsumeStatus(st); return false; }

        std::vector<const char*> dInPtrs;
        dInPtrs.reserve(decInNames_.size());
        for (const auto& s : decInNames_) dInPtrs.push_back(s.c_str());
        std::vector<const char*> dOutPtrs;
        dOutPtrs.reserve(decOutNames_.size());
        for (const auto& s : decOutNames_) dOutPtrs.push_back(s.c_str());

        auto runDecoderStep = [&](const std::vector<int64_t>& idsVec,
                                  const std::vector<int64_t>& posVec,
                                  int64_t& outSampledToken) -> bool {
            const int S = static_cast<int>(idsVec.size());
            std::vector<int64_t> maskVec(static_cast<size_t>(S), 1);

            int64_t idsShape[2] = {1, S};
            int64_t posShape[1] = {S};
            int64_t kvShape[4] = {1, maxTotalLen_, kvHeads_, kvHeadDim_};

            std::vector<OrtValue*> inVals(4 + 2 * numLayers_, nullptr);
            std::vector<OrtValue*> outVals(1 + 2 * numLayers_, nullptr);
            auto cleanup = [&]() {
                // index 1 为共享 afTensor，不在此释放
                if (inVals[0]) api_->ReleaseValue(inVals[0]);
                if (inVals[2]) api_->ReleaseValue(inVals[2]);
                if (inVals[3]) api_->ReleaseValue(inVals[3]);
                for (size_t i = 4; i < inVals.size(); ++i) if (inVals[i]) api_->ReleaseValue(inVals[i]);
                for (auto* v : outVals) if (v) api_->ReleaseValue(v);
            };

            OrtStatus* rs = nullptr;
            rs = api_->CreateTensorWithDataAsOrtValue(
                memInfo_, const_cast<int64_t*>(idsVec.data()), idsVec.size() * sizeof(int64_t),
                idsShape, 2, ONNX_TENSOR_ELEMENT_DATA_TYPE_INT64, &inVals[0]);
            if (rs) { errOut = ConsumeStatus(rs); cleanup(); return false; }

            inVals[1] = afTensor;

            rs = api_->CreateTensorWithDataAsOrtValue(
                memInfo_, maskVec.data(), maskVec.size() * sizeof(int64_t),
                idsShape, 2, ONNX_TENSOR_ELEMENT_DATA_TYPE_INT64, &inVals[2]);
            if (rs) { errOut = ConsumeStatus(rs); cleanup(); return false; }

            rs = api_->CreateTensorWithDataAsOrtValue(
                memInfo_, const_cast<int64_t*>(posVec.data()), posVec.size() * sizeof(int64_t),
                posShape, 1, ONNX_TENSOR_ELEMENT_DATA_TYPE_INT64, &inVals[3]);
            if (rs) { errOut = ConsumeStatus(rs); cleanup(); return false; }

            for (int l = 0; l < numLayers_; ++l) {
                auto& ck = cacheKeys[static_cast<size_t>(l)];
                auto& cv = cacheVals[static_cast<size_t>(l)];
                rs = api_->CreateTensorWithDataAsOrtValue(
                    memInfo_, ck.data(), ck.size(), kvShape, 4, kvKeyType_, &inVals[4 + 2 * l]);
                if (rs) { errOut = ConsumeStatus(rs); cleanup(); return false; }
                rs = api_->CreateTensorWithDataAsOrtValue(
                    memInfo_, cv.data(), cv.size(), kvShape, 4, kvValType_, &inVals[4 + 2 * l + 1]);
                if (rs) { errOut = ConsumeStatus(rs); cleanup(); return false; }
            }

            rs = api_->Run(decSess_, nullptr, dInPtrs.data(), inVals.data(), inVals.size(),
                           dOutPtrs.data(), dOutPtrs.size(), outVals.data());
            if (rs) { errOut = "decoder.int8 推理失败: " + ConsumeStatus(rs); cleanup(); return false; }

            // 原地更新 KV-Cache [posVec[0] .. posVec[0] + copyS)
            const int64_t pos0 = posVec[0];
            if (pos0 >= 0 && pos0 < maxTotalLen_) {
                for (int l = 0; l < numLayers_; ++l) {
                    OrtValue* dkVal = outVals[1 + 2 * l];
                    OrtValue* dvVal = outVals[1 + 2 * l + 1];
                    OrtTensorTypeAndShapeInfo* dkInfo = nullptr;
                    if (OrtStatus* s2 = api_->GetTensorTypeAndShape(dkVal, &dkInfo)) { api_->ReleaseStatus(s2); continue; }
                    size_t dkNd = 0;
                    if (OrtStatus* s2 = api_->GetDimensionsCount(dkInfo, &dkNd)) api_->ReleaseStatus(s2);
                    std::vector<int64_t> dkDims(dkNd);
                    if (dkNd > 0) {
                        if (OrtStatus* s2 = api_->GetDimensions(dkInfo, dkDims.data(), dkNd)) api_->ReleaseStatus(s2);
                    }
                    api_->ReleaseTensorTypeAndShapeInfo(dkInfo);

                    int64_t deltaS = (dkDims.size() >= 2) ? dkDims[1] : S;
                    int64_t copyS = (std::min)({static_cast<int64_t>(S), deltaS, static_cast<int64_t>(maxTotalLen_) - pos0});
                    if (copyS > 0) {
                        void* dkRaw = nullptr;
                        void* dvRaw = nullptr;
                        if (OrtStatus* s2 = api_->GetTensorMutableData(dkVal, &dkRaw)) api_->ReleaseStatus(s2);
                        if (OrtStatus* s2 = api_->GetTensorMutableData(dvVal, &dvRaw)) api_->ReleaseStatus(s2);
                        if (dkRaw) {
                            std::memcpy(cacheKeys[static_cast<size_t>(l)].data() + static_cast<size_t>(pos0) * kPerPosBytes,
                                        dkRaw, static_cast<size_t>(copyS) * kPerPosBytes);
                        }
                        if (dvRaw) {
                            std::memcpy(cacheVals[static_cast<size_t>(l)].data() + static_cast<size_t>(pos0) * vPerPosBytes,
                                        dvRaw, static_cast<size_t>(copyS) * vPerPosBytes);
                        }
                    }
                }
            }

            outSampledToken = ArgmaxLogitsRow(api_, outVals[0], S - 1);
            cleanup();
            return true;
        };

        auto isEndToken = [&](int64_t id) {
            return id == tokenizer_.EosTokenId() ||
                   (tokenizer_.EndOfTextId() >= 0 && id == tokenizer_.EndOfTextId()) ||
                   id == 151645 || id == 151643;
        };

        // Prefill
        if (cancelFlag && cancelFlag->load()) {
            api_->ReleaseValue(afTensor);
            errOut = "任务已取消";
            return false;
        }
        std::vector<int64_t> prefillPos(static_cast<size_t>(contextLen));
        for (int i = 0; i < contextLen; ++i) prefillPos[static_cast<size_t>(i)] = i;

        int64_t nextId = 0;
        if (!runDecoderStep(sourceIds, prefillPos, nextId)) {
            api_->ReleaseValue(afTensor);
            return false;
        }

        std::vector<int64_t> generatedIds;
        generatedIds.reserve(kMaxNewTokens);
        if (!isEndToken(nextId)) {
            generatedIds.push_back(nextId);
            int curLen = contextLen;
            for (int step = 1; step < kMaxNewTokens; ++step) {
                if (cancelFlag && cancelFlag->load()) {
                    api_->ReleaseValue(afTensor);
                    errOut = "任务已取消";
                    return false;
                }
                if (curLen >= maxTotalLen_) break;

                std::vector<int64_t> oneId = {nextId};
                std::vector<int64_t> onePos = {static_cast<int64_t>(curLen)};
                if (!runDecoderStep(oneId, onePos, nextId)) {
                    api_->ReleaseValue(afTensor);
                    return false;
                }
                if (isEndToken(nextId)) break;
                generatedIds.push_back(nextId);
                ++curLen;
                if (IsDegenerateRepetition(generatedIds)) {
                    TrimDegenerateTail(generatedIds);
                    break;
                }
            }
        }

        api_->ReleaseValue(afTensor);

        // 剔除前导 "language ...<asr_text>" 元前缀
        std::vector<int64_t> cleaned = generatedIds;
        if (!generatedIds.empty()) {
            const size_t prefixWin = (std::min<size_t>)(16, generatedIds.size());
            auto it = std::find(generatedIds.begin(), generatedIds.begin() + prefixWin, tokenizer_.AsrTextTokenId());
            if (it != generatedIds.begin() + prefixWin && it != generatedIds.begin()) {
                std::vector<int64_t> pIds(generatedIds.begin(), std::next(it));
                std::string pTxt = tokenizer_.Decode(pIds);
                if (pTxt.rfind("language ", 0) == 0 && pTxt.size() >= 10 &&
                    pTxt.compare(pTxt.size() - 10, 10, "<asr_text>") == 0) {
                    cleaned.assign(std::next(it), generatedIds.end());
                }
            }
        }

        outText = tokenizer_.Decode(cleaned);
        // 剔除 U+FFFD (\xEF\xBF\xBD)
        const std::string kRep = "\xEF\xBF\xBD";
        size_t rpos = 0;
        while ((rpos = outText.find(kRep, rpos)) != std::string::npos) {
            outText.erase(rpos, kRep.size());
        }
        outText = TrimSpaces(outText);
        return true;
    }
};

}  // namespace lyricforge::local_asr
