#pragma once
#include <algorithm>
#include <cmath>
#include <complex>
#include <cstdint>
#include <vector>

namespace aligner {

// 与 sherpa-onnx SenseVoice 完全一致的 Kaldi 80维 Fbank + LFR(7, 6) + CMVN 特征提取器
class SenseVoiceFbank {
public:
    static constexpr int kSampleRate = 16000;
    static constexpr int kFrameLength = 400;   // 25ms
    static constexpr int kFrameShift = 160;    // 10ms
    static constexpr int kFftSize = 512;
    static constexpr int kNumBins = kFftSize / 2 + 1;
    static constexpr int kNumMels = 80;
    static constexpr float kPreemph = 0.97f;
    static constexpr float kLowFreq = 20.0f;
    static constexpr float kHighFreq = 8000.0f;

    SenseVoiceFbank() {
        InitHammingWindow();
        InitMelFilterbank();
    }

    // 输入 pcm 为 [-1, 1] 16kHz 单声道；输出 outFeats 形状为 [outFrames, 80 * lfrWindow]
    int ComputeLfrCmvn(const float* pcm, size_t numSamples,
                       int lfrWindow, int lfrShift,
                       const std::vector<float>& negMean,
                       const std::vector<float>& invStddev,
                       std::vector<float>& outFeats) const {
        outFeats.clear();
        if (!pcm || numSamples < static_cast<size_t>(kFrameLength)) return 0;

        const int numRawFrames = static_cast<int>((numSamples - kFrameLength) / kFrameShift) + 1;
        if (numRawFrames <= 0) return 0;

        std::vector<float> raw(static_cast<size_t>(numRawFrames) * kNumMels);
        std::vector<float> frame(kFrameLength);
        std::vector<std::complex<float>> fftBuf(kFftSize);
        std::vector<float> power(kNumBins);

        for (int t = 0; t < numRawFrames; ++t) {
            const float* src = pcm + static_cast<size_t>(t) * kFrameShift;
            // Kaldi SenseVoice 期望 16-bit 量化幅度 [-32768, 32768]
            double mean = 0.0;
            for (int i = 0; i < kFrameLength; ++i) {
                frame[i] = src[i] * 32768.0f;
                mean += frame[i];
            }
            float fMean = static_cast<float>(mean / kFrameLength);
            for (int i = 0; i < kFrameLength; ++i) frame[i] -= fMean;

            // 预加重（逆序避免覆盖）
            for (int i = kFrameLength - 1; i > 0; --i) {
                frame[i] -= kPreemph * frame[i - 1];
            }
            frame[0] *= (1.0f - kPreemph);

            // 加 Hamming 窗并零填充至 512
            for (int i = 0; i < kFrameLength; ++i) {
                fftBuf[i] = std::complex<float>(frame[i] * window_[i], 0.0f);
            }
            for (int i = kFrameLength; i < kFftSize; ++i) {
                fftBuf[i] = std::complex<float>(0.0f, 0.0f);
            }

            Fft512(fftBuf.data());

            for (int k = 0; k < kNumBins; ++k) {
                float re = fftBuf[k].real();
                float im = fftBuf[k].imag();
                power[k] = re * re + im * im;
            }

            float* dst = raw.data() + static_cast<size_t>(t) * kNumMels;
            for (int m = 0; m < kNumMels; ++m) {
                const auto& filt = melFilters_[m];
                float energy = 0.0f;
                for (int k = filt.startBin; k < filt.endBin; ++k) {
                    energy += power[k] * filt.weights[k - filt.startBin];
                }
                if (energy < 1.1920929e-7f) energy = 1.1920929e-7f;
                dst[m] = std::log(energy);
            }
        }

        // LFR 拼接：与 sherpa-onnx ApplyLFR 完全一致
        const int leftPad = (lfrWindow - 1) / 2;
        const int paddedFrames = numRawFrames + leftPad;
        const int outFrames = static_cast<int>(std::ceil(static_cast<double>(numRawFrames) / lfrShift));
        const int outDim = kNumMels * lfrWindow;
        outFeats.resize(static_cast<size_t>(outFrames) * outDim);

        for (int i = 0; i < outFrames; ++i) {
            float* dst = outFeats.data() + static_cast<size_t>(i) * outDim;
            for (int w = 0; w < lfrWindow; ++w) {
                int idx = i * lfrShift + w - leftPad;
                if (idx < 0) idx = 0;
                if (idx >= numRawFrames) idx = numRawFrames - 1;
                const float* src = raw.data() + static_cast<size_t>(idx) * kNumMels;
                std::copy(src, src + kNumMels, dst + w * kNumMels);
            }
            // CMVN
            if (static_cast<int>(negMean.size()) == outDim && static_cast<int>(invStddev.size()) == outDim) {
                for (int d = 0; d < outDim; ++d) {
                    dst[d] = (dst[d] + negMean[d]) * invStddev[d];
                }
            }
        }
        (void)paddedFrames;
        return outFrames;
    }

private:
    struct MelFilter {
        int startBin = 0;
        int endBin = 0;
        std::vector<float> weights;
    };

