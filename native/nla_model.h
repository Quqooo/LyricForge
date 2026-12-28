#pragma once

#include <windows.h>
#include <immintrin.h>

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <fstream>
#include <string>
#include <vector>

namespace aligner {

// NLA v3 (Tier T: dim=128, blocks=8, heads=4) 纯 C++17 推理器
// 直接解析官方发布的 ExecuTorch XNNPACK .pte 文件（nla-t-v3.pte / nla-c-v3.pte），
// 无需 ExecuTorch 运行时或额外 DLL，编译启用 -O3 -mavx2 -mfma 即可达到亚秒级整首推理。
class NlaModel {
public:
    static constexpr int kMels = 80;
    static constexpr int kInFrames = 2000;
    static constexpr int kMidFrames = 500;   // 两层 stride=2 卷积后 2000 -> 500
    static constexpr int kOutFrames = 1000;  // 输出端每格拆两帧 500 -> 1000 (20ms/帧)
    static constexpr int kDim = 128;
    static constexpr int kBlocks = 8;
    static constexpr int kHeads = 4;
    static constexpr int kHeadDim = kDim / kHeads;  // 32
    static constexpr int kSymbols = 127;            // ZIPA IPA 符号数
    static constexpr int kPhones = 61;              // 60 音素 + 1 onset
    static constexpr int kBothWidth = kSymbols + kPhones;  // 188
    static constexpr int kOutCols = kSymbols + 1;          // 128 (127 IPA + 1 voicing)

    bool IsLoaded() const { return loaded_; }
    void Unload() {
        loaded_ = false;
        stem0W_.clear(); stem0B_.clear();
        stem2W_.clear(); stem2B_.clear();
        stem3W_.clear(); stem3B_.clear();
        blocks_.clear();
        normW_.clear(); normB_.clear();
        bothW_.clear(); bothB_.clear();
    }

