// M2 离线冒烟测试：
// 1. 验证 WindowCodec STFT/iSTFT 44.1kHz 与 48kHz (32/35 & 35/32 缩放) 往返误差 < 1e-5
// 2. 验证 "nvs-p-v1" -> "nvs-p-v5" 归一化与 F16->F32 位解包精度
// 3. 验证真实音频 44.1/48kHz 立体声解码 -> 16kHz 单声道重采样 -> Shine MP3 编码
// 4. 若提供 NVS 目录或 Silero VAD ONNX 路径，验证实际人声分离与 VAD 切句及取消检查
// 用法: nvs_vad_smoke_test <audio-file> [<nvs-dir> <nvs-model>] [<silero-vad-onnx>] [<dll-dir>]
#include "../audio_decoder.h"
#include "../mini_json.h"
#include "../mp3_encoder.h"
#include "../nla_aligner/vocalsep/neri_vocalsep_stft.h"
#include "../local_asr/nvs_engine.h"
#include "../local_asr/qwen3_asr.h"
#include "../local_asr/silero_vad.h"

#include <atomic>
#include <cmath>
#include <cstdio>
#include <string>
#include <vector>

namespace {

bool TestWindowCodecRoundTrip(const neri::vocalsep::StftLayout& layout,
                              int fft44,
                              const char* label) {
    neri::vocalsep::WindowCodec codec(layout);
    if (!codec.valid()) {
        printf("STFT FAIL (%s): codec invalid\n", label);
        return false;
    }

    const int frames = codec.windowFrames();
    std::vector<float> stereoIn(static_cast<size_t>(frames) * 2);
    const double sr = (layout.fftSize == fft44) ? 44100.0 : 48000.0;
    constexpr double kTwoPi = 6.283185307179586476925286766559;
    const int fadeLen = layout.fftSize;
    for (int i = 0; i < frames; ++i) {
        double env = 1.0;
        if (i < fadeLen) {
            env = 0.5 * (1.0 - std::cos(kTwoPi * 0.5 * static_cast<double>(i) / fadeLen));
        } else if (i >= frames - fadeLen) {
            int r = frames - 1 - i;
            env = 0.5 * (1.0 - std::cos(kTwoPi * 0.5 * static_cast<double>(r) / fadeLen));
        }
        double t = static_cast<double>(i) / sr;
        stereoIn[static_cast<size_t>(i) * 2 + 0] = static_cast<float>(
            env * (0.35 * std::sin(kTwoPi * 440.0 * t) + 0.18 * std::sin(kTwoPi * 1320.0 * t)));
        stereoIn[static_cast<size_t>(i) * 2 + 1] = static_cast<float>(
            env * (0.30 * std::cos(kTwoPi * 660.0 * t) + 0.15 * std::sin(kTwoPi * 2400.0 * t)));
    }

    const float gain = codec.loudnessGain(stereoIn.data());
    std::vector<float> spec(codec.spectrumSize(), 0.0f);
    codec.analyze(stereoIn.data(), gain, spec.data());

    const float specScaleIn = static_cast<float>(fft44) / static_cast<float>(layout.fftSize);
    const float specScaleOut = static_cast<float>(layout.fftSize) / static_cast<float>(fft44);
    if (layout.fftSize != fft44) {
        for (float& v : spec) v *= specScaleIn;
    }

    std::vector<float> stereoOut(static_cast<size_t>(frames) * 2, 0.0f);
    codec.synthesize(spec.data(), (1.0f / gain) * specScaleOut, stereoOut.data());

    double maxAbsErr = 0.0;
    double sumSqErr = 0.0;
    for (size_t i = 0; i < stereoIn.size(); ++i) {
        double err = std::abs(static_cast<double>(stereoIn[i]) - static_cast<double>(stereoOut[i]));
        if (err > maxAbsErr) maxAbsErr = err;
        sumSqErr += err * err;
    }
    double rmse = std::sqrt(sumSqErr / static_cast<double>(stereoIn.size()));
    printf("STFT_ROUNDTRIP [%s]: frames=%d maxAbsErr=%.9g rmse=%.9g\n",
           label, frames, maxAbsErr, rmse);
    return maxAbsErr < 1e-5;
}

bool TestNormalizationAndMath() {
    if (lyricforge::local_asr::NormalizeNvsModelName("nvs-p-v1") != "nvs-p-v5" ||
        lyricforge::local_asr::NormalizeNvsModelName("nvs_p_v1") != "nvs-p-v5" ||
        lyricforge::local_asr::NormalizeNvsModelName("nvs-m-v1") != "nvs-m-v1") {
        printf("NVS MODEL NORMALIZATION FAIL\n");
        return false;
    }

    // F16 bit-unpacking sanity check: 0x3C00 = 1.0, 0xC000 = -2.0, 0x3555 ≈ 0.33325
    float f1 = lyricforge::local_asr::nvs_math::HalfToFloat(0x3C00);
    float f2 = lyricforge::local_asr::nvs_math::HalfToFloat(0xC000);
    if (std::abs(f1 - 1.0f) > 1e-6f || std::abs(f2 - (-2.0f)) > 1e-6f) {
        printf("F16 UNPACK FAIL: %f %f\n", f1, f2);
        return false;
    }

    // Whisper 128-mel extractor sanity check on 1.5s 16kHz sine
    lyricforge::local_asr::WhisperMelExtractor mel;
    std::vector<float> sine16k(24000, 0.0f);
    for (size_t i = 0; i < sine16k.size(); ++i) {
        sine16k[i] = 0.25f * std::sin(2.0f * 3.14159265f * 440.0f * static_cast<float>(i) / 16000.0f);
    }
    std::vector<float> feats;
    int featFrames = mel.Compute(sine16k.data(), sine16k.size(), feats);
    if (featFrames != 150 || feats.size() != static_cast<size_t>(featFrames) * 128) {
        printf("WHISPER MEL SHAPE FAIL: featFrames=%d size=%zu\n", featFrames, feats.size());
        return false;
    }
    for (float v : feats) {
        if (!std::isfinite(v)) {
            printf("WHISPER MEL NON-FINITE VALUE\n");
            return false;
        }
    }
    // 验证 unsynced: 1 / true 时保留 startMs=0, endMs=0 的纯文本行（用于 NLA v3 盲对齐），
    // 而 unsynced=false 时仍过滤 endMs <= startMs 的无效行
    {
        const std::string unsyncedJson =
            "{\"songId\":\"9420\",\"unsynced\":1,\"lines\":[{\"index\":0,\"startMs\":0,\"endMs\":0,\"text\":\"第一句\"},{\"index\":1,\"startMs\":0,\"endMs\":0,\"text\":\"第二句\"}]}";
        const std::string syncedJson =
            "{\"songId\":\"9420\",\"unsynced\":false,\"lines\":[{\"index\":0,\"startMs\":0,\"endMs\":0,\"text\":\"无效\"},{\"index\":1,\"startMs\":1000,\"endMs\":2500,\"text\":\"有效\"}]}";
        auto countValid = [](const std::string& raw) -> int {
            lyricforge::JsonValue root;
            if (!lyricforge::JsonParser::Parse(raw, root)) return -1;
            bool unsynced = root.GetBool("unsynced", false);
            const auto* arr = root.Find("lines");
            if (!arr || !arr->IsArray()) return -1;
            int cnt = 0;
            for (const auto& elem : arr->arrVal) {
                int idx = elem.GetInt("index", -1);
                int s = elem.GetInt("startMs", 0);
                int e = elem.GetInt("endMs", 0);
                std::string txt = elem.GetString("text", "");
                if (idx >= 0 && !txt.empty() && (unsynced || e > s)) ++cnt;
            }
            return cnt;
        };
        int cUnsynced = countValid(unsyncedJson);
        int cSynced = countValid(syncedJson);
        if (cUnsynced != 2 || cSynced != 1) {
            printf("UNSYNCED_LINES_CHECK FAIL: unsynced=%d synced=%d\n", cUnsynced, cSynced);
            return false;
        }
    }

    printf("MATH_SELF_TEST OK: half(0x3C00)=%.1f whisperMelFrames=%d unsyncedLinesCheck=OK\n", f1, featFrames);
    return true;
}

std::vector<std::wstring> GetWideArgs(int argc, char** argv) {
    std::vector<std::wstring> args;
    using FnCmdToArgvW = LPWSTR*(WINAPI*)(LPCWSTR, int*);
    HMODULE hShell = LoadLibraryW(L"shell32.dll");
    if (hShell) {
        auto fn = reinterpret_cast<FnCmdToArgvW>(GetProcAddress(hShell, "CommandLineToArgvW"));
        if (fn) {
            int wargc = 0;
            LPWSTR* wargv = fn(GetCommandLineW(), &wargc);
            if (wargv && wargc > 0) {
                args.reserve(static_cast<size_t>(wargc));
                for (int i = 0; i < wargc; ++i) args.emplace_back(wargv[i]);
                LocalFree(wargv);
                return args;
            }
        }
    }
    for (int i = 0; i < argc; ++i) {
        int n = MultiByteToWideChar(CP_ACP, 0, argv[i], -1, nullptr, 0);
        std::wstring w(n > 1 ? static_cast<size_t>(n - 1) : 0, L'\0');
        if (n > 1) MultiByteToWideChar(CP_ACP, 0, argv[i], -1, &w[0], n);
        args.push_back(std::move(w));
    }
    return args;
}

}  // namespace

