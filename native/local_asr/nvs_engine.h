#pragma once
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <immintrin.h>

#include "../audio_decoder.h"
#include "../nla_aligner/vocalsep/neri_vocalsep_stft.h"

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <functional>
#include <mutex>
#include <string>
#include <unordered_map>
#include <vector>

namespace lyricforge::local_asr {

inline std::string NormalizeNvsModelName(const std::string& raw) {
    if (raw == "nvs-p-v5" || raw == "nvs_p_v5" ||
        raw == "nvs-p-v1" || raw == "nvs_p_v1" ||
        raw == "nvs-p-v5-f16") {
        return "nvs-p-v5";
    }
    return "nvs-m-v1";
}

// ── 通用数学与 AVX2/FMA 算子 ─────────────────────────────────────────────────
namespace nvs_math {

inline float HalfToFloat(uint16_t h) {
    uint32_t sign = static_cast<uint32_t>(h & 0x8000u) << 16;
    uint32_t exp = (h >> 10) & 0x1Fu;
    uint32_t mant = h & 0x03FFu;
    uint32_t fBits = 0;
    if (exp == 0) {
        if (mant == 0) {
            fBits = sign;
        } else {
            // 次正规半精度转正规单精度
            exp = 1;
            while ((mant & 0x0400u) == 0) {
                mant <<= 1;
                --exp;
            }
            mant &= 0x03FFu;
            fBits = sign | ((exp + (127 - 15)) << 23) | (mant << 13);
        }
    } else if (exp == 0x1Fu) {
        fBits = sign | 0x7F800000u | (mant << 13);
    } else {
        fBits = sign | ((exp + (127 - 15)) << 23) | (mant << 13);
    }
    float out = 0.0f;
    std::memcpy(&out, &fBits, sizeof(out));
    return out;
}

inline float HSum256(__m256 v) {
    __m128 lo = _mm256_castps256_ps128(v);
    __m128 hi = _mm256_extractf128_ps(v, 1);
    __m128 s = _mm_add_ps(lo, hi);
    s = _mm_add_ps(s, _mm_movehl_ps(s, s));
    s = _mm_add_ss(s, _mm_shuffle_ps(s, s, 1));
    return _mm_cvtss_f32(s);
}

inline float DotF32(const float* a, const float* b, int n) {
    __m256 acc = _mm256_setzero_ps();
    int i = 0;
    for (; i + 7 < n; i += 8) {
        acc = _mm256_fmadd_ps(_mm256_loadu_ps(a + i), _mm256_loadu_ps(b + i), acc);
    }
    float sum = HSum256(acc);
    for (; i < n; ++i) sum += a[i] * b[i];
    return sum;
}

// y[T, outF] = x[T, inF] @ w[outF, inF]^T + b[outF] (b 可为 nullptr)
inline void LinearF32(const float* x, int T, int inF, int outF,
                      const float* w, const float* b, float* y) {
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
            int i = 0;
            for (; i + 7 < inF; i += 8) {
                __m256 wv = _mm256_loadu_ps(wr + i);
                a0 = _mm256_fmadd_ps(_mm256_loadu_ps(x0 + i), wv, a0);
                a1 = _mm256_fmadd_ps(_mm256_loadu_ps(x1 + i), wv, a1);
                a2 = _mm256_fmadd_ps(_mm256_loadu_ps(x2 + i), wv, a2);
                a3 = _mm256_fmadd_ps(_mm256_loadu_ps(x3 + i), wv, a3);
            }
            float s0 = HSum256(a0), s1 = HSum256(a1), s2 = HSum256(a2), s3 = HSum256(a3);
            for (; i < inF; ++i) {
                const float wi = wr[i];
                s0 += x0[i] * wi;
                s1 += x1[i] * wi;
                s2 += x2[i] * wi;
                s3 += x3[i] * wi;
            }
            const float bv = b ? b[o] : 0.0f;
            y0[o] = bv + s0;
            y1[o] = bv + s1;
            y2[o] = bv + s2;
            y3[o] = bv + s3;
        }
    }
    for (; t < T; ++t) {
        const float* xr = x + static_cast<size_t>(t) * inF;
        float* yr = y + static_cast<size_t>(t) * outF;
        for (int o = 0; o < outF; ++o) {
            const float* wr = w + static_cast<size_t>(o) * inF;
            yr[o] = (b ? b[o] : 0.0f) + DotF32(xr, wr, inF);
        }
    }
}

// 半精度权重在线解包到一行 F32 缓冲后再做 4-row AVX2 FMA GEMM（兼顾内存与吞吐）
inline void LinearF16(const float* x, int T, int inF, int outF,
                      const uint16_t* w16, const float* b, float* y,
                      std::vector<float>& rowScratch) {
    if (static_cast<int>(rowScratch.size()) < inF) rowScratch.resize(static_cast<size_t>(inF));
    float* wr = rowScratch.data();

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
            const uint16_t* w16r = w16 + static_cast<size_t>(o) * inF;
            for (int i = 0; i < inF; ++i) wr[i] = HalfToFloat(w16r[i]);
            __m256 a0 = _mm256_setzero_ps();
            __m256 a1 = _mm256_setzero_ps();
            __m256 a2 = _mm256_setzero_ps();
            __m256 a3 = _mm256_setzero_ps();
            int i = 0;
            for (; i + 7 < inF; i += 8) {
                __m256 wv = _mm256_loadu_ps(wr + i);
                a0 = _mm256_fmadd_ps(_mm256_loadu_ps(x0 + i), wv, a0);
                a1 = _mm256_fmadd_ps(_mm256_loadu_ps(x1 + i), wv, a1);
                a2 = _mm256_fmadd_ps(_mm256_loadu_ps(x2 + i), wv, a2);
                a3 = _mm256_fmadd_ps(_mm256_loadu_ps(x3 + i), wv, a3);
            }
            float s0 = HSum256(a0), s1 = HSum256(a1), s2 = HSum256(a2), s3 = HSum256(a3);
            for (; i < inF; ++i) {
                const float wi = wr[i];
                s0 += x0[i] * wi;
                s1 += x1[i] * wi;
                s2 += x2[i] * wi;
                s3 += x3[i] * wi;
            }
            const float bv = b ? b[o] : 0.0f;
            y0[o] = bv + s0;
            y1[o] = bv + s1;
            y2[o] = bv + s2;
            y3[o] = bv + s3;
        }
    }
    for (; t < T; ++t) {
        const float* xr = x + static_cast<size_t>(t) * inF;
        float* yr = y + static_cast<size_t>(t) * outF;
        for (int o = 0; o < outF; ++o) {
            const uint16_t* w16r = w16 + static_cast<size_t>(o) * inF;
            for (int i = 0; i < inF; ++i) wr[i] = HalfToFloat(w16r[i]);
            yr[o] = (b ? b[o] : 0.0f) + DotF32(xr, wr, inF);
        }
    }
}

inline float GeluExact(float v) {
    return 0.5f * v * (1.0f + std::erff(v * 0.7071067811865475f));
}

inline void LayerNorm(const float* x, int N, int D, const float* w, const float* b, float eps, float* y) {
    const float invD = 1.0f / static_cast<float>(D);
    for (int n = 0; n < N; ++n) {
        const float* xr = x + static_cast<size_t>(n) * D;
        float* yr = y + static_cast<size_t>(n) * D;
        float mean = 0.0f;
        for (int d = 0; d < D; ++d) mean += xr[d];
        mean *= invD;
        float var = 0.0f;
        for (int d = 0; d < D; ++d) {
            float c = xr[d] - mean;
            var += c * c;
        }
        const float invStd = 1.0f / std::sqrt(var * invD + eps);
        for (int d = 0; d < D; ++d) {
            yr[d] = (xr[d] - mean) * invStd * w[d] + b[d];
        }
    }
}

inline void RmsNorm(const float* x, int N, int D, const float* g, float eps, float* y) {
    const double invD = 1.0 / static_cast<double>(D);
    for (int n = 0; n < N; ++n) {
        const float* xr = x + static_cast<size_t>(n) * D;
        float* yr = y + static_cast<size_t>(n) * D;
        double sumSq = 0.0;
        for (int d = 0; d < D; ++d) sumSq += static_cast<double>(xr[d]) * xr[d];
        const float invRms = static_cast<float>(1.0 / std::sqrt(sumSq * invD + static_cast<double>(eps)));
        for (int d = 0; d < D; ++d) yr[d] = xr[d] * invRms * g[d];
    }
}

}  // namespace nvs_math

// ── 模型 A：标准档 nvs-m-v1 (BandSplitUNet, ExecuTorch ET12 .pte, 189 segs) ──
class NvsModelM {
public:
    static constexpr int kBins = 2048;
    static constexpr int kFrames = 256;
    static constexpr int kBands = 84;
    static constexpr int kMidBands = 42;
    static constexpr int kMidFrames = 128;
    static constexpr int kC1 = 64;
    static constexpr int kC2 = 128;
    static constexpr int kC3 = 192;
    static constexpr int kDual = 5;
    static constexpr int kHeads = 4;
    static constexpr int kHeadDim = 48;
    static constexpr int kHalfDim = 24;

    bool IsLoaded() const { return loaded_; }
    void Unload() {
        loaded_ = false;
        for (auto& g : groups_) {
            g.projW.clear(); g.projB.clear();
            g.fc1W.clear(); g.fc1B.clear();
            g.fc2W.clear(); g.fc2B.clear();
        }
        enc1_.clear(); enc2_.clear(); dec2_.clear(); dec1_.clear();
        down1W_.clear(); down1B_.clear(); down2W_.clear(); down2B_.clear();
        up2W_.clear(); up2B_.clear(); fuse2W_.clear(); fuse2B_.clear();
        up1W_.clear(); up1B_.clear(); fuse1W_.clear(); fuse1B_.clear();
        dual_.clear();
        timeCos_.clear(); timeSin_.clear();
        bandCos_.clear(); bandSin_.clear();
    }