    bool Load(const std::wstring& ptePath, std::string& errOut) {
        Unload();
        std::vector<uint8_t> buf;
        if (!ReadWholeFile(ptePath, buf)) {
            errOut = "无法读取 NLA 模型文件";
            return false;
        }
        if (buf.size() < 64 || std::memcmp(buf.data() + 4, "ET12", 4) != 0 ||
            std::memcmp(buf.data() + 8, "eh00", 4) != 0) {
            errOut = "无效的 ExecuTorch .pte 文件头";
            return false;
        }

        const uint64_t segBase = ReadU64(buf, 24);
        const uint32_t root = ReadU32(buf, 0);
        if (root >= buf.size()) {
            errOut = "ET12 FlatBuffer 根偏移越界";
            return false;
        }

        // 读取 segments 表（field 4）
        const uint32_t segField = FbField(buf, root, 4);
        if (!segField) { errOut = "缺少 segments 表"; return false; }
        const uint32_t segVec = segField + ReadU32(buf, segField);
        const uint32_t segCount = ReadU32(buf, segVec);
        if (segCount != 171) {
            errOut = "不支持的 NLA .pte 段数量: " + std::to_string(segCount) + " (期望 171)";
            return false;
        }

        auto getSeg = [&](uint32_t idx, const uint8_t*& ptr, size_t& sz) -> bool {
            const uint32_t ep = segVec + 4 + 4 * idx;
            const uint32_t tbl = ep + ReadU32(buf, ep);
            const uint32_t fOff = FbField(buf, tbl, 0);
            const uint32_t fSz = FbField(buf, tbl, 1);
            const uint64_t off = fOff ? ReadU64(buf, fOff) : 0;
            const uint64_t size = fSz ? ReadU64(buf, fSz) : 0;
            if (segBase + off + size > buf.size()) return false;
            ptr = buf.data() + segBase + off;
            sz = static_cast<size_t>(size);
            return true;
        };

        auto copyF32 = [&](uint32_t segIdx, size_t expectedCount, std::vector<float>& dst) -> bool {
            const uint8_t* p = nullptr;
            size_t sz = 0;
            if (!getSeg(segIdx, p, sz) || sz != expectedCount * sizeof(float)) return false;
            dst.resize(expectedCount);
            std::memcpy(dst.data(), p, sz);
            return true;
        };

        auto loadLinearI8 = [&](uint32_t wSeg, uint32_t sSeg, uint32_t bSeg,
                                int outF, int inF,
                                std::vector<float>& wOut, std::vector<float>& bOut) -> bool {
            const uint8_t* wp = nullptr; size_t wsz = 0;
            const uint8_t* sp = nullptr; size_t ssz = 0;
            if (!getSeg(wSeg, wp, wsz) || wsz != static_cast<size_t>(outF) * inF) return false;
            if (!getSeg(sSeg, sp, ssz) || ssz != static_cast<size_t>(outF) * sizeof(float)) return false;
            if (!copyF32(bSeg, static_cast<size_t>(outF), bOut)) return false;
            wOut.resize(static_cast<size_t>(outF) * inF);
            const auto* w8 = reinterpret_cast<const int8_t*>(wp);
            const auto* sc = reinterpret_cast<const float*>(sp);
            for (int o = 0; o < outF; ++o) {
                const float s = sc[o];
                const int8_t* srcRow = w8 + static_cast<size_t>(o) * inF;
                float* dstRow = wOut.data() + static_cast<size_t>(o) * inF;
                for (int i = 0; i < inF; ++i) dstRow[i] = static_cast<float>(srcRow[i]) * s;
            }
            return true;
        };

        // 读取 segment[0] 中的 LayerNorm 常量（constant_segment, field 5）
        const uint8_t* s0Ptr = nullptr;
        size_t s0Sz = 0;
        if (!getSeg(0, s0Ptr, s0Sz)) { errOut = "读取 segment[0] 失败"; return false; }

        const uint32_t csField = FbField(buf, root, 5);
        if (!csField) { errOut = "缺少 constant_segment"; return false; }
        const uint32_t csTbl = csField + ReadU32(buf, csField);
        const uint32_t offField = FbField(buf, csTbl, 1);
        if (!offField) { errOut = "缺少 constant_segment offsets"; return false; }
        const uint32_t offVec = offField + ReadU32(buf, offField);
        const uint32_t offCnt = ReadU32(buf, offVec);
        if (offCnt < 51) { errOut = "LayerNorm 常量数不足"; return false; }

        auto copyConstF32 = [&](uint32_t cIdx, size_t expectedCount, std::vector<float>& dst) -> bool {
            const uint64_t o = ReadU64(buf, offVec + 4 + 8 * cIdx);
            if (o + expectedCount * sizeof(float) > s0Sz) return false;
            dst.resize(expectedCount);
            std::memcpy(dst.data(), s0Ptr + o, expectedCount * sizeof(float));
            return true;
        };

        // Stem: segments 2..7
        if (!copyF32(2, kDim * 5 * kMels, stem0W_) || !copyF32(3, kDim, stem0B_) ||
            !copyF32(4, 5 * kDim, stem2W_) || !copyF32(5, kDim, stem2B_) ||
            !copyF32(6, kDim * kDim, stem3W_) || !copyF32(7, kDim, stem3B_)) {
            errOut = "读取 stem 权重失败";
            return false;
        }

        // 8 个 Conformer Block: segments 8..167 (每块 20 段) + segment[0] c[1..48]
        blocks_.resize(kBlocks);
        for (int b = 0; b < kBlocks; ++b) {
            auto& blk = blocks_[b];
            const uint32_t cBase = 1 + static_cast<uint32_t>(b) * 6;
            const uint32_t sBase = 8 + static_cast<uint32_t>(b) * 20;
            if (!copyConstF32(cBase + 0, kDim, blk.n1W) || !copyConstF32(cBase + 1, kDim, blk.n1B) ||
                !copyConstF32(cBase + 2, kDim, blk.n2W) || !copyConstF32(cBase + 3, kDim, blk.n2B) ||
                !copyConstF32(cBase + 4, kDim, blk.n3W) || !copyConstF32(cBase + 5, kDim, blk.n3B)) {
                errOut = "读取 Block LayerNorm 权重失败";
                return false;
            }
            if (!loadLinearI8(sBase + 0, sBase + 1, sBase + 2, 2 * kDim, kDim, blk.preW, blk.preB) ||
                !copyF32(sBase + 3, 15 * kDim, blk.dwW) || !copyF32(sBase + 4, kDim, blk.dwB) ||
                !loadLinearI8(sBase + 5, sBase + 6, sBase + 7, kDim, kDim, blk.postW, blk.postB) ||
                !loadLinearI8(sBase + 8, sBase + 9, sBase + 10, 3 * kDim, kDim, blk.qkvW, blk.qkvB) ||
                !loadLinearI8(sBase + 11, sBase + 12, sBase + 13, kDim, kDim, blk.outW, blk.outB) ||
                !loadLinearI8(sBase + 14, sBase + 15, sBase + 16, 3 * kDim, kDim, blk.ff0W, blk.ff0B) ||
                !loadLinearI8(sBase + 17, sBase + 18, sBase + 19, kDim, 3 * kDim, blk.ff2W, blk.ff2B)) {
                errOut = "读取 Block 线性/卷积权重失败";
                return false;
            }
        }

        // Final LayerNorm + BothHeads: c[49..50], segments 168..170
        if (!copyConstF32(49, kDim, normW_) || !copyConstF32(50, kDim, normB_) ||
            !loadLinearI8(168, 169, 170, 2 * kBothWidth, kDim, bothW_, bothB_)) {
            errOut = "读取输出头权重失败";
            return false;
        }

        loaded_ = true;
        return true;
    }

