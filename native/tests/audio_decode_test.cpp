// 独立音频解码与 Shine MP3 编码冒烟测试：
// 验证 NCM 容器解密 / miniaudio 解码 -> 立体声 44.1/48kHz 解码 -> 16kHz 单声道重采样 -> Shine 3.1.1 MP3 编码 -> Base64 & MPEG 帧同步头
// 用法: audio_decode_test <audio-file> [<sample-rate>] [<bitrate-kbps>]
#include "../audio_decoder.h"
#include "../mini_json.h"
#include "../mp3_encoder.h"

#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <string>
#include <vector>

static bool SelfTestJson() {
    const std::string sample =
        "{\"method\":\"POST\",\"nested\":\"\\\"key\\\":123\",\"emoji\":\"\\uD83C\\uDFB5\",\"arr\":[true,null,-42.5],\"audioSource\":{\"bitrateKbps\":40}}";
    lyricforge::JsonValue root;
    std::string err;
    if (!lyricforge::JsonParser::Parse(sample, root, &err)) {
        printf("JSON SELF-TEST FAIL: %s\n", err.c_str());
        return false;
    }
    if (root.GetString("method") != "POST" ||
        root.GetString("nested") != "\"key\":123" ||
        root.GetString("emoji") != "\xF0\x9F\x8E\xB5") {
        printf("JSON SELF-TEST VALUE MISMATCH\n");
        return false;
    }
    const auto* arr = root.Find("arr");
    const auto* as = root.Find("audioSource");
    if (!arr || !arr->IsArray() || arr->arrVal.size() != 3 ||
        !arr->arrVal[0].AsBool() || !arr->arrVal[1].IsNull() ||
        std::abs(arr->arrVal[2].AsDouble() - (-42.5)) > 1e-6 ||
        !as || as->GetInt("bitrateKbps") != 40) {
        printf("JSON SELF-TEST ARRAY/OBJ MISMATCH\n");
        return false;
    }
    return true;
}

static std::vector<std::wstring> GetWideArgs(int argc, char** argv) {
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

int main(int argc, char** argv) {
    if (!SelfTestJson()) return 3;
    auto wargs = GetWideArgs(argc, argv);
    if (wargs.size() < 2) {
        printf("usage: audio_decode_test <audio-file> [<sample-rate>] [<bitrate-kbps>]\n");
        return 2;
    }

    int sampleRate = (wargs.size() >= 3) ? _wtoi(wargs[2].c_str()) : 16000;
    int bitrateKbps = (wargs.size() >= 4) ? _wtoi(wargs[3].c_str()) : 40;
    if (sampleRate <= 0) sampleRate = 16000;
    if (bitrateKbps <= 0) bitrateKbps = 40;

    std::vector<float> pcm;
    std::string err;
    if (!aligner::DecodeAudioToMono(wargs[1], sampleRate, pcm, err, /*applyHpf=*/false, /*maxDurationSec=*/600)) {
        printf("DECODE MONO FAIL: %s\n", err.c_str());
        return 1;
    }

    double sumSq = 0.0;
    float peak = 0.0f;
    for (float v : pcm) {
        sumSq += static_cast<double>(v) * v;
        float a = v < 0 ? -v : v;
        if (a > peak) peak = a;
    }
    double rms = std::sqrt(sumSq / static_cast<double>(pcm.size()));
    double seconds = static_cast<double>(pcm.size()) / static_cast<double>(sampleRate);

    // 验证立体声 44.1/48kHz 解码与 miniaudio 16kHz 单声道重采样链路
    int stereoSr = 0;
    std::vector<float> stereoPcm;
    if (!aligner::DecodeAudioToStereo(wargs[1], stereoSr, stereoPcm, err, /*maxDurationSec=*/600)) {
        printf("DECODE STEREO FAIL: %s\n", err.c_str());
        return 1;
    }
    if ((stereoSr != 44100 && stereoSr != 48000) || (stereoPcm.size() % 2) != 0) {
        printf("INVALID STEREO FORMAT: sr=%d samples=%zu\n", stereoSr, stereoPcm.size());
        return 1;
    }
    const size_t stereoFrames = stereoPcm.size() / 2;
    std::vector<float> downmix(stereoFrames);
    for (size_t i = 0; i < stereoFrames; ++i) {
        downmix[i] = 0.5f * (stereoPcm[2 * i] + stereoPcm[2 * i + 1]);
    }
    std::vector<float> resampledMono;
    if (!aligner::ResampleMono(downmix, stereoSr, sampleRate, resampledMono, err)) {
        printf("RESAMPLE MONO FAIL: %s\n", err.c_str());
        return 1;
    }

    std::vector<uint8_t> mp3;
    if (!lyricforge::EncodeMonoPcmToMp3(resampledMono, sampleRate, bitrateKbps, mp3, err)) {
        printf("ENCODE FAIL: %s\n", err.c_str());
        return 1;
    }

    bool validSync = (mp3.size() >= 4) && (mp3[0] == 0xFF) && ((mp3[1] & 0xE0) == 0xE0);
    if (!validSync) {
        printf("INVALID MP3 SYNC HEADER: %02X %02X\n",
               mp3.size() > 0 ? mp3[0] : 0,
               mp3.size() > 1 ? mp3[1] : 0);
        return 1;
    }

    std::string b64 = lyricforge::Base64Encode(mp3);
    printf("OK sr=%d stereoSr=%d stereoFrames=%zu resampledFrames=%zu bitrate=%d frames=%zu seconds=%.3f rms=%.6f peak=%.6f mp3Bytes=%zu b64Bytes=%zu sync=%02X%02X\n",
           sampleRate, stereoSr, stereoFrames, resampledMono.size(), bitrateKbps,
           pcm.size(), seconds, rms, peak, mp3.size(), b64.size(), mp3[0], mp3[1]);
    return 0;
}