    bool Load(const std::wstring& ptePath, std::string& errOut) {
        Unload();
        std::vector<uint8_t> buf;
        if (!ReadWholeFile(ptePath, buf, 96ULL * 1024ULL * 1024ULL)) {
            errOut = "无法读取 nvs-m-v1.pte 模型文件";
            return false;
        }
        if (buf.size() < 64 || std::memcmp(buf.data() + 4, "ET12", 4) != 0 ||
            std::memcmp(buf.data() + 8, "eh00", 4) != 0) {
            errOut = "无效的 nvs-m-v1.pte 文件头";
            return false;
        }

        const uint64_t segBase = ReadU64(buf, 24);
        const uint32_t root = ReadU32(buf, 0);
        if (root >= buf.size()) { errOut = "ET12 FlatBuffer 根偏移越界"; return false; }

        const uint32_t segField = FbField(buf, root, 4);
        if (!segField) { errOut = "缺少 segments 表"; return false; }
        const uint32_t segVec = segField + ReadU32(buf, segField);
        const uint32_t segCount = ReadU32(buf, segVec);
        if (segCount != 189) {
            errOut = "不支持的 nvs-m-v1 段数量: " + std::to_string(segCount) + " (期望 189)";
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

        const uint8_t* s0Ptr = nullptr;
        size_t s0Sz = 0;
        if (!getSeg(0, s0Ptr, s0Sz)) { errOut = "读取 nvs-m-v1 segment[0] 失败"; return false; }

        const uint32_t csField = FbField(buf, root, 5);
        if (!csField) { errOut = "缺少 constant_segment"; return false; }
        const uint32_t csTbl = csField + ReadU32(buf, csField);
        const uint32_t offField = FbField(buf, csTbl, 1);
        if (!offField) { errOut = "缺少 constant_segment offsets"; return false; }
        const uint32_t offVec = offField + ReadU32(buf, offField);
        const uint32_t offCnt = ReadU32(buf, offVec);
        if (offCnt < 48) { errOut = "nvs-m-v1 常量数不足"; return false; }

        auto copyConstF32 = [&](uint32_t cIdx, size_t expectedCount, std::vector<float>& dst) -> bool {
            const uint64_t o = ReadU64(buf, offVec + 4 + 8 * cIdx);
            if (o + expectedCount * sizeof(float) > s0Sz) return false;
            dst.resize(expectedCount);
            std::memcpy(dst.data(), s0Ptr + o, expectedCount * sizeof(float));
            return true;
        };

        static const int kBandStarts[6] = {0, 96, 224, 480, 992, 1504};
        static const int kBandCounts[6] = {24, 16, 16, 16, 8, 4};
        static const int kBandWidths[6] = {4, 8, 16, 32, 64, 136};

        for (int g = 0; g < 6; ++g) {
            auto& grp = groups_[g];
            grp.startBin = kBandStarts[g];
            grp.count = kBandCounts[g];
            grp.width = kBandWidths[g];
            grp.hidden = (std::max)(64, (std::min)(192, 4 * grp.width));

            const size_t inPerGrp = static_cast<size_t>(4) * grp.width;
            const size_t projWCount = static_cast<size_t>(grp.count) * kC1 * inPerGrp;
            const size_t projBCount = static_cast<size_t>(grp.count) * kC1;
            if (!copyF32(2 + 2 * g, projWCount, grp.projW) ||
                !copyF32(3 + 2 * g, projBCount, grp.projB)) {
                errOut = "读取 nvs-m-v1 BandSplit 权重失败";
                return false;
            }

            const size_t fc1WCount = static_cast<size_t>(grp.count) * grp.hidden * kC1;
            const size_t fc1BCount = static_cast<size_t>(grp.count) * grp.hidden;
            const size_t fc2WCount = static_cast<size_t>(grp.count) * inPerGrp * grp.hidden;
            const size_t fc2BCount = static_cast<size_t>(grp.count) * inPerGrp;
            if (!copyF32(165 + 4 * g, fc1WCount, grp.fc1W) ||
                !copyF32(166 + 4 * g, fc1BCount, grp.fc1B) ||
                !copyF32(167 + 4 * g, fc2WCount, grp.fc2W) ||
                !copyF32(168 + 4 * g, fc2BCount, grp.fc2B)) {
                errOut = "读取 nvs-m-v1 MaskHead 权重失败";
                return false;
            }
        }

        auto loadConvBlocks = [&](uint32_t baseSeg, int count, int C, std::vector<ConvBlockWeights>& dst) -> bool {
            dst.resize(static_cast<size_t>(count));
            for (int i = 0; i < count; ++i) {
                uint32_t s = baseSeg + static_cast<uint32_t>(i) * 6;
                auto& cb = dst[static_cast<size_t>(i)];
                if (!copyF32(s + 0, static_cast<size_t>(9) * C, cb.dwW) ||
                    !copyF32(s + 1, static_cast<size_t>(C), cb.dwB) ||
                    !copyF32(s + 2, static_cast<size_t>(3) * C * C, cb.pw1W) ||
                    !copyF32(s + 3, static_cast<size_t>(3) * C, cb.pw1B) ||
                    !copyF32(s + 4, static_cast<size_t>(3) * C * C, cb.pw2W) ||
                    !copyF32(s + 5, static_cast<size_t>(C), cb.pw2B)) {
                    return false;
                }
            }
            return true;
        };

        if (!loadConvBlocks(14, 2, kC1, enc1_) ||
            !copyF32(26, static_cast<size_t>(kC2) * 4 * kC1, down1W_) ||
            !copyF32(27, kC2, down1B_) ||
            !loadConvBlocks(28, 2, kC2, enc2_) ||
            !copyF32(40, static_cast<size_t>(kC3) * kC2, down2W_) ||
            !copyF32(41, kC3, down2B_)) {
            errOut = "读取 nvs-m-v1 编码器权重失败";
            return false;
        }

        dual_.resize(kDual * 2);
        for (int i = 0; i < kDual * 2; ++i) {
            auto& tb = dual_[static_cast<size_t>(i)];
            uint32_t cBase = 1 + static_cast<uint32_t>(i) * 4;
            uint32_t sBase = 43 + static_cast<uint32_t>(i) * 9;
            if (!copyConstF32(cBase + 0, kC3, tb.n1W) ||
                !copyConstF32(cBase + 1, kC3, tb.n1B) ||
                !copyConstF32(cBase + 2, kC3, tb.n2W) ||
                !copyConstF32(cBase + 3, kC3, tb.n2B) ||
                !copyF32(sBase + 0, static_cast<size_t>(kC3) * kC3, tb.qW) ||
                !copyF32(sBase + 1, static_cast<size_t>(kC3) * kC3, tb.kW) ||
                !copyF32(sBase + 2, static_cast<size_t>(kC3) * kC3, tb.vW) ||
                !copyF32(sBase + 3, static_cast<size_t>(kC3) * kC3, tb.outW) ||
                !copyF32(sBase + 4, kC3, tb.outB) ||
                !copyF32(sBase + 5, static_cast<size_t>(3) * kC3 * kC3, tb.fc1W) ||
                !copyF32(sBase + 6, static_cast<size_t>(3) * kC3, tb.fc1B) ||
                !copyF32(sBase + 7, static_cast<size_t>(3) * kC3 * kC3, tb.fc2W) ||
                !copyF32(sBase + 8, kC3, tb.fc2B)) {
                errOut = "读取 nvs-m-v1 Transformer 权重失败";
                return false;
            }
        }

        if (!copyConstF32(42, static_cast<size_t>(kMidFrames) * kHalfDim, timeCos_) ||
            !copyConstF32(43, static_cast<size_t>(kMidFrames) * kHalfDim, timeSin_) ||
            !copyConstF32(44, static_cast<size_t>(kMidBands) * kHalfDim, bandCos_) ||
            !copyConstF32(45, static_cast<size_t>(kMidBands) * kHalfDim, bandSin_)) {
            errOut = "读取 nvs-m-v1 RoPE 表失败";
            return false;
        }

        std::vector<float> tmpEps, tmpScale;
        if (copyConstF32(46, 1, tmpEps) && tmpEps[0] > 0.0f) lnEps_ = tmpEps[0];
        if (copyConstF32(47, 1, tmpScale) && tmpScale[0] > 0.0f) attnScale_ = tmpScale[0];

        if (!copyF32(133, static_cast<size_t>(kC2) * kC3, up2W_) ||
            !copyF32(134, kC2, up2B_) ||
            !copyF32(135, static_cast<size_t>(kC2) * (2 * kC2), fuse2W_) ||
            !copyF32(136, kC2, fuse2B_) ||
            !loadConvBlocks(137, 2, kC2, dec2_) ||
            !copyF32(149, static_cast<size_t>(kC1) * 4 * kC2, up1W_) ||
            !copyF32(150, kC1, up1B_) ||
            !copyF32(151, static_cast<size_t>(kC1) * (2 * kC1), fuse1W_) ||
            !copyF32(152, kC1, fuse1B_) ||
            !loadConvBlocks(153, 2, kC1, dec1_)) {
            errOut = "读取 nvs-m-v1 解码器权重失败";
            return false;
        }

        loaded_ = true;
        return true;
    }

    // specIn/specOut: [4, 2048, 256] (plane-major: L_re, R_re, L_im, R_im)
    void InferWindow(const float* specIn, float* specOut) const {
        if (!loaded_) return;

        // 1. BandSplit: [4, 2048, 256] -> e1 [84, 256, 64]
        std::vector<float> e1(static_cast<size_t>(kBands) * kFrames * kC1, 0.0f);
        std::vector<float> bandInBuf;
        int kCur = 0;
        for (int g = 0; g < 6; ++g) {
            const auto& grp = groups_[g];
            const int inDim = 4 * grp.width;
            bandInBuf.resize(static_cast<size_t>(kFrames) * inDim);
            for (int bi = 0; bi < grp.count; ++bi) {
                const int binStart = grp.startBin + bi * grp.width;
                for (int t = 0; t < kFrames; ++t) {
                    float* dst = bandInBuf.data() + static_cast<size_t>(t) * inDim;
                    for (int c = 0; c < 4; ++c) {
                        const float* srcPlane = specIn + static_cast<size_t>(c) * kBins * kFrames;
                        for (int w = 0; w < grp.width; ++w) {
                            dst[c * grp.width + w] = srcPlane[static_cast<size_t>(binStart + w) * kFrames + t];
                        }
                    }
                }
                const float* pw = grp.projW.data() + static_cast<size_t>(bi) * kC1 * inDim;
                const float* pb = grp.projB.data() + static_cast<size_t>(bi) * kC1;
                float* outBand = e1.data() + static_cast<size_t>(kCur + bi) * kFrames * kC1;
                nvs_math::LinearF32(bandInBuf.data(), kFrames, inDim, kC1, pw, pb, outBand);
            }
            kCur += grp.count;
        }

        // 2. enc1: [84, 256, 64]
        for (const auto& cb : enc1_) RunConvBlock(e1.data(), kBands, kFrames, kC1, cb);

        // 3. down1: Conv2d(64 -> 128, k=2x2, s=2x2) -> [42, 128, 128]
        std::vector<float> e2In(static_cast<size_t>(kMidBands) * kMidFrames * (4 * kC1));
        for (int bo = 0; bo < kMidBands; ++bo) {
            for (int to = 0; to < kMidFrames; ++to) {
                float* dst = e2In.data() + (static_cast<size_t>(bo) * kMidFrames + to) * (4 * kC1);
                for (int kh = 0; kh < 2; ++kh) {
                    for (int kw = 0; kw < 2; ++kw) {
                        const float* src = e1.data() + (static_cast<size_t>(2 * bo + kh) * kFrames + (2 * to + kw)) * kC1;
                        std::memcpy(dst + (kh * 2 + kw) * kC1, src, kC1 * sizeof(float));
                    }
                }
            }
        }
        std::vector<float> e2(static_cast<size_t>(kMidBands) * kMidFrames * kC2);
        nvs_math::LinearF32(e2In.data(), kMidBands * kMidFrames, 4 * kC1, kC2,
                            down1W_.data(), down1B_.data(), e2.data());
        e2In.clear();

        // 4. enc2: [42, 128, 128]
        for (const auto& cb : enc2_) RunConvBlock(e2.data(), kMidBands, kMidFrames, kC2, cb);

        // 5. down2: [42, 128, 128] -> [42, 128, 192]
        std::vector<float> z(static_cast<size_t>(kMidBands) * kMidFrames * kC3);
        nvs_math::LinearF32(e2.data(), kMidBands * kMidFrames, kC2, kC3,
                            down2W_.data(), down2B_.data(), z.data());

        // 6. DualPath Transformer (5 blocks: time + band)
        std::vector<float> zTrans(z.size());
        for (int d = 0; d < kDual; ++d) {
            RunTransformerSeq(z.data(), kMidBands, kMidFrames, dual_[2 * d + 0],
                              timeCos_.data(), timeSin_.data());
            TransposeBtc(z.data(), kMidBands, kMidFrames, kC3, zTrans.data());
            RunTransformerSeq(zTrans.data(), kMidFrames, kMidBands, dual_[2 * d + 1],
                              bandCos_.data(), bandSin_.data());
            TransposeBtc(zTrans.data(), kMidFrames, kMidBands, kC3, z.data());
        }
        zTrans.clear();

        // 7. up2 + concat skip2 + fuse2 + dec2
        std::vector<float> up2(static_cast<size_t>(kMidBands) * kMidFrames * kC2);
        nvs_math::LinearF32(z.data(), kMidBands * kMidFrames, kC3, kC2,
                            up2W_.data(), up2B_.data(), up2.data());
        z.clear();

        std::vector<float> cat2(static_cast<size_t>(kMidBands) * kMidFrames * (2 * kC2));
        for (int i = 0; i < kMidBands * kMidFrames; ++i) {
            float* dst = cat2.data() + static_cast<size_t>(i) * (2 * kC2);
            std::memcpy(dst, up2.data() + static_cast<size_t>(i) * kC2, kC2 * sizeof(float));
            std::memcpy(dst + kC2, e2.data() + static_cast<size_t>(i) * kC2, kC2 * sizeof(float));
        }
        e2.clear();
        up2.clear();

        std::vector<float> d2(static_cast<size_t>(kMidBands) * kMidFrames * kC2);
        nvs_math::LinearF32(cat2.data(), kMidBands * kMidFrames, 2 * kC2, kC2,
                            fuse2W_.data(), fuse2B_.data(), d2.data());
        cat2.clear();
        for (const auto& cb : dec2_) RunConvBlock(d2.data(), kMidBands, kMidFrames, kC2, cb);

        // 8. up1: ConvTranspose2d(128 -> 64, k=2x2, s=2x2), weight [64, 2, 2, 128]
        std::vector<float> up1(static_cast<size_t>(kBands) * kFrames * kC1);
        std::vector<float> up1SubW(static_cast<size_t>(kC1) * kC2);
        std::vector<float> up1SubOut(static_cast<size_t>(kMidBands) * kMidFrames * kC1);
        for (int kh = 0; kh < 2; ++kh) {
            for (int kw = 0; kw < 2; ++kw) {
                for (int o = 0; o < kC1; ++o) {
                    const float* srcW = up1W_.data() + ((static_cast<size_t>(o) * 2 + kh) * 2 + kw) * kC2;
                    std::memcpy(up1SubW.data() + static_cast<size_t>(o) * kC2, srcW, kC2 * sizeof(float));
                }
                nvs_math::LinearF32(d2.data(), kMidBands * kMidFrames, kC2, kC1,
                                    up1SubW.data(), up1B_.data(), up1SubOut.data());
                for (int bo = 0; bo < kMidBands; ++bo) {
                    for (int to = 0; to < kMidFrames; ++to) {
                        const float* src = up1SubOut.data() + (static_cast<size_t>(bo) * kMidFrames + to) * kC1;
                        float* dst = up1.data() + (static_cast<size_t>(2 * bo + kh) * kFrames + (2 * to + kw)) * kC1;
                        std::memcpy(dst, src, kC1 * sizeof(float));
                    }
                }
            }
        }
        d2.clear();

        // 9. concat skip1 + fuse1 + dec1
        std::vector<float> cat1(static_cast<size_t>(kBands) * kFrames * (2 * kC1));
        for (int i = 0; i < kBands * kFrames; ++i) {
            float* dst = cat1.data() + static_cast<size_t>(i) * (2 * kC1);
            std::memcpy(dst, up1.data() + static_cast<size_t>(i) * kC1, kC1 * sizeof(float));
            std::memcpy(dst + kC1, e1.data() + static_cast<size_t>(i) * kC1, kC1 * sizeof(float));
        }
        e1.clear();
        up1.clear();

        std::vector<float> d1(static_cast<size_t>(kBands) * kFrames * kC1);
        nvs_math::LinearF32(cat1.data(), kBands * kFrames, 2 * kC1, kC1,
                            fuse1W_.data(), fuse1B_.data(), d1.data());
        cat1.clear();
        for (const auto& cb : dec1_) RunConvBlock(d1.data(), kBands, kFrames, kC1, cb);

        // 10. MaskHead + Complex Mask Apply -> specOut [4, 2048, 256]
        const size_t planeSize = static_cast<size_t>(kBins) * kFrames;
        std::vector<float> hidBuf;
        std::vector<float> maskBuf;
        kCur = 0;
        for (int g = 0; g < 6; ++g) {
            const auto& grp = groups_[g];
            const int outDim = 4 * grp.width;
            hidBuf.resize(static_cast<size_t>(kFrames) * grp.hidden);
            maskBuf.resize(static_cast<size_t>(kFrames) * outDim);
            for (int bi = 0; bi < grp.count; ++bi) {
                const float* bandFeat = d1.data() + static_cast<size_t>(kCur + bi) * kFrames * kC1;
                const float* w1 = grp.fc1W.data() + static_cast<size_t>(bi) * grp.hidden * kC1;
                const float* b1 = grp.fc1B.data() + static_cast<size_t>(bi) * grp.hidden;
                nvs_math::LinearF32(bandFeat, kFrames, kC1, grp.hidden, w1, b1, hidBuf.data());
                for (float& v : hidBuf) v = nvs_math::GeluExact(v);

                const float* w2 = grp.fc2W.data() + static_cast<size_t>(bi) * outDim * grp.hidden;
                const float* b2 = grp.fc2B.data() + static_cast<size_t>(bi) * outDim;
                nvs_math::LinearF32(hidBuf.data(), kFrames, grp.hidden, outDim, w2, b2, maskBuf.data());

                const int binStart = grp.startBin + bi * grp.width;
                for (int t = 0; t < kFrames; ++t) {
                    const float* m = maskBuf.data() + static_cast<size_t>(t) * outDim;
                    for (int s = 0; s < 2; ++s) {
                        for (int w = 0; w < grp.width; ++w) {
                            const size_t idx = static_cast<size_t>(binStart + w) * kFrames + t;
                            const float mr = m[s * grp.width + w];
                            const float mi = m[(s + 2) * grp.width + w];
                            const float xr = specIn[s * planeSize + idx];
                            const float xi = specIn[(s + 2) * planeSize + idx];
                            specOut[s * planeSize + idx] = mr * xr - mi * xi;
                            specOut[(s + 2) * planeSize + idx] = mr * xi + mi * xr;
                        }
                    }
                }
            }
            kCur += grp.count;
        }
    }

private:
    struct BandGroupMeta {
        int startBin = 0;
        int count = 0;
        int width = 0;
        int hidden = 0;
        std::vector<float> projW, projB;
        std::vector<float> fc1W, fc1B, fc2W, fc2B;
    };
    struct ConvBlockWeights {
        std::vector<float> dwW, dwB, pw1W, pw1B, pw2W, pw2B;
    };
    struct TransformerWeights {
        std::vector<float> n1W, n1B, n2W, n2B;
        std::vector<float> qW, kW, vW, outW, outB;
        std::vector<float> fc1W, fc1B, fc2W, fc2B;
    };

    static void TransposeBtc(const float* src, int A, int B, int C, float* dst) {
        for (int a = 0; a < A; ++a) {
            for (int b = 0; b < B; ++b) {
                const float* s = src + (static_cast<size_t>(a) * B + b) * C;
                float* d = dst + (static_cast<size_t>(b) * A + a) * C;
                std::memcpy(d, s, static_cast<size_t>(C) * sizeof(float));
            }
        }
    }

    static void RunConvBlock(float* x, int B, int T, int C, const ConvBlockWeights& cb) {
        const size_t BT = static_cast<size_t>(B) * T;
        std::vector<float> dwOut(BT * C);
        for (int b = 0; b < B; ++b) {
            for (int t = 0; t < T; ++t) {
                float* dst = dwOut.data() + (static_cast<size_t>(b) * T + t) * C;
                std::memcpy(dst, cb.dwB.data(), static_cast<size_t>(C) * sizeof(float));
                for (int kh = 0; kh < 3; ++kh) {
                    int bi = b + kh - 1;
                    if (bi < 0 || bi >= B) continue;
                    for (int kw = 0; kw < 3; ++kw) {
                        int ti = t + kw - 1;
                        if (ti < 0 || ti >= T) continue;
                        const float* xr = x + (static_cast<size_t>(bi) * T + ti) * C;
                        const float* wk = cb.dwW.data() + static_cast<size_t>(kh * 3 + kw) * C;
                        int c = 0;
                        for (; c + 7 < C; c += 8) {
                            __m256 d = _mm256_loadu_ps(dst + c);
                            d = _mm256_fmadd_ps(_mm256_loadu_ps(xr + c), _mm256_loadu_ps(wk + c), d);
                            _mm256_storeu_ps(dst + c, d);
                        }
                        for (; c < C; ++c) dst[c] += xr[c] * wk[c];
                    }
                }
            }
        }
        std::vector<float> hid(BT * (3 * C));
        nvs_math::LinearF32(dwOut.data(), static_cast<int>(BT), C, 3 * C, cb.pw1W.data(), cb.pw1B.data(), hid.data());
        for (float& v : hid) v = nvs_math::GeluExact(v);
        nvs_math::LinearF32(hid.data(), static_cast<int>(BT), 3 * C, C, cb.pw2W.data(), cb.pw2B.data(), dwOut.data());
        for (size_t i = 0; i < BT * C; ++i) x[i] += dwOut[i];
    }

    void RunTransformerSeq(float* x, int N, int L, const TransformerWeights& tb,
                           const float* ropeCos, const float* ropeSin) const {
        const size_t seqFloats = static_cast<size_t>(L) * kC3;
        std::vector<float> norm(seqFloats);
        std::vector<float> q(seqFloats), k(seqFloats), v(seqFloats);
        std::vector<float> attnOut(seqFloats), projOut(seqFloats);
        std::vector<float> ffnHid(static_cast<size_t>(L) * (3 * kC3));
        std::vector<float> scores(static_cast<size_t>(L));

        for (int n = 0; n < N; ++n) {
            float* xn = x + static_cast<size_t>(n) * seqFloats;

            // Self-Attention
            nvs_math::LayerNorm(xn, L, kC3, tb.n1W.data(), tb.n1B.data(), lnEps_, norm.data());
            nvs_math::LinearF32(norm.data(), L, kC3, kC3, tb.qW.data(), nullptr, q.data());
            nvs_math::LinearF32(norm.data(), L, kC3, kC3, tb.kW.data(), nullptr, k.data());
            nvs_math::LinearF32(norm.data(), L, kC3, kC3, tb.vW.data(), nullptr, v.data());

            for (int t = 0; t < L; ++t) {
                const float* cs = ropeCos + static_cast<size_t>(t) * kHalfDim;
                const float* sn = ropeSin + static_cast<size_t>(t) * kHalfDim;
                for (int h = 0; h < kHeads; ++h) {
                    float* qh = q.data() + static_cast<size_t>(t) * kC3 + h * kHeadDim;
                    float* kh = k.data() + static_cast<size_t>(t) * kC3 + h * kHeadDim;
                    for (int d = 0; d < kHalfDim; ++d) {
                        float q0 = qh[d], q1 = qh[d + kHalfDim];
                        qh[d] = q0 * cs[d] - q1 * sn[d];
                        qh[d + kHalfDim] = q0 * sn[d] + q1 * cs[d];
                        float k0 = kh[d], k1 = kh[d + kHalfDim];
                        kh[d] = k0 * cs[d] - k1 * sn[d];
                        kh[d + kHalfDim] = k0 * sn[d] + k1 * cs[d];
                    }
                }
            }

            for (int h = 0; h < kHeads; ++h) {
                const int hOff = h * kHeadDim;
                for (int tq = 0; tq < L; ++tq) {
                    const float* qv = q.data() + static_cast<size_t>(tq) * kC3 + hOff;
                    float maxS = -1e30f;
                    for (int tk = 0; tk < L; ++tk) {
                        const float* kv = k.data() + static_cast<size_t>(tk) * kC3 + hOff;
                        float dot = nvs_math::DotF32(qv, kv, kHeadDim) * attnScale_;
                        scores[static_cast<size_t>(tk)] = dot;
                        if (dot > maxS) maxS = dot;
                    }
                    float sumExp = 0.0f;
                    for (int tk = 0; tk < L; ++tk) {
                        float e = std::exp(scores[static_cast<size_t>(tk)] - maxS);
                        scores[static_cast<size_t>(tk)] = e;
                        sumExp += e;
                    }
                    const float invSum = 1.0f / sumExp;
                    float* dst = attnOut.data() + static_cast<size_t>(tq) * kC3 + hOff;
                    std::memset(dst, 0, kHeadDim * sizeof(float));
                    for (int tk = 0; tk < L; ++tk) {
                        const float wv = scores[static_cast<size_t>(tk)] * invSum;
                        const float* vv = v.data() + static_cast<size_t>(tk) * kC3 + hOff;
                        const __m256 wReg = _mm256_set1_ps(wv);
                        for (int d = 0; d < kHeadDim; d += 8) {
                            __m256 acc = _mm256_loadu_ps(dst + d);
                            acc = _mm256_fmadd_ps(wReg, _mm256_loadu_ps(vv + d), acc);
                            _mm256_storeu_ps(dst + d, acc);
                        }
                    }
                }
            }

            nvs_math::LinearF32(attnOut.data(), L, kC3, kC3, tb.outW.data(), tb.outB.data(), projOut.data());
            for (size_t i = 0; i < seqFloats; ++i) xn[i] += projOut[i];

            // FFN
            nvs_math::LayerNorm(xn, L, kC3, tb.n2W.data(), tb.n2B.data(), lnEps_, norm.data());
            nvs_math::LinearF32(norm.data(), L, kC3, 3 * kC3, tb.fc1W.data(), tb.fc1B.data(), ffnHid.data());
            for (float& val : ffnHid) val = nvs_math::GeluExact(val);
            nvs_math::LinearF32(ffnHid.data(), L, 3 * kC3, kC3, tb.fc2W.data(), tb.fc2B.data(), projOut.data());
            for (size_t i = 0; i < seqFloats; ++i) xn[i] += projOut[i];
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
    static bool ReadWholeFile(const std::wstring& path, std::vector<uint8_t>& out, uint64_t maxBytes) {
        HANDLE h = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE,
                               nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
        if (h == INVALID_HANDLE_VALUE) return false;
        LARGE_INTEGER sz = {};
        if (!GetFileSizeEx(h, &sz) || sz.QuadPart <= 0 || static_cast<uint64_t>(sz.QuadPart) > maxBytes) {
            CloseHandle(h);
            return false;
        }
        out.resize(static_cast<size_t>(sz.QuadPart));
        DWORD total = 0;
        while (total < out.size()) {
            DWORD got = 0;
            if (!ReadFile(h, out.data() + total, static_cast<DWORD>(out.size() - total), &got, nullptr) || got == 0) {
                CloseHandle(h);
                out.clear();
                return false;
            }
            total += got;
        }
        CloseHandle(h);
        return true;
    }

    bool loaded_ = false;
    float lnEps_ = 1e-5f;
    float attnScale_ = 0.144337567f;
    BandGroupMeta groups_[6];
    std::vector<ConvBlockWeights> enc1_, enc2_, dec2_, dec1_;
    std::vector<float> down1W_, down1B_, down2W_, down2B_;
    std::vector<float> up2W_, up2B_, fuse2W_, fuse2B_;
    std::vector<float> up1W_, up1B_, fuse1W_, fuse1B_;
    std::vector<TransformerWeights> dual_;
    std::vector<float> timeCos_, timeSin_, bandCos_, bandSin_;
};

// ── 模型 B：极致档 nvs-p-v5 (PooledDeploy, GGUF v3 F16, 757 tensors) ─────────
class NvsModelP {
public:
    static constexpr float kRmsEps = 1e-12f;

    bool IsLoaded() const { return loaded_; }
    int Frames() const { return frames_; }
    int Bins() const { return bins_; }

    void Unload() {
        loaded_ = false;
        tensors_.clear();
        inBands_.clear();
        maskBands_.clear();
        early_[0] = AttnBlock{}; early_[1] = AttnBlock{};
        midT_[0] = AttnBlock{};  midT_[1] = AttnBlock{};
        midB_[0] = AttnBlock{};  midB_[1] = AttnBlock{};
        lateT_[0] = AttnBlock{}; lateT_[1] = AttnBlock{};
        lateB_[0] = AttnBlock{}; lateB_[1] = AttnBlock{};
        earlyMap_[0] = LinearRef{}; earlyMap_[1] = LinearRef{};
        coarse_[0] = LinearRef{};   coarse_[1] = LinearRef{};
        detail_ = LinearRef{};
        inv_.clear();
        ranges_.clear();
        pos768_.clear(); pos384_.clear(); pos192_.clear(); pos52_.clear();
    }

    bool Load(const std::wstring& ggufPath, std::string& errOut) {
        Unload();

        HANDLE hFile = CreateFileW(ggufPath.c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE,
                                   nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL | FILE_FLAG_SEQUENTIAL_SCAN, nullptr);
        if (hFile == INVALID_HANDLE_VALUE) {
            errOut = "无法打开 nvs-p-v5-f16.gguf 模型文件";
            return false;
        }

        LARGE_INTEGER fileSz = {};
        if (!GetFileSizeEx(hFile, &fileSz) || fileSz.QuadPart < 64) {
            CloseHandle(hFile);
            errOut = "nvs-p-v5-f16.gguf 文件大小异常";
            return false;
        }

        // 先读取前 256KB 解析 GGUF v3 头部与全部张量描述
        const uint64_t totalFileBytes = static_cast<uint64_t>(fileSz.QuadPart);
        const size_t headRead = static_cast<size_t>((std::min)(totalFileBytes, static_cast<uint64_t>(262144)));
        std::vector<uint8_t> head(headRead);
        DWORD got = 0;
        if (!ReadFile(hFile, head.data(), static_cast<DWORD>(headRead), &got, nullptr) || got < 24) {
            CloseHandle(hFile);
            errOut = "读取 GGUF 文件头失败";
            return false;
        }
        head.resize(got);

        if (std::memcmp(head.data(), "GGUF", 4) != 0) {
            CloseHandle(hFile);
            errOut = "不是有效的 GGUF 文件";
            return false;
        }

        size_t off = 4;
        uint32_t ver = ReadLeU32(head, off); off += 4;
        uint64_t nTensors = ReadLeU64(head, off); off += 8;
        uint64_t nKv = ReadLeU64(head, off); off += 8;
        if (ver != 3 || nTensors == 0 || nTensors > 4096) {
            CloseHandle(hFile);
            errOut = "不支持的 GGUF 版本或张量数量";
            return false;
        }

        auto readStr = [&](std::string& out) -> bool {
            if (off + 8 > head.size()) return false;
            uint64_t len = ReadLeU64(head, off); off += 8;
            if (len > 4096 || off + len > head.size()) return false;
            out.assign(reinterpret_cast<const char*>(head.data() + off), static_cast<size_t>(len));
            off += static_cast<size_t>(len);
            return true;
        };

        auto readScalar = [&](uint32_t vt, int64_t& intVal, std::string& strVal) -> bool {
            switch (vt) {
                case 0: case 1: case 7: if (off + 1 > head.size()) return false; intVal = head[off]; off += 1; return true;
                case 2: case 3: if (off + 2 > head.size()) return false; uint16_t u16; std::memcpy(&u16, head.data() + off, 2); intVal = u16; off += 2; return true;
                case 4: if (off + 4 > head.size()) return false; intVal = ReadLeU32(head, off); off += 4; return true;
                case 5: if (off + 4 > head.size()) return false; int32_t i32; std::memcpy(&i32, head.data() + off, 4); intVal = i32; off += 4; return true;
                case 6: if (off + 4 > head.size()) return false; off += 4; return true;
                case 10: case 11: case 12: if (off + 8 > head.size()) return false; off += 8; return true;
                case 8: return readStr(strVal);
                default: return false;
            }
        };

        std::function<bool(uint32_t)> skipVal = [&](uint32_t vt) -> bool {
            if (vt == 9) {
                if (off + 12 > head.size()) return false;
                uint32_t et = ReadLeU32(head, off); off += 4;
                uint64_t cnt = ReadLeU64(head, off); off += 8;
                for (uint64_t k = 0; k < cnt; ++k) {
                    if (!skipVal(et)) return false;
                }
                return true;
            }
            int64_t dummyI = 0; std::string dummyS;
            return readScalar(vt, dummyI, dummyS);
        };

        uint32_t alignment = 32;
        frames_ = 768; bands_ = 60; bins_ = 1025; dim_ = 384; first_ = 44; headDim_ = 64; local_ = 32;

        for (uint64_t i = 0; i < nKv; ++i) {
            std::string key;
            if (!readStr(key) || off + 4 > head.size()) { CloseHandle(hFile); errOut = "GGUF KV 解析失败"; return false; }
            uint32_t vt = ReadLeU32(head, off); off += 4;
            if (vt == 9) {
                if (!skipVal(vt)) { CloseHandle(hFile); errOut = "GGUF 数组 KV 解析失败"; return false; }
                continue;
            }
            int64_t iv = 0; std::string sv;
            if (!readScalar(vt, iv, sv)) { CloseHandle(hFile); errOut = "GGUF KV 值解析失败"; return false; }
            if (key == "general.alignment" && iv > 0) alignment = static_cast<uint32_t>(iv);
            else if (key == "nvs.frames") frames_ = static_cast<int>(iv);
            else if (key == "nvs.bands") bands_ = static_cast<int>(iv);
            else if (key == "nvs.bins") bins_ = static_cast<int>(iv);
            else if (key == "nvs.dim") dim_ = static_cast<int>(iv);
            else if (key == "nvs.first") first_ = static_cast<int>(iv);
            else if (key == "nvs.head_dim") headDim_ = static_cast<int>(iv);
            else if (key == "nvs.local") local_ = static_cast<int>(iv);
        }

        if (frames_ != 768 || bands_ != 60 || bins_ != 1025 || dim_ != 384 || headDim_ != 64 || local_ <= 0) {
            CloseHandle(hFile);
            errOut = "不支持的 nvs-p-v5 参数配置";
            return false;
        }
        merged_ = first_ + (bands_ - first_) / 2;

        struct TensorMeta {
            std::string name;
            uint32_t ndim = 0;
            uint64_t dims[4] = {1, 1, 1, 1};
            uint32_t type = 0;
            uint64_t relOffset = 0;
            size_t nbytes = 0;
        };
        std::vector<TensorMeta> metas;
        metas.reserve(static_cast<size_t>(nTensors));
        for (uint64_t i = 0; i < nTensors; ++i) {
            TensorMeta m;
            if (!readStr(m.name) || off + 4 > head.size()) { CloseHandle(hFile); errOut = "GGUF 张量目录解析失败"; return false; }
            m.ndim = ReadLeU32(head, off); off += 4;
            if (m.ndim == 0 || m.ndim > 4 || off + m.ndim * 8 + 12 > head.size()) {
                CloseHandle(hFile); errOut = "GGUF 张量维度异常"; return false;
            }
            uint64_t ne = 1;
            for (uint32_t d = 0; d < m.ndim; ++d) {
                m.dims[d] = ReadLeU64(head, off); off += 8;
                ne *= m.dims[d];
            }
            m.type = ReadLeU32(head, off); off += 4;
            m.relOffset = ReadLeU64(head, off); off += 8;
            size_t elemSize = (m.type == 1) ? 2 : 4;  // F16=1, F32=0, I32=26
            m.nbytes = static_cast<size_t>(ne) * elemSize;
            metas.push_back(std::move(m));
        }

        const uint64_t dataOffset = ((static_cast<uint64_t>(off) + alignment - 1) / alignment) * alignment;

        for (const auto& m : metas) {
            uint64_t absOff = dataOffset + m.relOffset;
            if (absOff + m.nbytes > totalFileBytes) {
                CloseHandle(hFile);
                errOut = "GGUF 张量数据越界: " + m.name;
                return false;
            }
            TensorData td;
            td.type = m.type;
            td.ne[0] = static_cast<int64_t>(m.dims[0]);
            td.ne[1] = static_cast<int64_t>(m.dims[1]);
            td.ne[2] = static_cast<int64_t>(m.dims[2]);
            td.ne[3] = static_cast<int64_t>(m.dims[3]);
            td.raw.resize(m.nbytes);

            LARGE_INTEGER li;
            li.QuadPart = static_cast<LONGLONG>(absOff);
            if (!SetFilePointerEx(hFile, li, nullptr, FILE_BEGIN)) {
                CloseHandle(hFile);
                errOut = "GGUF 定位张量失败";
                return false;
            }
            size_t readTotal = 0;
            while (readTotal < m.nbytes) {
                DWORD chunk = static_cast<DWORD>((std::min)(static_cast<size_t>(1 << 20), m.nbytes - readTotal));
                DWORD rBytes = 0;
                if (!ReadFile(hFile, td.raw.data() + readTotal, chunk, &rBytes, nullptr) || rBytes == 0) {
                    CloseHandle(hFile);
                    errOut = "GGUF 读取张量失败: " + m.name;
                    return false;
                }
                readTotal += rBytes;
            }
            tensors_[m.name] = std::move(td);
        }
        CloseHandle(hFile);

        // 绑定所有张量引用并校验完整性
        if (!BindModelRefs(errOut)) {
            Unload();
            return false;
        }
        loaded_ = true;
        return true;
    }

    // specIn/specOut: [4, 1024, 768] (plane-major: L_re, R_re, L_im, R_im)
    void InferWindow(const float* specIn, float* specOut) const {
        if (!loaded_) return;
        const int T = frames_;
        const int F = bins_ - 1;  // 1024
        const int D = dim_;       // 384

        auto X = [&](int c, int f, int t) -> float {
            return (f < F) ? specIn[(static_cast<size_t>(c) * F + f) * T + t] : 0.0f;
        };

        std::vector<float> rowScratch;

        // 1. 逐 band 归一化与投影：生成 52 个 merged band token [768, 384] 与 8 个 fine half-diff [384, 384]
        auto computeBandToken = [&](int bandIdx, std::vector<float>& outTok) {
            const int from = ranges_[2 * bandIdx];
            const int n = ranges_[2 * bandIdx + 1] - from;
            const int inDim = 4 * n;
            const auto& ib = inBands_[static_cast<size_t>(bandIdx)];
            std::vector<float> normIn(static_cast<size_t>(T) * inDim);
            for (int t = 0; t < T; ++t) {
                float* o = normIn.data() + static_cast<size_t>(t) * inDim;
                double s = 0.0;
                for (int c = 0; c < 4; ++c) {
                    for (int f = 0; f < n; ++f) {
                        const float v = X(c, from + f, t);
                        o[c * n + f] = v;
                        s += static_cast<double>(v) * v;
                    }
                }
                const float k = static_cast<float>(1.0 / std::sqrt(s / static_cast<double>(inDim) + static_cast<double>(kRmsEps)));
                for (int j = 0; j < inDim; ++j) o[j] *= k * ib.g[j];
            }
            outTok.resize(static_cast<size_t>(T) * D);
            RunLinear(ib.proj, normIn.data(), T, outTok.data(), rowScratch);
        };

        // 2. early.{0,1} (支持 slab 级处理；每个 band 彼此独立，逐 slab 即可保证低峰值内存)
        const int T2 = T / 2;   // 384
        const int T4 = T / 4;   // 192
        std::vector<float> m4(static_cast<size_t>(merged_) * T4 * D);
        std::vector<float> rest(static_cast<size_t>(merged_) * T4 * D);
        const int numFine = bands_ - first_;
        const int numFineMerged = numFine / 2;  // 8
        std::vector<float> fineHalved(static_cast<size_t>(numFineMerged) * T2 * D);

        std::vector<float> tokU, tokV, slabM, halfM, diffQtr, mapOut;
        constexpr int kSlabBands = 13;
        for (int start = 0; start < merged_; start += kSlabBands) {
            const int count = (std::min)(kSlabBands, merged_ - start);
            slabM.resize(static_cast<size_t>(count) * T * D);
            for (int sb = 0; sb < count; ++sb) {
                const int k = start + sb;
                float* dst = slabM.data() + static_cast<size_t>(sb) * T * D;
                if (k < first_) {
                    computeBandToken(k, tokU);
                    std::memcpy(dst, tokU.data(), static_cast<size_t>(T) * D * sizeof(float));
                } else {
                    const int i = first_ + 2 * (k - first_);
                    computeBandToken(i, tokU);
                    computeBandToken(i + 1, tokV);
                    const int fj = k - first_;
                    float* fDst = fineHalved.data() + static_cast<size_t>(fj) * T2 * D;
                    for (size_t idx = 0; idx < static_cast<size_t>(T) * D; ++idx) {
                        dst[idx] = 0.5f * (tokU[idx] + tokV[idx]);
                        tokU[idx] = 0.5f * (tokU[idx] - tokV[idx]);  // u - y = 0.5 * (u - v)
                    }
                    for (int t = 0; t < T2; ++t) {
                        const float* a = tokU.data() + static_cast<size_t>(2 * t) * D;
                        const float* b = tokU.data() + static_cast<size_t>(2 * t + 1) * D;
                        float* out = fDst + static_cast<size_t>(t) * D;
                        for (int d = 0; d < D; ++d) out[d] = 0.5f * (a[d] + b[d]);
                    }
                }
            }

            // early.0, early.1 (+ early_map)
            for (int j = 0; j < 2; ++j) {
                for (int sb = 0; sb < count; ++sb) {
                    float* seq = slabM.data() + static_cast<size_t>(sb) * T * D;
                    RunAttnBlock(early_[j], seq, T, pos768_.data(), 1.0f, local_, rowScratch);
                    mapOut.resize(static_cast<size_t>(T) * D);
                    RunLinear(earlyMap_[j], seq, T, mapOut.data(), rowScratch);
                    for (size_t idx = 0; idx < static_cast<size_t>(T) * D; ++idx) seq[idx] += mapOut[idx];
                }
            }

            // halve(768 -> 384) -> split into m4 & rest = detail(0.5*(a-b)) (384 -> 192)
            halfM.resize(static_cast<size_t>(T2) * D);
            diffQtr.resize(static_cast<size_t>(T4) * D);
            for (int sb = 0; sb < count; ++sb) {
                const int k = start + sb;
                const float* src = slabM.data() + static_cast<size_t>(sb) * T * D;
                for (int t = 0; t < T2; ++t) {
                    const float* a = src + static_cast<size_t>(2 * t) * D;
                    const float* b = src + static_cast<size_t>(2 * t + 1) * D;
                    float* dst = halfM.data() + static_cast<size_t>(t) * D;
                    for (int d = 0; d < D; ++d) dst[d] = 0.5f * (a[d] + b[d]);
                }
                float* m4Dst = m4.data() + static_cast<size_t>(k) * T4 * D;
                for (int t = 0; t < T4; ++t) {
                    const float* a = halfM.data() + static_cast<size_t>(2 * t) * D;
                    const float* b = halfM.data() + static_cast<size_t>(2 * t + 1) * D;
                    float* mDst = m4Dst + static_cast<size_t>(t) * D;
                    float* dDst = diffQtr.data() + static_cast<size_t>(t) * D;
                    for (int d = 0; d < D; ++d) {
                        mDst[d] = 0.5f * (a[d] + b[d]);
                        dDst[d] = 0.5f * (a[d] - b[d]);
                    }
                }
                float* restDst = rest.data() + static_cast<size_t>(k) * T4 * D;
                RunLinear(detail_, diffQtr.data(), T4, restDst, rowScratch);
            }
        }
        slabM.clear(); halfM.clear(); diffQtr.clear(); tokU.clear(); tokV.clear(); mapOut.clear();

        // fb = detail(fineHalved) [8, 384, 384]
        std::vector<float> fb(fineHalved.size());
        RunLinear(detail_, fineHalved.data(), numFineMerged * T2, fb.data(), rowScratch);
        fineHalved.clear();

        // 3. mid_t.{0,1} + mid_b.{0,1} + coarse.{0,1} at [52, 192, 384]
        std::vector<float> trans(m4.size());
        std::vector<float> coarseBuf(m4.size());
        for (int j = 0; j < 2; ++j) {
            RunLinear(coarse_[j], m4.data(), merged_ * T4, coarseBuf.data(), rowScratch);
            for (int k = 0; k < merged_; ++k) {
                RunAttnBlock(midT_[j], m4.data() + static_cast<size_t>(k) * T4 * D, T4, pos192_.data(), 1.0f, 0, rowScratch);
            }
            Transpose3D(m4.data(), merged_, T4, D, trans.data());
            for (int t = 0; t < T4; ++t) {
                RunAttnBlock(midB_[j], trans.data() + static_cast<size_t>(t) * merged_ * D, merged_, pos52_.data(), 0.5f, 0, rowScratch);
            }
            Transpose3D(trans.data(), T4, merged_, D, m4.data());
            for (size_t idx = 0; idx < m4.size(); ++idx) m4[idx] += coarseBuf[idx];
        }
        coarseBuf.clear();

        // 4. Reconstruct half-rate h [52, 384, 384]
        std::vector<float> h(static_cast<size_t>(merged_) * T2 * D);
        for (int k = 0; k < merged_; ++k) {
            for (int t = 0; t < T4; ++t) {
                const float* mp = m4.data() + (static_cast<size_t>(k) * T4 + t) * D;
                const float* rp = rest.data() + (static_cast<size_t>(k) * T4 + t) * D;
                float* h0 = h.data() + (static_cast<size_t>(k) * T2 + (2 * t)) * D;
                float* h1 = h.data() + (static_cast<size_t>(k) * T2 + (2 * t + 1)) * D;
                for (int d = 0; d < D; ++d) {
                    h0[d] = mp[d] + rp[d];
                    h1[d] = mp[d] - rp[d];
                }
            }
        }
        m4.clear(); rest.clear();

        // 5. late_t.{0,1} + late_b.{0,1} at [52, 384, 384]
        trans.resize(h.size());
        for (int j = 0; j < 2; ++j) {
            for (int k = 0; k < merged_; ++k) {
                RunAttnBlock(lateT_[j], h.data() + static_cast<size_t>(k) * T2 * D, T2, pos384_.data(), 1.0f, 0, rowScratch);
            }
            Transpose3D(h.data(), merged_, T2, D, trans.data());
            for (int t = 0; t < T2; ++t) {
                RunAttnBlock(lateB_[j], trans.data() + static_cast<size_t>(t) * merged_ * D, merged_, pos52_.data(), 0.5f, 0, rowScratch);
            }
            Transpose3D(trans.data(), T2, merged_, D, h.data());
        }
        trans.clear();

        // 6. MaskNet + Overlap-Add -> [384, 4, 1025]
        std::vector<float> sumMask(static_cast<size_t>(T2) * 4 * bins_, 0.0f);
        std::vector<float> yIn(static_cast<size_t>(T2) * D);
        std::vector<float> b0, b1, b2, b3;
        for (int i = 0; i < bands_; ++i) {
            if (i < first_) {
                std::memcpy(yIn.data(), h.data() + static_cast<size_t>(i) * T2 * D, static_cast<size_t>(T2) * D * sizeof(float));
            } else {
                const int j = (i - first_) / 2;
                const bool add = ((i - first_) % 2 == 0);
                const float* up = h.data() + static_cast<size_t>(first_ + j) * T2 * D;
                const float* fp = fb.data() + static_cast<size_t>(j) * T2 * D;
                for (size_t idx = 0; idx < static_cast<size_t>(T2) * D; ++idx) {
                    yIn[idx] = add ? (up[idx] + fp[idx]) : (up[idx] - fp[idx]);
                }
            }
            const auto& mb = maskBands_[static_cast<size_t>(i)];
            b0.resize(static_cast<size_t>(T2) * mb.l0.outF);
            RunLinear(mb.l0, yIn.data(), T2, b0.data(), rowScratch);
            for (float& v : b0) v = std::tanh(v);

            b1.resize(static_cast<size_t>(T2) * mb.l1.outF);
            RunLinear(mb.l1, b0.data(), T2, b1.data(), rowScratch);

            b2.resize(static_cast<size_t>(T2) * mb.l2.outF);
            RunLinear(mb.l2, b1.data(), T2, b2.data(), rowScratch);
            for (float& v : b2) v = std::tanh(v);

            b3.resize(static_cast<size_t>(T2) * mb.l3.outF);
            RunLinear(mb.l3, b2.data(), T2, b3.data(), rowScratch);

            const int from = ranges_[2 * i];
            const int n = ranges_[2 * i + 1] - from;
            const int halfOut = 4 * n;
            for (int t = 0; t < T2; ++t) {
                const float* yr = b3.data() + static_cast<size_t>(t) * (2 * halfOut);
                for (int c = 0; c < 4; ++c) {
                    float* dst = sumMask.data() + (static_cast<size_t>(t) * 4 + c) * bins_ + from;
                    for (int f = 0; f < n; ++f) {
                        const int k = c * n + f;
                        const float u = yr[k];
                        const float z = yr[halfOut + k];
                        const float sig = 1.0f / (1.0f + std::exp(-z));
                        dst[f] += u * sig;
                    }
                }
            }
        }

        // 7. 乘以 inv[f]，半帧率重复两倍 (t/2)，与输入频谱做复数乘法
        for (int s = 0; s < 2; ++s) {
            for (int f = 0; f < F; ++f) {
                const float invF = inv_[static_cast<size_t>(f)];
                for (int t = 0; t < T; ++t) {
                    const float* m = sumMask.data() + static_cast<size_t>(t / 2) * 4 * bins_;
                    const float mr = m[static_cast<size_t>(s) * bins_ + f] * invF;
                    const float mi = m[static_cast<size_t>(s + 2) * bins_ + f] * invF;
                    const float xr = X(s, f, t);
                    const float xi = X(s + 2, f, t);
                    specOut[(static_cast<size_t>(s) * F + f) * T + t] = mr * xr - mi * xi;
                    specOut[(static_cast<size_t>(s + 2) * F + f) * T + t] = mr * xi + mi * xr;
                }
            }
        }
    }

private:
    struct TensorData {
        uint32_t type = 0;  // 0=F32, 1=F16, 26=I32
        int64_t ne[4] = {1, 1, 1, 1};
        std::vector<uint8_t> raw;

        const float* AsF32() const { return reinterpret_cast<const float*>(raw.data()); }
        const uint16_t* AsF16() const { return reinterpret_cast<const uint16_t*>(raw.data()); }
        const int32_t* AsI32() const { return reinterpret_cast<const int32_t*>(raw.data()); }
    };

    struct LinearRef {
        const TensorData* w = nullptr;
        const float* b = nullptr;
        int inF = 0;
        int outF = 0;
    };

    struct AttnBlock {
        int heads = 0;
        const float* n1 = nullptr;
        const float* n2 = nullptr;
        const float* n3 = nullptr;
        const float* rope = nullptr;
        LinearRef q, k, v, gate, out, ffa, ffb;
    };

    struct InBand {
        const float* g = nullptr;
        LinearRef proj;
    };

    struct MaskBand {
        LinearRef l0, l1, l2, l3;
    };

    static uint32_t ReadLeU32(const std::vector<uint8_t>& b, size_t off) {
        uint32_t v = 0; std::memcpy(&v, b.data() + off, 4); return v;
    }
    static uint64_t ReadLeU64(const std::vector<uint8_t>& b, size_t off) {
        uint64_t v = 0; std::memcpy(&v, b.data() + off, 8); return v;
    }

    const TensorData* FindTensor(const std::string& name) const {
        auto it = tensors_.find(name);
        return (it == tensors_.end()) ? nullptr : &it->second;
    }

    bool BindLinear(const std::string& prefix, LinearRef& out, std::string& errOut) const {
        const TensorData* wt = FindTensor(prefix + ".w");
        if (!wt || (wt->type != 0 && wt->type != 1)) {
            errOut = "缺少线性层权重: " + prefix + ".w";
            return false;
        }
        out.w = wt;
        out.inF = static_cast<int>(wt->ne[0]);
        out.outF = static_cast<int>(wt->ne[1]);
        const TensorData* bt = FindTensor(prefix + ".b");
        if (bt) {
            if (bt->type != 0 || bt->ne[0] != out.outF) {
                errOut = "偏置维度不匹配: " + prefix + ".b";
                return false;
            }
            out.b = bt->AsF32();
        } else {
            out.b = nullptr;
        }
        return true;
    }

    bool BindBlock(const std::string& name, AttnBlock& blk, std::string& errOut) const {
        if (!BindLinear(name + ".q", blk.q, errOut) ||
            !BindLinear(name + ".k", blk.k, errOut) ||
            !BindLinear(name + ".v", blk.v, errOut) ||
            !BindLinear(name + ".gate", blk.gate, errOut) ||
            !BindLinear(name + ".out", blk.out, errOut) ||
            !BindLinear(name + ".ffa", blk.ffa, errOut) ||
            !BindLinear(name + ".ffb", blk.ffb, errOut)) {
            return false;
        }
        blk.heads = blk.gate.outF;
        auto getF32Vec = [&](const std::string& tname, int64_t expectedLen, const float*& ptr) -> bool {
            const TensorData* t = FindTensor(tname);
            if (!t || t->type != 0 || t->ne[0] != expectedLen) {
                errOut = "缺少或无效张量: " + tname;
                return false;
            }
            ptr = t->AsF32();
            return true;
        };
        if (!getF32Vec(name + ".n1", dim_, blk.n1) ||
            !getF32Vec(name + ".n2", dim_, blk.n2) ||
            !getF32Vec(name + ".n3", dim_, blk.n3) ||
            !getF32Vec(name + ".rope", headDim_ / 2, blk.rope)) {
            return false;
        }
        return true;
    }

    bool BindModelRefs(std::string& errOut) {
        auto copyI32 = [&](const std::string& name, std::vector<int32_t>& dst) -> bool {
            const TensorData* t = FindTensor(name);
            if (!t || t->type != 26) { errOut = "缺少 I32 张量: " + name; return false; }
            const size_t n = t->raw.size() / sizeof(int32_t);
            dst.assign(t->AsI32(), t->AsI32() + n);
            return true;
        };
        auto copyF32 = [&](const std::string& name, std::vector<float>& dst) -> bool {
            const TensorData* t = FindTensor(name);
            if (!t || t->type != 0) { errOut = "缺少 F32 张量: " + name; return false; }
            const size_t n = t->raw.size() / sizeof(float);
            dst.assign(t->AsF32(), t->AsF32() + n);
            return true;
        };

        if (!copyI32("ranges", ranges_) || static_cast<int>(ranges_.size()) != 2 * bands_) {
            errOut = "ranges 张量无效";
            return false;
        }
        if (!copyF32("inv", inv_) || static_cast<int>(inv_.size()) != bins_) {
            errOut = "inv 张量无效";
            return false;
        }
        if (!copyI32("pos.768", pos768_) || !copyI32("pos.384", pos384_) ||
            !copyI32("pos.192", pos192_) || !copyI32("pos.52", pos52_)) {
            return false;
        }

        for (int i = 0; i < 2; ++i) {
            if (!BindBlock("early." + std::to_string(i), early_[i], errOut) ||
                !BindLinear("early_map." + std::to_string(i), earlyMap_[i], errOut) ||
                !BindBlock("mid_t." + std::to_string(i), midT_[i], errOut) ||
                !BindBlock("mid_b." + std::to_string(i), midB_[i], errOut) ||
                !BindBlock("late_t." + std::to_string(i), lateT_[i], errOut) ||
                !BindBlock("late_b." + std::to_string(i), lateB_[i], errOut) ||
                !BindLinear("coarse." + std::to_string(i), coarse_[i], errOut)) {
                return false;
            }
        }
        if (!BindLinear("detail", detail_, errOut)) return false;

        inBands_.resize(static_cast<size_t>(bands_));
        maskBands_.resize(static_cast<size_t>(bands_));
        for (int i = 0; i < bands_; ++i) {
            const TensorData* gt = FindTensor("in." + std::to_string(i) + ".g");
            if (!gt || gt->type != 0) { errOut = "缺少 in.g: " + std::to_string(i); return false; }
            inBands_[static_cast<size_t>(i)].g = gt->AsF32();
            if (!BindLinear("in." + std::to_string(i), inBands_[static_cast<size_t>(i)].proj, errOut)) return false;

            const std::string mp = "mask." + std::to_string(i) + ".";
            if (!BindLinear(mp + "0", maskBands_[static_cast<size_t>(i)].l0, errOut) ||
                !BindLinear(mp + "1", maskBands_[static_cast<size_t>(i)].l1, errOut) ||
                !BindLinear(mp + "2", maskBands_[static_cast<size_t>(i)].l2, errOut) ||
                !BindLinear(mp + "3", maskBands_[static_cast<size_t>(i)].l3, errOut)) {
                return false;
            }
        }
        return true;
    }

    static void RunLinear(const LinearRef& lr, const float* x, int T, float* y,
                          std::vector<float>& rowScratch) {
        if (lr.w->type == 1) {
            nvs_math::LinearF16(x, T, lr.inF, lr.outF, lr.w->AsF16(), lr.b, y, rowScratch);
        } else {
            nvs_math::LinearF32(x, T, lr.inF, lr.outF, lr.w->AsF32(), lr.b, y);
        }
    }

    static void Transpose3D(const float* src, int A, int B, int C, float* dst) {
        for (int a = 0; a < A; ++a) {
            for (int b = 0; b < B; ++b) {
                std::memcpy(dst + (static_cast<size_t>(b) * A + a) * C,
                            src + (static_cast<size_t>(a) * B + b) * C,
                            static_cast<size_t>(C) * sizeof(float));
            }
        }
    }

    static void ApplyNeoxRope(float* x, int L, int heads, int headDim,
                              const int32_t* pos, float freqScale, const float* ropeFactors) {
        const int half = headDim / 2;
        const int totalDim = heads * headDim;
        std::vector<float> baseFreq(static_cast<size_t>(half));
        for (int d = 0; d < half; ++d) {
            baseFreq[static_cast<size_t>(d)] =
                freqScale * std::pow(10000.0f, -static_cast<float>(d) / static_cast<float>(half)) / ropeFactors[d];
        }
        for (int t = 0; t < L; ++t) {
            const float p = static_cast<float>(pos[t]);
            for (int d = 0; d < half; ++d) {
                const float ang = p * baseFreq[static_cast<size_t>(d)];
                const float cs = std::cos(ang);
                const float sn = std::sin(ang);
                for (int h = 0; h < heads; ++h) {
                    float* v = x + static_cast<size_t>(t) * totalDim + h * headDim;
                    const float x0 = v[d];
                    const float x1 = v[d + half];
                    v[d] = x0 * cs - x1 * sn;
                    v[d + half] = x0 * sn + x1 * cs;
                }
            }
        }
    }

    void RunAttnBlock(const AttnBlock& blk, float* x, int L,
                      const int32_t* pos, float freqScale, int localWindow,
                      std::vector<float>& rowScratch) const {
        const int D = dim_;
        const int H = blk.heads;
        const int Dh = headDim_;
        const int HD = H * Dh;

        std::vector<float> normBuf(static_cast<size_t>(L) * D);
        nvs_math::RmsNorm(x, L, D, blk.n1, kRmsEps, normBuf.data());

        std::vector<float> q(static_cast<size_t>(L) * HD);
        std::vector<float> k(static_cast<size_t>(L) * HD);
        std::vector<float> v(static_cast<size_t>(L) * HD);
        std::vector<float> gate(static_cast<size_t>(L) * H);

        RunLinear(blk.q, normBuf.data(), L, q.data(), rowScratch);
        RunLinear(blk.k, normBuf.data(), L, k.data(), rowScratch);
        RunLinear(blk.v, normBuf.data(), L, v.data(), rowScratch);
        RunLinear(blk.gate, normBuf.data(), L, gate.data(), rowScratch);

        ApplyNeoxRope(q.data(), L, H, Dh, pos, freqScale, blk.rope);
        ApplyNeoxRope(k.data(), L, H, Dh, pos, freqScale, blk.rope);

        std::vector<float> attnY(static_cast<size_t>(L) * HD, 0.0f);
        std::vector<float> scores(static_cast<size_t>(L));
        // 注：nvs-p-v5 导出时 q.w 已包含 * head_dim^-0.5，故此处不再二次缩放
        for (int h = 0; h < H; ++h) {
            const int hOff = h * Dh;
            for (int tq = 0; tq < L; ++tq) {
                const int kStart = (localWindow > 0) ? (std::max)(0, tq - localWindow) : 0;
                const int kEnd = (localWindow > 0) ? (std::min)(L - 1, tq + localWindow) : (L - 1);
                const float* qv = q.data() + static_cast<size_t>(tq) * HD + hOff;

                float maxS = -1e30f;
                for (int tk = kStart; tk <= kEnd; ++tk) {
                    const float* kv = k.data() + static_cast<size_t>(tk) * HD + hOff;
                    float dot = nvs_math::DotF32(qv, kv, Dh);
                    scores[static_cast<size_t>(tk)] = dot;
                    if (dot > maxS) maxS = dot;
                }
                float sumExp = 0.0f;
                for (int tk = kStart; tk <= kEnd; ++tk) {
                    float e = std::exp(scores[static_cast<size_t>(tk)] - maxS);
                    scores[static_cast<size_t>(tk)] = e;
                    sumExp += e;
                }
                const float invSum = 1.0f / sumExp;
                const float gSig = 1.0f / (1.0f + std::exp(-gate[static_cast<size_t>(tq) * H + h]));
                float* dst = attnY.data() + static_cast<size_t>(tq) * HD + hOff;
                for (int tk = kStart; tk <= kEnd; ++tk) {
                    const float wv = scores[static_cast<size_t>(tk)] * invSum * gSig;
                    const float* vv = v.data() + static_cast<size_t>(tk) * HD + hOff;
                    const __m256 wReg = _mm256_set1_ps(wv);
                    for (int d = 0; d < Dh; d += 8) {
                        __m256 acc = _mm256_loadu_ps(dst + d);
                        acc = _mm256_fmadd_ps(wReg, _mm256_loadu_ps(vv + d), acc);
                        _mm256_storeu_ps(dst + d, acc);
                    }
                }
            }
        }

        std::vector<float> projOut(static_cast<size_t>(L) * D);
        RunLinear(blk.out, attnY.data(), L, projOut.data(), rowScratch);
        for (size_t i = 0; i < static_cast<size_t>(L) * D; ++i) x[i] += projOut[i];

        // FeedForward + post-residual n3 RMSNorm
        nvs_math::RmsNorm(x, L, D, blk.n2, kRmsEps, normBuf.data());
        std::vector<float> ffHid(static_cast<size_t>(L) * blk.ffa.outF);
        RunLinear(blk.ffa, normBuf.data(), L, ffHid.data(), rowScratch);
        for (float& val : ffHid) val = nvs_math::GeluExact(val);
        RunLinear(blk.ffb, ffHid.data(), L, projOut.data(), rowScratch);
        for (size_t i = 0; i < static_cast<size_t>(L) * D; ++i) x[i] += projOut[i];

        std::memcpy(normBuf.data(), x, static_cast<size_t>(L) * D * sizeof(float));
        nvs_math::RmsNorm(normBuf.data(), L, D, blk.n3, kRmsEps, x);
    }

    bool loaded_ = false;
    int frames_ = 768;
    int bands_ = 60;
    int bins_ = 1025;
    int dim_ = 384;
    int first_ = 44;
    int merged_ = 52;
    int headDim_ = 64;
    int local_ = 32;

    std::unordered_map<std::string, TensorData> tensors_;
    std::vector<int32_t> ranges_;
    std::vector<float> inv_;
    std::vector<int32_t> pos768_, pos384_, pos192_, pos52_;
    AttnBlock early_[2], midT_[2], midB_[2], lateT_[2], lateB_[2];
    LinearRef earlyMap_[2], coarse_[2], detail_;
    std::vector<InBand> inBands_;
    std::vector<MaskBand> maskBands_;
};

// ── NvsEngine 统一封装：双模型加载、STFT/iSTFT、窗口调度与取消 ────────────────
class NvsEngine {
public:
    static std::wstring ResolveModelFile(const std::wstring& nvsDir, const std::string& rawModelName) {
        if (nvsDir.empty()) return L"";
        std::string norm = NormalizeNvsModelName(rawModelName);
        if (norm == "nvs-p-v5") return nvsDir + L"\\nvs-p-v5-f16.gguf";
        return nvsDir + L"\\nvs-m-v1.pte";
    }

    static bool IsModelFilePresent(const std::wstring& nvsDir, const std::string& rawModelName) {
        std::wstring file = ResolveModelFile(nvsDir, rawModelName);
        return !file.empty() && GetFileAttributesW(file.c_str()) != INVALID_FILE_ATTRIBUTES;
    }

    bool IsLoaded(const std::string& rawModelName = "") const {
        if (rawModelName.empty()) {
            return modelM_.IsLoaded() || modelP_.IsLoaded();
        }
        std::string norm = NormalizeNvsModelName(rawModelName);
        return (norm == "nvs-p-v5") ? modelP_.IsLoaded() : modelM_.IsLoaded();
    }

    std::string LoadedModel() const {
        if (modelP_.IsLoaded()) return "nvs-p-v5";
        if (modelM_.IsLoaded()) return "nvs-m-v1";
        return "";
    }

    bool Load(const std::wstring& nvsDir, const std::string& rawModelName, std::string& errOut) {
        std::string norm = NormalizeNvsModelName(rawModelName);
        if (loadedDir_ == nvsDir && LoadedModel() == norm) {
            return true;
        }
        Unload();
        std::wstring path = ResolveModelFile(nvsDir, norm);
        if (path.empty() || GetFileAttributesW(path.c_str()) == INVALID_FILE_ATTRIBUTES) {
            errOut = (norm == "nvs-p-v5")
                ? "缺少人声分离模型文件 nvs-p-v5-f16.gguf"
                : "缺少人声分离模型文件 nvs-m-v1.pte";
            return false;
        }
        bool ok = (norm == "nvs-p-v5") ? modelP_.Load(path, errOut) : modelM_.Load(path, errOut);
        if (ok) loadedDir_ = nvsDir;
        return ok;
    }

    void Unload() {
        modelM_.Unload();
        modelP_.Unload();
        loadedDir_.clear();
    }

    // 立体声输入 [totalFrames * 2] @ sampleRate (44100/48000) -> 立体声人声输出 [totalFrames * 2]
    bool SeparateStereo(const std::vector<float>& stereoIn,
                        int sampleRate,
                        std::vector<float>& stereoVocalOut,
                        const std::atomic<bool>& cancelFlag,
                        const std::function<void(int done, int total)>& progressCb,
                        std::string& errOut) const {
        stereoVocalOut.clear();
        if (!IsLoaded()) {
            errOut = "NVS 人声分离模型未加载";
            return false;
        }
        if (stereoIn.empty() || (stereoIn.size() % 2) != 0) {
            errOut = "立体声 PCM 输入无效";
            return false;
        }
        if (sampleRate != 44100 && sampleRate != 48000) {
            errOut = "NVS 仅支持 44100Hz 或 48000Hz 采样率";
            return false;
        }

        const bool isModelP = modelP_.IsLoaded();
        const bool is48k = (sampleRate == 48000);

        neri::vocalsep::StftLayout layout;
        int fft44 = 0;
        int overlapFrames = 0;
        if (isModelP) {
            fft44 = 2048;
            layout.fftSize = is48k ? 2240 : 2048;
            layout.hop = is48k ? 480 : 441;
            layout.bins = 1024;
            layout.frames = 768;
            overlapFrames = is48k ? 24000 : 22050;
        } else {
            fft44 = 4096;
            layout.fftSize = is48k ? 4480 : 4096;
            layout.hop = is48k ? 1115 : 1024;
            layout.bins = 2048;
            layout.frames = 256;
            overlapFrames = is48k ? 35680 : 32768;
        }

        neri::vocalsep::WindowCodec codec(layout);
        if (!codec.valid()) {
            errOut = "WindowCodec STFT 初始化失败";
            return false;
        }

        const int winFrames = codec.windowFrames();
        const int step = winFrames - overlapFrames;
        const int totalFrames = static_cast<int>(stereoIn.size() / 2);
        const int numWindows = (totalFrames <= winFrames)
            ? 1
            : (1 + (totalFrames - winFrames + step - 1) / step);

        stereoVocalOut.assign(stereoIn.size(), 0.0f);
        std::vector<float> winIn(static_cast<size_t>(winFrames) * 2, 0.0f);
        std::vector<float> winOut(static_cast<size_t>(winFrames) * 2, 0.0f);
        std::vector<float> specIn(codec.spectrumSize());
        std::vector<float> specOut(codec.spectrumSize());

        const float specScaleIn = is48k ? (static_cast<float>(fft44) / static_cast<float>(layout.fftSize)) : 1.0f;
        const float specScaleOut = is48k ? (static_cast<float>(layout.fftSize) / static_cast<float>(fft44)) : 1.0f;
        constexpr float kPi = 3.14159265358979323846f;

        if (progressCb) progressCb(0, numWindows);

        for (int w = 0; w < numWindows; ++w) {
            if (cancelFlag.load()) {
                errOut = "任务已取消";
                return false;
            }

            const int startFrame = w * step;
            const int validFrames = (std::min)(winFrames, totalFrames - startFrame);
            if (validFrames <= 0) break;

            std::fill(winIn.begin(), winIn.end(), 0.0f);
            std::memcpy(winIn.data(),
                        stereoIn.data() + static_cast<size_t>(startFrame) * 2,
                        static_cast<size_t>(validFrames) * 2 * sizeof(float));

            // 仅基于有效采样计算窗口 RMS，避免尾窗补零拉高增益
            double sumSq = 0.0;
            const size_t validSamples = static_cast<size_t>(validFrames) * 2;
            for (size_t i = 0; i < validSamples; ++i) {
                sumSq += static_cast<double>(winIn[i]) * winIn[i];
            }
            const float rms = static_cast<float>(std::sqrt(sumSq / static_cast<double>((std::max<size_t>)(validSamples, 1))));
            const float gain = neri::vocalsep::kTargetRms / (std::max)(rms, neri::vocalsep::kRmsFloor);

            codec.analyze(winIn.data(), gain, specIn.data());
            if (is48k) {
                for (float& v : specIn) v *= specScaleIn;
            }

            if (isModelP) {
                modelP_.InferWindow(specIn.data(), specOut.data());
            } else {
                modelM_.InferWindow(specIn.data(), specOut.data());
            }

            if (cancelFlag.load()) {
                errOut = "任务已取消";
                return false;
            }

            codec.synthesize(specOut.data(), (1.0f / gain) * specScaleOut, winOut.data());

            // 交叉淡化拼接输出
            if (w == 0) {
                std::memcpy(stereoVocalOut.data() + static_cast<size_t>(startFrame) * 2,
                            winOut.data(),
                            static_cast<size_t>(validFrames) * 2 * sizeof(float));
            } else {
                const int ov = (std::min)(overlapFrames, validFrames);
                for (int i = 0; i < ov; ++i) {
                    const float alpha = 0.5f * (1.0f - std::cos(kPi * static_cast<float>(i) / static_cast<float>(overlapFrames)));
                    const float oneMinus = 1.0f - alpha;
                    const size_t dstIdx = static_cast<size_t>(startFrame + i) * 2;
                    const size_t srcIdx = static_cast<size_t>(i) * 2;
                    stereoVocalOut[dstIdx + 0] = stereoVocalOut[dstIdx + 0] * oneMinus + winOut[srcIdx + 0] * alpha;
                    stereoVocalOut[dstIdx + 1] = stereoVocalOut[dstIdx + 1] * oneMinus + winOut[srcIdx + 1] * alpha;
                }
                if (validFrames > ov) {
                    std::memcpy(stereoVocalOut.data() + static_cast<size_t>(startFrame + ov) * 2,
                                winOut.data() + static_cast<size_t>(ov) * 2,
                                static_cast<size_t>(validFrames - ov) * 2 * sizeof(float));
                }
            }

            if (progressCb) progressCb(w + 1, numWindows);
        }

        return true;
    }

    // 立体声分离 -> 混单声道 (L+R)*0.5 -> 重采样至 targetSampleRate (如 16000Hz / 22050Hz)
    bool SeparateStereoToMono(const std::vector<float>& stereoIn,
                              int stereoSampleRate,
                              int targetSampleRate,
                              std::vector<float>& monoOut,
                              const std::atomic<bool>& cancelFlag,
                              const std::function<void(int done, int total)>& progressCb,
                              std::string& errOut) const {
        monoOut.clear();
        std::vector<float> vocalStereo;
        if (!SeparateStereo(stereoIn, stereoSampleRate, vocalStereo, cancelFlag, progressCb, errOut)) {
            return false;
        }
        const size_t frames = vocalStereo.size() / 2;
        std::vector<float> vocalMono(frames);
        for (size_t i = 0; i < frames; ++i) {
            vocalMono[i] = 0.5f * (vocalStereo[2 * i] + vocalStereo[2 * i + 1]);
        }
        vocalStereo.clear();
        vocalStereo.shrink_to_fit();
        return aligner::ResampleMono(vocalMono, stereoSampleRate, targetSampleRate, monoOut, errOut);
    }

private:
    std::wstring loadedDir_;
    NvsModelM modelM_;
    NvsModelP modelP_;
};

// AsyncHttpClient 与 LocalAsrEngine 共用的进程级共享 NVS 实例及互斥锁
struct SharedNvsState {
    std::mutex mu;
    NvsEngine engine;
    std::wstring configuredDir;
    std::string configuredModel = "nvs-m-v1";
    std::wstring vocalCacheDir;
    int maxVocalCacheFiles = 30;  // 0 表示无限制
};

inline SharedNvsState& GetSharedNvs() {
    static SharedNvsState* s = new SharedNvsState();
    return *s;
}

}  // namespace lyricforge::local_asr