    // mel: [80, 2000] (band-major)，out: [1000, 128] (frame-major, 127 IPA + 1 voicing)
    void RunWindow(const float* mel, float* out) const {
        if (!loaded_) return;

        // 0. 转置 mel [80, 2000] -> [2000, 80] 方便 XNNPACK OKI 布局连续点积
        std::vector<float> melT(static_cast<size_t>(kInFrames) * kMels);
        for (int b = 0; b < kMels; ++b) {
            const float* src = mel + static_cast<size_t>(b) * kInFrames;
            for (int t = 0; t < kInFrames; ++t) {
                melT[static_cast<size_t>(t) * kMels + b] = src[t];
            }
        }

        // 1. stem.0: Conv1d(80 -> 128, k=5, s=2, p=2) + SiLU -> [1000, 128]
        constexpr int kHalfFrames = kInFrames / 2;  // 1000
        std::vector<float> s0(static_cast<size_t>(kHalfFrames) * kDim, 0.0f);
        for (int t = 0; t < kHalfFrames; ++t) {
            const int center = t * 2;
            float* dst = s0.data() + static_cast<size_t>(t) * kDim;
            for (int o = 0; o < kDim; ++o) {
                float acc = stem0B_[o];
                const float* wO = stem0W_.data() + static_cast<size_t>(o) * (5 * kMels);
                for (int k = 0; k < 5; ++k) {
                    const int ti = center + k - 2;
                    if (ti < 0 || ti >= kInFrames) continue;
                    const float* xRow = melT.data() + static_cast<size_t>(ti) * kMels;
                    const float* wK = wO + static_cast<size_t>(k) * kMels;
                    for (int i = 0; i < kMels; ++i) acc += xRow[i] * wK[i];
                }
                dst[o] = SiLU(acc);
            }
        }

        // 2. stem.2: Depthwise Conv1d(128, k=5, s=2, p=2), weight [5, 128] -> [500, 128]
        std::vector<float> s2(static_cast<size_t>(kMidFrames) * kDim, 0.0f);
        for (int t = 0; t < kMidFrames; ++t) {
            const int center = t * 2;
            float* dst = s2.data() + static_cast<size_t>(t) * kDim;
            std::memcpy(dst, stem2B_.data(), kDim * sizeof(float));
            for (int k = 0; k < 5; ++k) {
                const int ti = center + k - 2;
                if (ti < 0 || ti >= kHalfFrames) continue;
                const float* xRow = s0.data() + static_cast<size_t>(ti) * kDim;
                const float* wK = stem2W_.data() + static_cast<size_t>(k) * kDim;
                for (int c = 0; c < kDim; ++c) dst[c] += xRow[c] * wK[c];
            }
        }

        // 3. stem.3: Pointwise Conv1d(128 -> 128, k=1) + SiLU -> x [500, 128]
        std::vector<float> x(static_cast<size_t>(kMidFrames) * kDim);
        Linear(s2.data(), kMidFrames, kDim, kDim, stem3W_.data(), stem3B_.data(), x.data());
        for (float& v : x) v = SiLU(v);

        // 复用的临时缓冲，避免循环内反复分配
        std::vector<float> bufNorm(static_cast<size_t>(kMidFrames) * kDim);
        std::vector<float> buf2D(static_cast<size_t>(kMidFrames) * (2 * kDim));
        std::vector<float> bufH(static_cast<size_t>(kMidFrames) * kDim);
        std::vector<float> bufDw(static_cast<size_t>(kMidFrames) * kDim);
        std::vector<float> bufOut(static_cast<size_t>(kMidFrames) * kDim);
        std::vector<float> buf3D(static_cast<size_t>(kMidFrames) * (3 * kDim));
        std::vector<float> attnScores(kMidFrames);

        // 4. 8 层 Conformer Block
        for (int b = 0; b < kBlocks; ++b) {
            const auto& blk = blocks_[b];

            // 4a. Conv 分支: x += post(SiLU(dw(GLU(pre(n1(x))))))
            LayerNorm(x.data(), kMidFrames, kDim, blk.n1W.data(), blk.n1B.data(), bufNorm.data());
            Linear(bufNorm.data(), kMidFrames, kDim, 2 * kDim, blk.preW.data(), blk.preB.data(), buf2D.data());
            for (int t = 0; t < kMidFrames; ++t) {
                const float* src = buf2D.data() + static_cast<size_t>(t) * (2 * kDim);
                float* dst = bufH.data() + static_cast<size_t>(t) * kDim;
                for (int c = 0; c < kDim; ++c) {
                    dst[c] = src[c] / (1.0f + std::exp(-src[kDim + c]));
                }
            }
            // Depthwise Conv1d(128, k=15, p=7), weight [15, 128] + SiLU
            for (int t = 0; t < kMidFrames; ++t) {
                float* dst = bufDw.data() + static_cast<size_t>(t) * kDim;
                std::memcpy(dst, blk.dwB.data(), kDim * sizeof(float));
                for (int k = 0; k < 15; ++k) {
                    const int ti = t + k - 7;
                    if (ti < 0 || ti >= kMidFrames) continue;
                    const float* xRow = bufH.data() + static_cast<size_t>(ti) * kDim;
                    const float* wK = blk.dwW.data() + static_cast<size_t>(k) * kDim;
                    for (int c = 0; c < kDim; ++c) dst[c] += xRow[c] * wK[c];
                }
                for (int c = 0; c < kDim; ++c) dst[c] = SiLU(dst[c]);
            }
            Linear(bufDw.data(), kMidFrames, kDim, kDim, blk.postW.data(), blk.postB.data(), bufOut.data());
            for (size_t i = 0; i < x.size(); ++i) x[i] += bufOut[i];

            // 4b. Multi-Head Self-Attention (4 heads, head_dim=32)
            LayerNorm(x.data(), kMidFrames, kDim, blk.n2W.data(), blk.n2B.data(), bufNorm.data());
            Linear(bufNorm.data(), kMidFrames, kDim, 3 * kDim, blk.qkvW.data(), blk.qkvB.data(), buf3D.data());
            std::fill(bufH.begin(), bufH.end(), 0.0f);
            constexpr float kScale = 0.1767766953f;  // 1 / sqrt(32)
            for (int h = 0; h < kHeads; ++h) {
                const int hOff = h * kHeadDim;
                for (int tq = 0; tq < kMidFrames; ++tq) {
                    const float* q = buf3D.data() + static_cast<size_t>(tq) * (3 * kDim) + hOff;
                    float maxS = -1e30f;
                    for (int tk = 0; tk < kMidFrames; ++tk) {
                        const float* kVec = buf3D.data() + static_cast<size_t>(tk) * (3 * kDim) + kDim + hOff;
                        __m256 s0 = _mm256_mul_ps(_mm256_loadu_ps(q), _mm256_loadu_ps(kVec));
                        __m256 s1 = _mm256_mul_ps(_mm256_loadu_ps(q + 8), _mm256_loadu_ps(kVec + 8));
                        __m256 s2 = _mm256_mul_ps(_mm256_loadu_ps(q + 16), _mm256_loadu_ps(kVec + 16));
                        __m256 s3 = _mm256_mul_ps(_mm256_loadu_ps(q + 24), _mm256_loadu_ps(kVec + 24));
                        __m256 sum = _mm256_add_ps(_mm256_add_ps(s0, s1), _mm256_add_ps(s2, s3));
                        float dot = HSum256(sum) * kScale;
                        attnScores[tk] = dot;
                        if (dot > maxS) maxS = dot;
                    }
                    float sumExp = 0.0f;
                    for (int tk = 0; tk < kMidFrames; ++tk) {
                        float e = std::exp(attnScores[tk] - maxS);
                        attnScores[tk] = e;
                        sumExp += e;
                    }
                    const float invSum = 1.0f / sumExp;
                    float* dst = bufH.data() + static_cast<size_t>(tq) * kDim + hOff;
                    __m256 a0 = _mm256_setzero_ps();
                    __m256 a1 = _mm256_setzero_ps();
                    __m256 a2 = _mm256_setzero_ps();
                    __m256 a3 = _mm256_setzero_ps();
                    for (int tk = 0; tk < kMidFrames; ++tk) {
                        const __m256 wv = _mm256_set1_ps(attnScores[tk] * invSum);
                        const float* vVec = buf3D.data() + static_cast<size_t>(tk) * (3 * kDim) + 2 * kDim + hOff;
                        a0 = _mm256_fmadd_ps(wv, _mm256_loadu_ps(vVec), a0);
                        a1 = _mm256_fmadd_ps(wv, _mm256_loadu_ps(vVec + 8), a1);
                        a2 = _mm256_fmadd_ps(wv, _mm256_loadu_ps(vVec + 16), a2);
                        a3 = _mm256_fmadd_ps(wv, _mm256_loadu_ps(vVec + 24), a3);
                    }
                    _mm256_storeu_ps(dst, a0);
                    _mm256_storeu_ps(dst + 8, a1);
                    _mm256_storeu_ps(dst + 16, a2);
                    _mm256_storeu_ps(dst + 24, a3);
                }
            }
            Linear(bufH.data(), kMidFrames, kDim, kDim, blk.outW.data(), blk.outB.data(), bufOut.data());
            for (size_t i = 0; i < x.size(); ++i) x[i] += bufOut[i];

            // 4c. FFN: x += ff2(SiLU(ff0(n3(x))))
            LayerNorm(x.data(), kMidFrames, kDim, blk.n3W.data(), blk.n3B.data(), bufNorm.data());
            Linear(bufNorm.data(), kMidFrames, kDim, 3 * kDim, blk.ff0W.data(), blk.ff0B.data(), buf3D.data());
            for (float& v : buf3D) v = SiLU(v);
            Linear(buf3D.data(), kMidFrames, 3 * kDim, kDim, blk.ff2W.data(), blk.ff2B.data(), bufOut.data());
            for (size_t i = 0; i < x.size(); ++i) x[i] += bufOut[i];
        }

        // 5. Final LayerNorm + BothHeads -> [1000, 128]
        LayerNorm(x.data(), kMidFrames, kDim, normW_.data(), normB_.data(), bufNorm.data());
        std::vector<float> rawOut(static_cast<size_t>(kMidFrames) * (2 * kBothWidth));
        Linear(bufNorm.data(), kMidFrames, kDim, 2 * kBothWidth, bothW_.data(), bothB_.data(), rawOut.data());

        // rawOut 视图为 [1000, 188]：前 127 列为 IPA logits，后 61 列为 phone logits
        for (int t = 0; t < kOutFrames; ++t) {
            const float* src = rawOut.data() + static_cast<size_t>(t) * kBothWidth;
            float* dst = out + static_cast<size_t>(t) * kOutCols;
            std::memcpy(dst, src, kSymbols * sizeof(float));
            const float silenceLogit = src[kSymbols];
            float sumE = 0.0f;
            for (int p = 1; p < kPhones - 1; ++p) {
                float diff = src[kSymbols + p] - silenceLogit;
                if (diff < -30.0f) diff = -30.0f;
                else if (diff > 30.0f) diff = 30.0f;
                sumE += std::exp(diff);
            }
            dst[kSymbols] = std::log((std::max)(sumE, 1e-30f));
        }
    }

private:
    struct BlockWeights {
        std::vector<float> n1W, n1B, n2W, n2B, n3W, n3B;
        std::vector<float> preW, preB, dwW, dwB, postW, postB;
        std::vector<float> qkvW, qkvB, outW, outB, ff0W, ff0B, ff2W, ff2B;
    };

