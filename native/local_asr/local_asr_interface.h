#pragma once

#include <cstdint>
#include <string>
#include <vector>

namespace lyricforge::local_asr {

struct VadSegment {
    int startMs = 0;
    int endMs = 0;
};

struct LocalAsrLine {
    int startMs = 0;
    int endMs = 0;
    std::string text;
};

// M3 预留：本地人声分离（NVS）纯抽象接口
class IVocalSeparator {
public:
    virtual ~IVocalSeparator() = default;
    virtual bool IsLoaded() const = 0;
    virtual bool Load(const std::wstring& modelDir, std::string& errOut) = 0;
    virtual void Unload() = 0;
    virtual bool SeparateVocals16kMono(const std::vector<float>& mixPcm16k,
                                     std::vector<float>& vocalPcm16k,
                                     std::string& errOut) = 0;
};

// M3 预留：本地语音活动检测（Silero VAD）纯抽象接口
class IVadDetector {
public:
    virtual ~IVadDetector() = default;
    virtual bool IsLoaded() const = 0;
    virtual bool Load(const std::wstring& modelPath, std::string& errOut) = 0;
    virtual void Unload() = 0;
    virtual bool DetectSegments16k(const std::vector<float>& pcm16k,
                                   std::vector<VadSegment>& outSegments,
                                   std::string& errOut) = 0;
};

// M3 预留：本地 ASR（如 Qwen3-ASR-0.6B）纯抽象接口
class ILocalAsrEngine {
public:
    virtual ~ILocalAsrEngine() = default;
    virtual bool IsLoaded() const = 0;
    virtual bool Load(const std::wstring& modelDir, int numThreads, std::string& errOut) = 0;
    virtual void Unload() = 0;
    virtual bool TranscribeSegments(const std::vector<float>& vocalPcm16k,
                                    const std::vector<VadSegment>& segments,
                                    const std::string& langHint,
                                    std::vector<LocalAsrLine>& outLines,
                                    std::string& errOut) = 0;
};

}  // namespace lyricforge::local_asr