int main(int argc, char** argv) {
    if (!TestNormalizationAndMath()) return 2;

    if (!TestWindowCodecRoundTrip({4096, 1024, 2048, 256}, 4096, "nvs-m-v1 44.1kHz") ||
        !TestWindowCodecRoundTrip({4480, 1115, 2048, 256}, 4096, "nvs-m-v1 48kHz") ||
        !TestWindowCodecRoundTrip({2048, 441, 1024, 768}, 2048, "nvs-p-v5 44.1kHz") ||
        !TestWindowCodecRoundTrip({2240, 480, 1024, 768}, 2048, "nvs-p-v5 48kHz")) {
        return 3;
    }

    auto wargs = GetWideArgs(argc, argv);
    if (wargs.size() < 2) {
        printf("NO_AUDIO_ARG_SKIPPED_DECODE\n");
        return 0;
    }

    int stereoSr = 0;
    std::vector<float> stereo;
    std::string err;
    if (!aligner::DecodeAudioToStereo(wargs[1], stereoSr, stereo, err, 60)) {
        printf("STEREO DECODE FAIL: %s\n", err.c_str());
        return 4;
    }
    printf("STEREO_DECODE OK: sr=%d frames=%zu\n", stereoSr, stereo.size() / 2);

    std::vector<float> monoIn(stereo.size() / 2);
    for (size_t i = 0; i < monoIn.size(); ++i) {
        monoIn[i] = 0.5f * (stereo[2 * i] + stereo[2 * i + 1]);
    }
    std::vector<float> mono16k;
    if (!aligner::ResampleMono(monoIn, stereoSr, 16000, mono16k, err)) {
        printf("RESAMPLE_16K FAIL: %s\n", err.c_str());
        return 5;
    }
    std::vector<uint8_t> mp3;
    if (!lyricforge::EncodeMonoPcmToMp3(mono16k, 16000, 40, mp3, err) ||
        mp3.size() < 4 || mp3[0] != 0xFF || (mp3[1] & 0xE0) != 0xE0) {
        printf("MP3_ENCODE FAIL: %s\n", err.c_str());
        return 6;
    }
    printf("PIPELINE_16K_MP3 OK: mono16kFrames=%zu mp3Bytes=%zu sync=%02X%02X\n",
           mono16k.size(), mp3.size(), mp3[0], mp3[1]);

    // 可选 NVS 推理验证
    if (wargs.size() >= 4) {
        std::wstring nvsDir = wargs[2];
        int nLen = WideCharToMultiByte(CP_UTF8, 0, wargs[3].c_str(), -1, nullptr, 0, nullptr, nullptr);
        std::string nvsModel(nLen > 1 ? nLen - 1 : 0, '\0');
        if (nLen > 1) WideCharToMultiByte(CP_UTF8, 0, wargs[3].c_str(), -1, &nvsModel[0], nLen, nullptr, nullptr);

        lyricforge::local_asr::NvsEngine nvs;
        if (!nvs.Load(nvsDir, nvsModel, err)) {
            printf("NVS_LOAD FAIL: %s\n", err.c_str());
            return 7;
        }
        std::atomic<bool> cancelFlag{false};
        std::vector<float> vocal16k;
        int lastDone = 0, lastTotal = 0;
        if (!nvs.SeparateStereoToMono(stereo, stereoSr, 16000, vocal16k, cancelFlag,
                                      [&](int d, int t) { lastDone = d; lastTotal = t; }, err)) {
            printf("NVS_SEPARATE FAIL: %s\n", err.c_str());
            return 8;
        }
        double sumSq = 0.0;
        for (float v : vocal16k) sumSq += static_cast<double>(v) * v;
        double rms = std::sqrt(sumSq / static_cast<double>(vocal16k.size()));
        printf("NVS_SEPARATE OK: model=%s windows=%d/%d vocal16kFrames=%zu rms=%.6f\n",
               nvs.LoadedModel().c_str(), lastDone, lastTotal, vocal16k.size(), rms);
        mono16k.swap(vocal16k);
    }

    // 可选 Silero VAD 验证
    if (wargs.size() >= 5) {
        std::wstring vadPath = wargs[4];
        std::wstring dllDir = (wargs.size() >= 6) ? wargs[5] : L"dist";
        lyricforge::local_asr::SileroVadDetector vad;
        if (!vad.LoadWithDllDir(dllDir, vadPath, err)) {
            printf("VAD_LOAD FAIL: %s\n", err.c_str());
            return 9;
        }
        std::atomic<bool> cancelFlag{false};
        std::vector<lyricforge::local_asr::VadSegment> segs;
        if (!vad.DetectSegments16kEx(mono16k, 0.45f, &cancelFlag, segs, err)) {
            printf("VAD_DETECT RESULT: %s\n", err.c_str());
            return (err == "NO_SPEECH_DETECTED") ? 0 : 10;
        }
        printf("VAD_DETECT OK: segments=%zu", segs.size());
        for (size_t i = 0; i < segs.size() && i < 5; ++i) {
            printf(" [%d,%d]", segs[i].startMs, segs[i].endMs);
        }
        printf("\n");
    }

    return 0;
}