    static inline float SiLU(float v) { return v / (1.0f + std::exp(-v)); }

    static inline void LayerNorm(const float* x, int T, int D, const float* w, const float* b, float* y) {
        const float invD = 1.0f / static_cast<float>(D);
        for (int t = 0; t < T; ++t) {
            const float* xr = x + static_cast<size_t>(t) * D;
            float* yr = y + static_cast<size_t>(t) * D;
            float mean = 0.0f;
            for (int d = 0; d < D; ++d) mean += xr[d];
            mean *= invD;
            float var = 0.0f;
            for (int d = 0; d < D; ++d) {
                float c = xr[d] - mean;
                var += c * c;
            }
            const float invStd = 1.0f / std::sqrt(var * invD + 1e-5f);
            for (int d = 0; d < D; ++d) {
                yr[d] = (xr[d] - mean) * invStd * w[d] + b[d];
            }
        }
    }

    static inline float HSum256(__m256 v) {
        __m128 lo = _mm256_castps256_ps128(v);
        __m128 hi = _mm256_extractf128_ps(v, 1);
        __m128 s = _mm_add_ps(lo, hi);
        s = _mm_add_ps(s, _mm_movehl_ps(s, s));
        s = _mm_add_ss(s, _mm_shuffle_ps(s, s, 1));
        return _mm_cvtss_f32(s);
    }

