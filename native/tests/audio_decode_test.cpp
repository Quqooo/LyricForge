// 独立音频解码与 Shine MP3 编码冒烟测试：
// 验证 NCM 容器解密 / miniaudio 解码 -> 16kHz 单声道 PCM -> Shine 3.1.1 MP3 编码 -> Base64 & MPEG 帧同步头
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

int wmain(int argc, wchar_t** argv) {
    if (!SelfTestJson()) return 3;
    if (argc < 2) {
        wprintf(L"usage: audio_decode_test <audio-file> [<sample-rate>] [<bitrate-kbps>]\n");
        return 2;
    }

    int sampleRate = (argc >= 3) ? _wtoi(argv[2]) : 16000;
    int bitrateKbps = (argc >= 4) ? _wtoi(argv[3]) : 40;
    if (sampleRate <= 0) sampleRate = 16000;
    if (bitrateKbps <= 0) bitrateKbps = 40;

    std::vector<float> pcm;
    std::string err;
    if (!aligner::DecodeAudioToMono(argv[1], sampleRate, pcm, err, /*applyHpf=*/false, /*maxDurationSec=*/600)) {
        printf("DECODE FAIL: %s\n", err.c_str());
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

    std::vector<uint8_t> mp3;
    if (!lyricforge::EncodeMonoPcmToMp3(pcm, sampleRate, bitrateKbps, mp3, err)) {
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
    printf("OK sr=%d bitrate=%d frames=%zu seconds=%.3f rms=%.6f peak=%.6f mp3Bytes=%zu b64Bytes=%zu sync=%02X%02X\n",
           sampleRate, bitrateKbps, pcm.size(), seconds, rms, peak,
           mp3.size(), b64.size(), mp3[0], mp3[1]);
    return 0;
}
