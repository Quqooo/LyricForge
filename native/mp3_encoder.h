#pragma once

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>

extern "C" {
#include "third_party/shine/layer3.h"
}

namespace lyricforge {

inline std::string Base64Encode(const uint8_t* data, size_t len) {
    static const char kTable[] =
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    if (!data || len == 0) return "";

    std::string out;
    out.reserve(((len + 2) / 3) * 4);

    size_t i = 0;
    while (i + 3 <= len) {
        uint32_t v = (static_cast<uint32_t>(data[i]) << 16) |
                     (static_cast<uint32_t>(data[i + 1]) << 8) |
                     static_cast<uint32_t>(data[i + 2]);
        out.push_back(kTable[(v >> 18) & 0x3F]);
        out.push_back(kTable[(v >> 12) & 0x3F]);
        out.push_back(kTable[(v >> 6) & 0x3F]);
        out.push_back(kTable[v & 0x3F]);
        i += 3;
    }

    size_t rem = len - i;
    if (rem == 1) {
        uint32_t v = static_cast<uint32_t>(data[i]) << 16;
        out.push_back(kTable[(v >> 18) & 0x3F]);
        out.push_back(kTable[(v >> 12) & 0x3F]);
        out.push_back('=');
        out.push_back('=');
    } else if (rem == 2) {
        uint32_t v = (static_cast<uint32_t>(data[i]) << 16) |
                     (static_cast<uint32_t>(data[i + 1]) << 8);
        out.push_back(kTable[(v >> 18) & 0x3F]);
        out.push_back(kTable[(v >> 12) & 0x3F]);
        out.push_back(kTable[(v >> 6) & 0x3F]);
        out.push_back('=');
    }
    return out;
}

inline std::string Base64Encode(const std::vector<uint8_t>& bytes) {
    return Base64Encode(bytes.data(), bytes.size());
}

inline int16_t FloatToInt16(float sample) {
    if (sample >= 1.0f) return 32767;
    if (sample <= -1.0f) return -32768;
    long v = std::lrintf(sample * 32767.0f);
    if (v > 32767) return 32767;
    if (v < -32768) return -32768;
    return static_cast<int16_t>(v);
}

// 使用 Shine 3.1.1 将单声道 float32 PCM 静态编码为 MP3 字节流
inline bool EncodeMonoPcmToMp3(const std::vector<float>& pcm,
                               int sampleRate,
                               int bitrateKbps,
                               std::vector<uint8_t>& mp3Out,
                               std::string& errOut) {
    mp3Out.clear();
    if (pcm.empty()) {
        errOut = "PCM 输入为空";
        return false;
    }
    if (shine_check_config(sampleRate, bitrateKbps) < 0) {
        errOut = "不支持的 Shine MP3 编码参数 (sampleRate=" +
                 std::to_string(sampleRate) + ", bitrate=" + std::to_string(bitrateKbps) + "kbps)";
        return false;
    }

    shine_config_t cfg;
    std::memset(&cfg, 0, sizeof(cfg));
    shine_set_config_mpeg_defaults(&cfg.mpeg);
    cfg.wave.channels = PCM_MONO;
    cfg.wave.samplerate = sampleRate;
    cfg.mpeg.mode = MONO;
    cfg.mpeg.bitr = bitrateKbps;

    shine_t s = shine_initialise(&cfg);
    if (!s) {
        errOut = "shine_initialise 初始化失败";
        return false;
    }

    const int samplesPerPass = shine_samples_per_pass(s);
    if (samplesPerPass <= 0 || samplesPerPass > SHINE_MAX_SAMPLES) {
        shine_close(s);
        errOut = "shine_samples_per_pass 返回异常帧长";
        return false;
    }

    // 预估输出大小：durationSec * bitrateBytesPerSec + 余量
    double durSec = static_cast<double>(pcm.size()) / static_cast<double>(sampleRate);
    size_t estBytes = static_cast<size_t>(durSec * (bitrateKbps * 1000.0 / 8.0)) + 4096;
    mp3Out.reserve(estBytes);

    std::vector<int16_t> frameBuf(static_cast<size_t>(samplesPerPass), 0);
    const size_t total = pcm.size();
    size_t offset = 0;

    while (offset < total) {
        size_t take = (std::min)(static_cast<size_t>(samplesPerPass), total - offset);
        for (size_t i = 0; i < take; ++i) {
            frameBuf[i] = FloatToInt16(pcm[offset + i]);
        }
        if (take < static_cast<size_t>(samplesPerPass)) {
            std::fill(frameBuf.begin() + take, frameBuf.end(), static_cast<int16_t>(0));
        }

        int written = 0;
        unsigned char* data = shine_encode_buffer_interleaved(s, frameBuf.data(), &written);
        if (data && written > 0) {
            mp3Out.insert(mp3Out.end(), data, data + written);
        }
        offset += take;
    }

    int flushed = 0;
    unsigned char* flushData = shine_flush(s, &flushed);
    if (flushData && flushed > 0) {
        mp3Out.insert(mp3Out.end(), flushData, flushData + flushed);
    }

    shine_close(s);

    if (mp3Out.empty()) {
        errOut = "MP3 编码输出为空";
        return false;
    }
    return true;
}

}  // namespace lyricforge