    static inline void Linear(const float* x, int T, int inF, int outF,
                              const float* w, const float* b, float* y) {
        // 4-row T x 4-row outF register-blocked AVX2 FMA GEMM (inF 为 128 的倍数)
        int t = 0;
        for (; t + 3 < T; t += 4) {
            const float* x0 = x + static_cast<size_t>(t + 0) * inF;
            const float* x1 = x + static_cast<size_t>(t + 1) * inF;
            const float* x2 = x + static_cast<size_t>(t + 2) * inF;
            const float* x3 = x + static_cast<size_t>(t + 3) * inF;
            float* y0 = y + static_cast<size_t>(t + 0) * outF;
            float* y1 = y + static_cast<size_t>(t + 1) * outF;
            float* y2 = y + static_cast<size_t>(t + 2) * outF;
            float* y3 = y + static_cast<size_t>(t + 3) * outF;
            for (int o = 0; o < outF; ++o) {
                const float* wr = w + static_cast<size_t>(o) * inF;
                __m256 a0 = _mm256_setzero_ps();
                __m256 a1 = _mm256_setzero_ps();
                __m256 a2 = _mm256_setzero_ps();
                __m256 a3 = _mm256_setzero_ps();
                for (int i = 0; i < inF; i += 8) {
                    __m256 wv = _mm256_loadu_ps(wr + i);
                    a0 = _mm256_fmadd_ps(_mm256_loadu_ps(x0 + i), wv, a0);
                    a1 = _mm256_fmadd_ps(_mm256_loadu_ps(x1 + i), wv, a1);
                    a2 = _mm256_fmadd_ps(_mm256_loadu_ps(x2 + i), wv, a2);
                    a3 = _mm256_fmadd_ps(_mm256_loadu_ps(x3 + i), wv, a3);
                }
                const float bv = b[o];
                y0[o] = bv + HSum256(a0);
                y1[o] = bv + HSum256(a1);
                y2[o] = bv + HSum256(a2);
                y3[o] = bv + HSum256(a3);
            }
        }
        for (; t < T; ++t) {
            const float* xr = x + static_cast<size_t>(t) * inF;
            float* yr = y + static_cast<size_t>(t) * outF;
            for (int o = 0; o < outF; ++o) {
                const float* wr = w + static_cast<size_t>(o) * inF;
                __m256 acc = _mm256_setzero_ps();
                for (int i = 0; i < inF; i += 8) {
                    acc = _mm256_fmadd_ps(_mm256_loadu_ps(xr + i), _mm256_loadu_ps(wr + i), acc);
                }
                yr[o] = b[o] + HSum256(acc);
            }
        }
    }