    std::vector<float> window_;
    std::vector<MelFilter> melFilters_;

    static float HzToMel(float hz) {
        return 1127.0f * std::log(1.0f + hz / 700.0f);
    }

    void InitHammingWindow() {
        window_.resize(kFrameLength);
        const double pi2 = 2.0 * 3.14159265358979323846;
        for (int i = 0; i < kFrameLength; ++i) {
            window_[i] = static_cast<float>(0.54 - 0.46 * std::cos(pi2 * i / (kFrameLength - 1)));
        }
    }

    void InitMelFilterbank() {
        melFilters_.resize(kNumMels);
        const float melLow = HzToMel(kLowFreq);
        const float melHigh = HzToMel(kHighFreq);
        const float melDelta = (melHigh - melLow) / (kNumMels + 1);
        const float fftBinWidth = static_cast<float>(kSampleRate) / kFftSize;

        for (int m = 0; m < kNumMels; ++m) {
            float leftMel = melLow + m * melDelta;
            float centerMel = melLow + (m + 1) * melDelta;
            float rightMel = melLow + (m + 2) * melDelta;

            int firstBin = -1, lastBin = -1;
            std::vector<float> tmp(kNumBins, 0.0f);
            for (int k = 0; k < kNumBins; ++k) {
                float mel = HzToMel(k * fftBinWidth);
                if (mel > leftMel && mel < rightMel) {
                    float w = (mel <= centerMel)
                        ? (mel - leftMel) / (centerMel - leftMel)
                        : (rightMel - mel) / (rightMel - centerMel);
                    tmp[k] = w;
                    if (firstBin < 0) firstBin = k;
                    lastBin = k + 1;
                }
            }
            if (firstBin >= 0 && lastBin > firstBin) {
                melFilters_[m].startBin = firstBin;
                melFilters_[m].endBin = lastBin;
                melFilters_[m].weights.assign(tmp.begin() + firstBin, tmp.begin() + lastBin);
            }
        }
    }

    // 原地 Radix-2 Cooley-Tukey FFT (N = 512)
    static void Fft512(std::complex<float>* a) {
        const int n = kFftSize;
        for (int i = 1, j = 0; i < n; ++i) {
            int bit = n >> 1;
            for (; j & bit; bit >>= 1) j ^= bit;
            j ^= bit;
            if (i < j) std::swap(a[i], a[j]);
        }
        const float pi = 3.14159265358979323846f;
        for (int len = 2; len <= n; len <<= 1) {
            float ang = -2.0f * pi / len;
            std::complex<float> wlen(std::cos(ang), std::sin(ang));
            for (int i = 0; i < n; i += len) {
                std::complex<float> w(1.0f, 0.0f);
                int half = len >> 1;
                for (int j = 0; j < half; ++j) {
                    auto u = a[i + j];
                    auto v = a[i + j + half] * w;
                    a[i + j] = u + v;
                    a[i + j + half] = u - v;
                    w *= wlen;
                }
            }
        }
    }
};

}  // namespace aligner