    static uint16_t ReadU16(const std::vector<uint8_t>& b, size_t off) {
        uint16_t v = 0; std::memcpy(&v, b.data() + off, 2); return v;
    }
    static uint32_t ReadU32(const std::vector<uint8_t>& b, size_t off) {
        uint32_t v = 0; std::memcpy(&v, b.data() + off, 4); return v;
    }
    static int32_t ReadI32(const std::vector<uint8_t>& b, size_t off) {
        int32_t v = 0; std::memcpy(&v, b.data() + off, 4); return v;
    }
    static uint64_t ReadU64(const std::vector<uint8_t>& b, size_t off) {
        uint64_t v = 0; std::memcpy(&v, b.data() + off, 8); return v;
    }
    static uint32_t FbField(const std::vector<uint8_t>& b, uint32_t tbl, uint32_t idx) {
        const uint32_t vt = tbl - static_cast<uint32_t>(ReadI32(b, tbl));
        if (vt + 4 + 2 * idx >= b.size()) return 0;
        if (4 + 2 * idx >= ReadU16(b, vt)) return 0;
        const uint16_t off = ReadU16(b, vt + 4 + 2 * idx);
        return off ? (tbl + off) : 0;
    }

    static bool ReadWholeFile(const std::wstring& path, std::vector<uint8_t>& out) {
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

    bool loaded_ = false;
    std::vector<float> stem0W_, stem0B_, stem2W_, stem2B_, stem3W_, stem3B_;
    std::vector<BlockWeights> blocks_;
    std::vector<float> normW_, normB_;
    std::vector<float> bothW_, bothB_;
};

}  // namespace aligner
