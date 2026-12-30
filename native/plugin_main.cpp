#define WIN32_LEAN_AND_MEAN
#include <windows.h>

#include "mini_json.h"
#include "audio_decoder.h"
#include "ctc_model.h"
#include "aligner.h"
#include "nla_engine.h"
#include "downloader.h"
#include "http_client.h"
#include "audio_tag_writer.h"
#include "local_asr/local_asr_engine.h"
#include "local_asr/local_asr_interface.h"

#include <algorithm>
#include <atomic>
#include <chrono>
#include <condition_variable>
#include <cstdint>
#include <mutex>
#include <sstream>
#include <string>
#include <thread>
#include <unordered_set>
#include <vector>

// BetterNCM II 原生插件 C ABI 定义
namespace BetterNCMNativePlugin {
enum class NativeAPIType {
    Int = 0,
    Boolean = 1,
    Double = 2,
    String = 3,
    VString = 4
};
struct PluginAPI {
    int (*addNativeAPI)(NativeAPIType args[], int argsNum, const char* identifier, char* (*function)(void**));
    const char* betterncmVersion;
    int process_type;
};
}  // namespace BetterNCMNativePlugin

namespace {

using namespace aligner;
using lyricforge::JsonEscape;
using lyricforge::JsonParser;
using lyricforge::JsonValue;

std::wstring Utf8ToWide(const std::string& s) {
    if (s.empty()) return L"";
    int n = MultiByteToWideChar(CP_UTF8, 0, s.c_str(), static_cast<int>(s.size()), nullptr, 0);
    if (n <= 0) return L"";
    std::wstring out(n, L'\0');
    MultiByteToWideChar(CP_UTF8, 0, s.c_str(), static_cast<int>(s.size()), &out[0], n);
    return out;
}

std::string WideToUtf8(const std::wstring& s) {
    if (s.empty()) return "";
    int n = WideCharToMultiByte(CP_UTF8, 0, s.c_str(), static_cast<int>(s.size()), nullptr, 0, nullptr, nullptr);
    if (n <= 0) return "";
    std::string out(n, '\0');
    WideCharToMultiByte(CP_UTF8, 0, s.c_str(), static_cast<int>(s.size()), &out[0], n, nullptr, nullptr);
    return out;
}

std::vector<LyricLineInput> ParseLinesArray(const JsonValue& root, bool unsynced = false) {
    std::vector<LyricLineInput> lines;
    const JsonValue* arr = root.Find("lines");
    if (!arr || !arr->IsArray()) return lines;

    lines.reserve(arr->arrVal.size());
    for (const auto& elem : arr->arrVal) {
        if (!elem.IsObject()) continue;
        LyricLineInput item;
        item.index = elem.GetInt("index", -1);
        item.startMs = elem.GetInt("startMs", 0);
        item.endMs = elem.GetInt("endMs", 0);
        item.text = elem.GetString("text", "");
        if (item.index >= 0 && !item.text.empty() && (unsynced || item.endMs > item.startMs)) {
            lines.push_back(std::move(item));
        }
    }
    return lines;
}

std::vector<DownloadTaskItem> ParseDownloadItems(const JsonValue& root) {
    std::vector<DownloadTaskItem> items;
    const JsonValue* arr = root.Find("files");
    if (!arr || !arr->IsArray()) return items;

    for (const auto& elem : arr->arrVal) {
        if (!elem.IsObject()) continue;
        std::string url = elem.GetString("url", "");
        std::string dest = elem.GetString("destPath", "");
        std::string label = elem.GetString("label", "model");
        std::string extractEntry = elem.GetString("extractEntry", "");
        std::string sha256 = elem.GetString("sha256", "");
        if (!url.empty() && !dest.empty()) {
            DownloadTaskItem item;
            item.url = Utf8ToWide(url);
            item.destPath = Utf8ToWide(dest);
            item.label = std::move(label);
            item.extractEntry = std::move(extractEntry);
            item.expectedSha256 = std::move(sha256);
            items.push_back(std::move(item));
        }
    }
    return items;
}

struct TrackJob {
    int generation = 0;
    std::string songId;
    std::wstring audioPath;
    std::wstring cacheDir;
    std::string langHint;
    bool unsynced = false;
    bool useVocalSep = false;
    std::vector<LyricLineInput> lines;
};

class AlignEngine {
public:
    void SetDllDir(const std::wstring& dir) {
        dllDir_ = dir;
        OrtLoader().SetDllDir(dir);
    }

    void Start() {
        std::lock_guard<std::mutex> lk(mu_);
        if (running_) return;
        running_ = true;
        worker_ = std::thread([this]() { WorkerLoop(); });
    }

    void Stop() {
        {
            std::lock_guard<std::mutex> lk(mu_);
            running_ = false;
            ++generation_;
            nvsCancel_.store(true);
        }
        cv_.notify_all();
        if (worker_.joinable()) worker_.join();
        downloader_.CancelAndJoin();
        model_.Unload();
        nlaEngine_.Unload();
    }

    void Configure(const std::string& modelType, const std::wstring& modelDir, int numThreads, int idleUnloadSec) {
        std::lock_guard<std::mutex> lk(mu_);
        std::string normType = (modelType == "nla_v3") ? "nla_v3" : "sense_voice";
        bool changed = (normType != modelType_) || (modelDir != modelDir_) || (numThreads != numThreads_);
        modelType_ = normType;
        modelDir_ = modelDir;
        if (!modelDir.empty()) {
            if (normType == "nla_v3") nlaDir_ = modelDir;
            else alignSvDir_ = modelDir;
        }
        numThreads_ = (std::max)(1, (std::min)(numThreads, 4));
        idleUnloadSec_ = (std::max)(30, idleUnloadSec);
        if (changed) needReloadModel_ = true;
        cv_.notify_all();
    }

    int Submit(const std::string& songId, const std::wstring& audioPath,
               const std::wstring& cacheDir, int playheadIdx, bool unsynced,
               bool useVocalSep, std::vector<LyricLineInput> lines) {
        std::lock_guard<std::mutex> lk(mu_);
        int gen = ++generation_;
        nvsCancel_.store(true);
        job_ = TrackJob{};
        job_.generation = gen;
        job_.songId = songId;
        job_.audioPath = audioPath;
        job_.cacheDir = cacheDir;
        job_.langHint = DetectLanguageHint(lines);
        job_.unsynced = unsynced;
        job_.useVocalSep = useVocalSep;
        job_.lines = std::move(lines);
        hasJob_ = !job_.lines.empty();
        playheadIdx_ = (std::max)(0, playheadIdx);
        alignedLineIndices_.clear();
        pendingResults_.clear();
        lastPartialAudio_ = false;
        lastAudioDurMs_ = 0;
        lastError_.clear();
        cv_.notify_all();
        return gen;
    }

    void UpdatePlayhead(int idx) {
        std::lock_guard<std::mutex> lk(mu_);
        playheadIdx_ = (std::max)(0, idx);
        cv_.notify_all();
    }

    void Cancel() {
        std::lock_guard<std::mutex> lk(mu_);
        ++generation_;
        nvsCancel_.store(true);
        hasJob_ = false;
        job_ = TrackJob{};
        pendingResults_.clear();
        lastPartialAudio_ = false;
        lastAudioDurMs_ = 0;
        cv_.notify_all();
    }

    void RequestUnload() {
        std::lock_guard<std::mutex> lk(mu_);
        requestUnload_ = true;
        cv_.notify_all();
    }

    void UnloadSync() {
        std::unique_lock<std::mutex> lk(mu_);
        ++generation_;
        nvsCancel_.store(true);
        hasJob_ = false;
        job_ = TrackJob{};
        pendingResults_.clear();
        requestUnload_ = true;
        cv_.notify_all();
        if (running_) {
            unloadCv_.wait(lk, [this]() { return !busy_ && !requestUnload_ && !unloading_; });
        } else {
            requestUnload_ = false;
            model_.Unload();
            nlaEngine_.Unload();
        }
    }

    std::string PollResultsJson() {
        std::lock_guard<std::mutex> lk(mu_);
        std::ostringstream oss;
        oss << "{\"generation\":" << generation_
            << ",\"songId\":\"" << JsonEscape(job_.songId) << "\""
            << ",\"done\":" << (hasJob_ && alignedLineIndices_.size() >= job_.lines.size() ? "true" : "false")
            << ",\"alignedCount\":" << alignedLineIndices_.size()
            << ",\"totalCount\":" << job_.lines.size()
            << ",\"partialAudio\":" << (lastPartialAudio_ ? "true" : "false")
            << ",\"audioDurMs\":" << lastAudioDurMs_
            << ",\"lines\":[";
        for (size_t i = 0; i < pendingResults_.size(); ++i) {
            if (i > 0) oss << ',';
            const auto& r = pendingResults_[i];
            oss << "{\"index\":" << r.index
                << ",\"usedModel\":" << (r.usedModel ? "true" : "false")
                << ",\"words\":[";
            for (size_t j = 0; j < r.words.size(); ++j) {
                if (j > 0) oss << ',';
                const auto& w = r.words[j];
                oss << "{\"w\":\"" << JsonEscape(w.word)
                    << "\",\"t\":" << w.startMs
                    << ",\"d\":" << w.durationMs << "}";
            }
            oss << "]}";
        }
        oss << "]}";
        pendingResults_.clear();
        return oss.str();
    }

    static std::wstring ParentDir(const std::wstring& p) {
        if (p.empty()) return L"";
        std::wstring clean = p;
        while (!clean.empty() && (clean.back() == L'\\' || clean.back() == L'/')) clean.pop_back();
        size_t pos = clean.find_last_of(L"\\/");
        return (pos == std::wstring::npos) ? L"" : clean.substr(0, pos);
    }

    std::string StatusJson(int httpActiveCount, const lyricforge::local_asr::LocalAsrEngine& localAsr) {
        auto dl = downloader_.GetProgress();

        // 快速读取共享 NVS 状态（不阻塞推理线程）
        bool nvsMReady = false, nvsPReady = false;
        bool nvsMLoaded = false, nvsPLoaded = false;
        std::wstring nvsDir = localAsr.GetNvsDir();
        std::wstring vadPath = localAsr.GetVadPath();
        std::wstring svDir = localAsr.GetSvDir();
        std::wstring qwenDir = localAsr.GetQwenAsrDir();
        std::wstring nlaDir;

        std::lock_guard<std::mutex> lk(mu_);
        nlaDir = nlaDir_;
        if (svDir.empty()) svDir = alignSvDir_;

        // 从任意已配置路径推导 modelsRoot 兄弟目录，保证未单独配置 M3 路径时也能正确检查就绪状态
        std::wstring modelsRoot;
        if (!modelDir_.empty()) modelsRoot = ParentDir(modelDir_);
        else if (!nvsDir.empty()) modelsRoot = ParentDir(nvsDir);
        else if (!svDir.empty()) modelsRoot = ParentDir(svDir);
        else if (!qwenDir.empty()) modelsRoot = ParentDir(qwenDir);
        else if (!vadPath.empty()) modelsRoot = ParentDir(ParentDir(vadPath));

        if (!modelsRoot.empty()) {
            if (nlaDir.empty()) nlaDir = modelsRoot + L"\\nla-v3";
            if (svDir.empty()) svDir = modelsRoot + L"\\sense-voice-small";
            if (nvsDir.empty()) nvsDir = modelsRoot + L"\\nvs";
            if (vadPath.empty()) vadPath = modelsRoot + L"\\silero-vad\\silero_vad.onnx";
            if (qwenDir.empty()) qwenDir = modelsRoot + L"\\qwen3-asr-0.6b";
        }

        {
            auto& shared = lyricforge::local_asr::GetSharedNvs();
            std::unique_lock<std::mutex> nvsLk(shared.mu, std::try_to_lock);
            if (nvsLk.owns_lock()) {
                if (nvsDir.empty()) nvsDir = shared.configuredDir;
                nvsMLoaded = shared.engine.IsLoaded("nvs-m-v1");
                nvsPLoaded = shared.engine.IsLoaded("nvs-p-v5");
            }
        }
        nvsMReady = lyricforge::local_asr::NvsEngine::IsModelFilePresent(nvsDir, "nvs-m-v1");
        nvsPReady = lyricforge::local_asr::NvsEngine::IsModelFilePresent(nvsDir, "nvs-p-v5");

        bool nlaReady = NlaEngine::IsFilesPresent(nlaDir);
        bool nlaLoaded = nlaEngine_.IsLoaded();
        bool svReady = IsModelFilesPresent(svDir);
        bool svLoaded = model_.IsLoaded() || localAsr.IsSenseVoiceLoaded();
        bool vadReady = !vadPath.empty() && (GetFileAttributesW(vadPath.c_str()) != INVALID_FILE_ATTRIBUTES);
        bool vadLoaded = localAsr.IsVadLoaded();
        bool qwenReady = lyricforge::local_asr::Qwen3AsrEngine::IsFilesPresent(qwenDir);
        bool qwenLoaded = localAsr.IsQwen3Loaded();

        std::wstring derivedRuntimeDir;
        if (!modelsRoot.empty()) {
            std::wstring forgeRoot = ParentDir(modelsRoot);
            if (!forgeRoot.empty()) derivedRuntimeDir = forgeRoot + L"\\runtime";
        }
        bool ortReady = OrtLoader().IsRuntimePresent(derivedRuntimeDir);
        bool ortLoaded = OrtLoader().IsLoaded();

        bool isNla = (modelType_ == "nla_v3");
        bool ready = isNla ? nlaReady : (IsModelFilesPresent(modelDir_) && ortReady);
        bool loaded = isNla ? nlaLoaded : model_.IsLoaded();
        std::string activeTag = dl.active ? downloadTag_ : "";

        std::ostringstream oss;
        oss << "{\"modelType\":\"" << modelType_ << "\""
            << ",\"modelReady\":" << (ready ? "true" : "false")
            << ",\"modelLoaded\":" << (loaded ? "true" : "false")
            << ",\"busy\":" << (busy_ ? "true" : "false")
            << ",\"generation\":" << generation_
            << ",\"alignedCount\":" << alignedLineIndices_.size()
            << ",\"totalCount\":" << job_.lines.size()
            << ",\"lastError\":\"" << JsonEscape(lastError_) << "\""
            << ",\"httpActiveCount\":" << httpActiveCount
            << ",\"models\":{"
            << "\"onnx_runtime\":{\"ready\":" << (ortReady ? "true" : "false") << ",\"loaded\":" << (ortLoaded ? "true" : "false") << "},"
            << "\"nla_v3\":{\"ready\":" << (nlaReady ? "true" : "false") << ",\"loaded\":" << (nlaLoaded ? "true" : "false") << "},"
            << "\"sense_voice\":{\"ready\":" << (svReady ? "true" : "false") << ",\"loaded\":" << (svLoaded ? "true" : "false") << "},"
            << "\"nvs_m_v1\":{\"ready\":" << (nvsMReady ? "true" : "false") << ",\"loaded\":" << (nvsMLoaded ? "true" : "false") << "},"
            << "\"nvs_p_v5\":{\"ready\":" << (nvsPReady ? "true" : "false") << ",\"loaded\":" << (nvsPLoaded ? "true" : "false") << "},"
            << "\"silero_vad\":{\"ready\":" << (vadReady ? "true" : "false") << ",\"loaded\":" << (vadLoaded ? "true" : "false") << "},"
            << "\"qwen3_asr\":{\"ready\":" << (qwenReady ? "true" : "false") << ",\"loaded\":" << (qwenLoaded ? "true" : "false") << "}"
            << "}"
            << ",\"download\":{\"active\":" << (dl.active ? "true" : "false")
            << ",\"done\":" << (dl.done ? "true" : "false")
            << ",\"failed\":" << (dl.failed ? "true" : "false")
            << ",\"cancelled\":" << (dl.cancelled ? "true" : "false")
            << ",\"tag\":\"" << JsonEscape(activeTag) << "\""
            << ",\"fileIndex\":" << dl.fileIndex
            << ",\"totalFiles\":" << dl.totalFiles
            << ",\"downloaded\":" << dl.downloadedBytes
            << ",\"total\":" << dl.totalBytes
            << ",\"currentFile\":\"" << JsonEscape(dl.currentFile) << "\""
            << ",\"error\":\"" << JsonEscape(dl.error) << "\"}}";
        return oss.str();
    }

    bool StartDownload(std::vector<DownloadTaskItem> items, const std::string& tag = "") {
        {
            std::lock_guard<std::mutex> lk(mu_);
            downloadTag_ = tag;
        }
        bool ok = downloader_.Start(std::move(items));
        if (!ok) {
            std::lock_guard<std::mutex> lk(mu_);
            downloadTag_.clear();
        }
        return ok;
    }

    void CancelDownload() {
        downloader_.Cancel();
    }

private:
    std::wstring dllDir_;
    std::string modelType_ = "nla_v3";
    std::wstring modelDir_;
    std::wstring nlaDir_;
    std::wstring alignSvDir_;
    std::string downloadTag_;
    int numThreads_ = 2;
    int idleUnloadSec_ = 300;
    bool needReloadModel_ = false;
    bool requestUnload_ = false;
    bool unloading_ = false;

    std::mutex mu_;
    std::condition_variable cv_;
    std::condition_variable unloadCv_;
    bool running_ = false;
    bool busy_ = false;
    bool hasJob_ = false;
    int generation_ = 0;
    std::atomic<bool> nvsCancel_{false};
    int playheadIdx_ = 0;
    TrackJob job_;
    std::unordered_set<int> alignedLineIndices_;
    std::vector<LyricLineResult> pendingResults_;
    bool lastPartialAudio_ = false;
    int lastAudioDurMs_ = 0;
    std::string lastError_;

    CtcAcousticModel model_;
    NlaEngine nlaEngine_;
    ModelDownloader downloader_;
    std::thread worker_;

    static bool IsModelFilesPresent(const std::wstring& dir) {
        if (dir.empty()) return false;
        std::wstring m1 = dir + L"\\model.int8.onnx";
        std::wstring m2 = dir + L"\\model.onnx";
        std::wstring tok = dir + L"\\tokens.txt";
        bool hasModel = (GetFileAttributesW(m1.c_str()) != INVALID_FILE_ATTRIBUTES) ||
                        (GetFileAttributesW(m2.c_str()) != INVALID_FILE_ATTRIBUTES);
        bool hasTok = (GetFileAttributesW(tok.c_str()) != INVALID_FILE_ATTRIBUTES);
        return hasModel && hasTok;
    }

    void WorkerLoop() {
        SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_BELOW_NORMAL);

        int decodedGen = -1;
        std::vector<float> pcm;
        auto lastWorkAt = std::chrono::steady_clock::now();

        while (true) {
            TrackJob curJob;
            int curGen = 0;
            int curPlayhead = 0;
            std::string curModelType;
            std::wstring curModelDir;
            int curThreads = 2;
            bool doUnload = false;
            bool doReload = false;

            {
                std::unique_lock<std::mutex> lk(mu_);
                cv_.wait_for(lk, std::chrono::seconds(5), [&]() {
                    return !running_ || requestUnload_ || needReloadModel_ ||
                           (hasJob_ && alignedLineIndices_.size() < job_.lines.size());
                });
                if (!running_) break;

                if (requestUnload_) {
                    requestUnload_ = false;
                    unloading_ = true;
                    doUnload = true;
                } else if (needReloadModel_) {
                    needReloadModel_ = false;
                    doReload = true;
                    curModelType = modelType_;
                    curModelDir = modelDir_;
                    curThreads = numThreads_;
                } else if (!hasJob_ || alignedLineIndices_.size() >= job_.lines.size()) {
                    auto idleSec = std::chrono::duration_cast<std::chrono::seconds>(
                        std::chrono::steady_clock::now() - lastWorkAt).count();
                    if ((model_.IsLoaded() || nlaEngine_.IsLoaded()) && idleSec >= idleUnloadSec_) {
                        unloading_ = true;
                        doUnload = true;
                    } else {
                        continue;
                    }
                } else {
                    curJob = job_;
                    curGen = generation_;
                    curPlayhead = playheadIdx_;
                    curModelType = modelType_;
                    curModelDir = modelDir_;
                    curThreads = numThreads_;
                    busy_ = true;
                }
            }

            if (doUnload) {
                model_.Unload();
                nlaEngine_.Unload();
                pcm.clear();
                pcm.shrink_to_fit();
                decodedGen = -1;
                {
                    std::lock_guard<std::mutex> lk(mu_);
                    unloading_ = false;
                }
                unloadCv_.notify_all();
                continue;
            }
            if (doReload) {
                model_.Unload();
                nlaEngine_.Unload();
                decodedGen = -1;
                continue;
            }

            const bool useNla = (curModelType == "nla_v3");

            // 1. 懒加载所选模型
            if (useNla) {
                if (model_.IsLoaded()) model_.Unload();
                if (!nlaEngine_.IsLoaded()) {
                    std::string err;
                    if (!nlaEngine_.Load(curModelDir, err)) {
                        std::lock_guard<std::mutex> lk(mu_);
                        lastError_ = err;
                        hasJob_ = false;
                        busy_ = false;
                        unloadCv_.notify_all();
                        continue;
                    }
                }
            } else {
                if (nlaEngine_.IsLoaded()) nlaEngine_.Unload();
                if (!model_.IsLoaded()) {
                    std::string err;
                    if (!model_.Load(dllDir_, curModelDir, curThreads, err)) {
                        std::lock_guard<std::mutex> lk(mu_);
                        lastError_ = err;
                        hasJob_ = false;
                        busy_ = false;
                        unloadCv_.notify_all();
                        continue;
                    }
                }
            }

            // 2. 按需解码当前歌曲音频（每首歌仅解码一次）
            if (decodedGen != curGen) {
                pcm.clear();
                std::wstring audioFile = curJob.audioPath;
                if (audioFile.empty() || GetFileAttributesW(audioFile.c_str()) == INVALID_FILE_ATTRIBUTES) {
                    audioFile = FindNcmCacheFile(curJob.cacheDir, Utf8ToWide(curJob.songId));
                }
                if (audioFile.empty()) {
                    Sleep(600);
                    audioFile = FindNcmCacheFile(curJob.cacheDir, Utf8ToWide(curJob.songId));
                }
                std::string err;
                bool decodedOk = false;
                if (!audioFile.empty() && curJob.useVocalSep) {
                    std::wstring nvsDir;
                    std::string nvsModel;
                    std::wstring vCacheDir;
                    size_t maxVocalFiles = lyricforge::local_asr::VocalCache::kMaxVocalCacheFiles;
                    {
                        auto& shared = lyricforge::local_asr::GetSharedNvs();
                        std::lock_guard<std::mutex> nvsLk(shared.mu);
                        nvsDir = shared.configuredDir;
                        nvsModel = shared.configuredModel;
                        vCacheDir = shared.vocalCacheDir;
                        if (shared.maxVocalCacheFiles >= 0) {
                            maxVocalFiles = static_cast<size_t>(shared.maxVocalCacheFiles);
                        }
                    }
                    nvsModel = lyricforge::local_asr::NormalizeNvsModelName(nvsModel);
                    vCacheDir = lyricforge::local_asr::VocalCache::ResolveCacheDir(vCacheDir, nvsDir);

                    if (lyricforge::local_asr::VocalCache::TryLoad(
                            vCacheDir, curJob.songId, audioFile, nvsModel,
                            SenseVoiceFbank::kSampleRate, pcm)) {
                        decodedOk = true;
                    } else if (lyricforge::local_asr::NvsEngine::IsModelFilePresent(nvsDir, nvsModel)) {
                        nvsCancel_.store(false);
                        int stereoSr = 44100;
                        std::vector<float> stereoPcm;
                        std::string stereoErr;
                        if (::aligner::DecodeAudioToStereo(
                                audioFile, stereoSr, stereoPcm, stereoErr, 1800) &&
                            !nvsCancel_.load()) {
                            std::string nvsErr;
                            bool sepOk = false;
                            {
                                auto& shared = lyricforge::local_asr::GetSharedNvs();
                                std::lock_guard<std::mutex> nvsLk(shared.mu);
                                if (!nvsCancel_.load() && shared.engine.Load(nvsDir, nvsModel, nvsErr)) {
                                    sepOk = shared.engine.SeparateStereoToMono(
                                        stereoPcm, stereoSr, SenseVoiceFbank::kSampleRate,
                                        pcm, nvsCancel_, nullptr, nvsErr);
                                }
                            }
                            stereoPcm.clear();
                            stereoPcm.shrink_to_fit();
                            if (sepOk && !nvsCancel_.load() && !pcm.empty()) {
                                lyricforge::local_asr::VocalCache::Save(
                                    vCacheDir, curJob.songId, audioFile, nvsModel,
                                    SenseVoiceFbank::kSampleRate, pcm, maxVocalFiles);
                                decodedOk = true;
                            } else {
                                pcm.clear();
                            }
                        }
                    }
                }
                if (!decodedOk) {
                    if (generation_ != curGen) {
                        std::lock_guard<std::mutex> lk(mu_);
                        busy_ = false;
                        unloadCv_.notify_all();
                        continue;
                    }
                    decodedOk = (!audioFile.empty() && DecodeAudioTo16kMono(audioFile, pcm, err, !useNla));
                }
                if (!decodedOk) {
                    std::lock_guard<std::mutex> lk(mu_);
                    if (generation_ == curGen) {
                        lastError_ = audioFile.empty() ? "未找到本地音频或缓存文件" : err;
                        hasJob_ = false;
                    }
                    busy_ = false;
                    unloadCv_.notify_all();
                    continue;
                }
                decodedGen = curGen;
                const int decodedDurMs = static_cast<int>(pcm.size() * 1000ULL / SenseVoiceFbank::kSampleRate);
                int maxLineStartMs = 0;
                for (const auto& l : curJob.lines) {
                    if (l.startMs > maxLineStartMs) maxLineStartMs = l.startMs;
                }
                const bool decodedPartial = (!curJob.unsynced && decodedDurMs + 500 < maxLineStartMs);
                {
                    std::lock_guard<std::mutex> lk(mu_);
                    if (generation_ == curGen) {
                        lastAudioDurMs_ = decodedDurMs;
                        lastPartialAudio_ = decodedPartial;
                    }
                }
            }

            // 2.5 NLA v3 路径：一次性整首推理 + 双模型核对 + 确定性 DP 求解
            if (useNla) {
                std::vector<LyricLineResult> outAll;
                std::string err;
                bool partialAudio = false;
                if (nlaEngine_.AlignWholeSong(curJob.songId, pcm, curJob.lines, !curJob.unsynced, outAll, err, curThreads, &partialAudio)) {
                    std::lock_guard<std::mutex> lk(mu_);
                    if (generation_ == curGen) {
                        lastPartialAudio_ = partialAudio;
                        for (auto& r : outAll) {
                            alignedLineIndices_.insert(r.index);
                            pendingResults_.push_back(std::move(r));
                        }
                    }
                } else {
                    std::lock_guard<std::mutex> lk(mu_);
                    if (generation_ == curGen) {
                        lastError_ = err;
                        hasJob_ = false;
                    }
                }
                {
                    std::lock_guard<std::mutex> lk(mu_);
                    busy_ = false;
                    unloadCv_.notify_all();
                }
                lastWorkAt = std::chrono::steady_clock::now();
                continue;
            }

            // 3. SenseVoice 分批调度：P0 立即覆盖播放头附近，P1 聚合成 ~18s 窗口
            std::vector<LyricLineInput> batch;
            bool isP0 = false;
            {
                std::lock_guard<std::mutex> lk(mu_);
                if (generation_ != curGen) { busy_ = false; unloadCv_.notify_all(); continue; }
                curPlayhead = playheadIdx_;

                for (const auto& l : curJob.lines) {
                    if (l.index >= curPlayhead && l.index <= curPlayhead + 2 &&
                        alignedLineIndices_.find(l.index) == alignedLineIndices_.end()) {
                        batch.push_back(l);
                    }
                }
                if (!batch.empty()) {
                    isP0 = true;
                } else {
                    const LyricLineInput* anchor = nullptr;
                    int bestDist = 1 << 30;
                    for (const auto& l : curJob.lines) {
                        if (alignedLineIndices_.find(l.index) != alignedLineIndices_.end()) continue;
                        int d = (l.index >= curPlayhead) ? (l.index - curPlayhead) : (curPlayhead - l.index + 500);
                        if (d < bestDist) {
                            bestDist = d;
                            anchor = &l;
                        }
                    }
                    if (anchor) {
                        int winLimitEnd = anchor->startMs + 18000;
                        for (const auto& l : curJob.lines) {
                            if (alignedLineIndices_.find(l.index) != alignedLineIndices_.end()) continue;
                            if (l.startMs >= anchor->startMs && l.endMs <= winLimitEnd && batch.size() < 8) {
                                batch.push_back(l);
                            }
                        }
                        if (batch.empty()) batch.push_back(*anchor);
                    }
                }
            }

            if (batch.empty()) {
                std::lock_guard<std::mutex> lk(mu_);
                busy_ = false;
                unloadCv_.notify_all();
                continue;
            }

            // 4. 截取本批句子的音频窗口 [minStart - 350ms, maxEnd + 350ms]
            int minStart = batch.front().startMs;
            int maxEnd = batch.front().endMs;
            for (const auto& l : batch) {
                if (l.startMs < minStart) minStart = l.startMs;
                if (l.endMs > maxEnd) maxEnd = l.endMs;
            }
            int winStartMs = (std::max)(0, minStart - 350);
            int totalAudioMs = static_cast<int>(pcm.size() * 1000ULL / SenseVoiceFbank::kSampleRate);
            int winEndMs = (std::min)(totalAudioMs, maxEnd + 350);

            std::vector<LyricLineResult> outBatch;
            if (winEndMs - winStartMs >= 200) {
                size_t s0 = static_cast<size_t>(winStartMs) * SenseVoiceFbank::kSampleRate / 1000;
                size_t s1 = (std::min)(pcm.size(), static_cast<size_t>(winEndMs) * SenseVoiceFbank::kSampleRate / 1000);
                std::vector<float> logits;
                int T = 0, V = 0;
                std::string err;
                if (model_.RunWindow(pcm.data() + s0, s1 - s0, curJob.langHint, logits, T, V, err)) {
                    outBatch = AlignWindowLines(batch, winStartMs, model_.FrameStrideMs(), logits, T, V, model_.TokenToId());
                } else {
                    for (const auto& l : batch) {
                        outBatch.push_back(BuildFallbackLine(l, TokenizeLine(l.text, model_.TokenToId())));
                    }
                }
            } else {
                for (const auto& l : batch) {
                    outBatch.push_back(BuildFallbackLine(l, TokenizeLine(l.text, model_.TokenToId())));
                }
            }

            // 5. 提交本批结果
            {
                std::lock_guard<std::mutex> lk(mu_);
                if (generation_ == curGen) {
                    for (auto& r : outBatch) {
                        alignedLineIndices_.insert(r.index);
                        pendingResults_.push_back(std::move(r));
                    }
                }
                busy_ = false;
                unloadCv_.notify_all();
            }
            lastWorkAt = std::chrono::steady_clock::now();

            if (!isP0) Sleep(35);
        }
    }
};

AlignEngine* g_engine = nullptr;
lyricforge::AsyncHttpClient* g_httpClient = nullptr;
lyricforge::local_asr::LocalAsrEngine* g_localAsr = nullptr;
std::wstring g_dllDir;
std::once_flag g_engineStartOnce;
std::once_flag g_httpInitOnce;
std::once_flag g_localAsrInitOnce;

AlignEngine& GetEngine() {
    std::call_once(g_engineStartOnce, []() {
        g_engine = new AlignEngine();
        g_engine->SetDllDir(g_dllDir);
        g_engine->Start();
    });
    return *g_engine;
}

lyricforge::AsyncHttpClient& GetHttpClient() {
    std::call_once(g_httpInitOnce, []() {
        g_httpClient = new lyricforge::AsyncHttpClient();
    });
    return *g_httpClient;
}

lyricforge::local_asr::LocalAsrEngine& GetLocalAsrEngine() {
    std::call_once(g_localAsrInitOnce, []() {
        g_localAsr = new lyricforge::local_asr::LocalAsrEngine();
        g_localAsr->SetDllDir(g_dllDir);
    });
    return *g_localAsr;
}

char* ReturnStr(const std::string& s) {
    thread_local std::string buf;
    buf = s;
    return &buf[0];
}

// BetterNCM II 传参约定：NativeAPIType::String 的 args[i] 为 cef_string_utf16_t*
struct CefStringUtf16 {
    const wchar_t* str;
    size_t length;
    void (*dtor)(wchar_t*);
};

inline bool IsReadableMemory(const void* ptr, size_t bytes) {
    if (!ptr || bytes == 0) return false;
    uintptr_t addr = reinterpret_cast<uintptr_t>(ptr);
    if (addr < 0x10000 || (addr >> 48) != 0) return false;

    size_t checked = 0;
    while (checked < bytes) {
        MEMORY_BASIC_INFORMATION mbi = {};
        if (VirtualQuery(reinterpret_cast<const void*>(addr + checked), &mbi, sizeof(mbi)) == 0) {
            return false;
        }
        if (mbi.State != MEM_COMMIT) return false;
        DWORD prot = mbi.Protect & 0xFF;
        if (prot == PAGE_NOACCESS || (mbi.Protect & PAGE_GUARD) != 0) return false;
        if (prot != PAGE_READONLY && prot != PAGE_READWRITE && prot != PAGE_WRITECOPY &&
            prot != PAGE_EXECUTE_READ && prot != PAGE_EXECUTE_READWRITE && prot != PAGE_EXECUTE_WRITECOPY) {
            return false;
        }
        uintptr_t regionEnd = reinterpret_cast<uintptr_t>(mbi.BaseAddress) + mbi.RegionSize;
        if (regionEnd <= addr + checked) return false;
        size_t avail = regionEnd - (addr + checked);
        checked += avail;
    }
    return true;
}

// 先通过 VirtualQuery 确认 args[idx] 至少覆盖 sizeof(CefStringUtf16) 可读区间，
// 再验证 CefStringUtf16* 结构体指针合法性，仅在明确非 UTF-16 结构时才回退窄字节指针。
std::string ArgStr(void** args, int idx) {
    if (!args || !args[idx]) return "";

    if (IsReadableMemory(args[idx], sizeof(CefStringUtf16))) {
        const auto* cs = static_cast<const CefStringUtf16*>(args[idx]);
        const uintptr_t strPtr = reinterpret_cast<uintptr_t>(cs->str);
        const uintptr_t dtorPtr = reinterpret_cast<uintptr_t>(cs->dtor);
        const bool validDtor = (dtorPtr == 0) || (dtorPtr >= 0x10000 && (dtorPtr >> 48) == 0);

        if (cs->length == 0 && cs->str == nullptr && validDtor) {
            return "";
        }
        if (strPtr >= 0x10000 && (strPtr >> 48) == 0 && (strPtr & 1) == 0 &&
            cs->length <= 32ULL * 1024ULL * 1024ULL && validDtor) {
            if (cs->length == 0) return "";
            size_t byteLen = cs->length * sizeof(wchar_t);
            if (IsReadableMemory(cs->str, byteLen)) {
                return WideToUtf8(std::wstring(cs->str, cs->length));
            }
        }
    }

    if (IsReadableMemory(args[idx], 1)) {
        return std::string(static_cast<const char*>(args[idx]));
    }
    return "";
}

// ── BetterNCM Native API 回调（lyricforge.* 命名空间）────────────────────────
char* ApiConfigure(void** args) {
    auto& eng = GetEngine();
    auto& localAsr = GetLocalAsrEngine();
    std::string json = ArgStr(args, 0);
    JsonValue root;
    if (!JsonParser::Parse(json, root) || !root.IsObject()) {
        return ReturnStr("{\"ok\":false,\"error\":\"invalid json\"}");
    }
    std::string modelType = root.GetString("modelType", "nla_v3");
    std::wstring modelDir = Utf8ToWide(root.GetString("modelDir", ""));
    int threads = root.GetInt("numThreads", 2);
    int idleSec = root.GetInt("idleUnloadSec", 300);
    eng.Configure(modelType, modelDir, threads, idleSec);

    std::wstring explicitRuntimeDir = Utf8ToWide(root.GetString("runtimeDir", ""));
    if (!explicitRuntimeDir.empty()) {
        OrtLoader().SetRuntimeDir(explicitRuntimeDir);
    } else if (!modelDir.empty()) {
        std::wstring mRoot = AlignEngine::ParentDir(modelDir);
        std::wstring fRoot = AlignEngine::ParentDir(mRoot);
        if (!fRoot.empty()) OrtLoader().SetRuntimeDir(fRoot + L"\\runtime");
    }

    // 合并保留语义：仅在请求显式包含 M3 字段时更新，避免部分字段调用覆盖已有 M3 路径
    std::wstring nvsDir, vadPath, svDir, qwenAsrDir;
    std::string nvsModel;
    float vadThreshold = 0.45f;
    bool hasNvsDir = false, hasNvsModel = false, hasVadPath = false;
    bool hasSvDir = false, hasQwenDir = false, hasVadThresh = false;

    if (const JsonValue* v = root.Find("nvsDir")) {
        if (v->IsString() && !v->strVal.empty()) {
            nvsDir = Utf8ToWide(v->strVal);
            hasNvsDir = true;
        }
    }
    if (const JsonValue* v = root.Find("nvsModel")) {
        if (v->IsString() && !v->strVal.empty()) {
            nvsModel = lyricforge::local_asr::NormalizeNvsModelName(v->strVal);
            hasNvsModel = true;
        }
    }
    if (const JsonValue* v = root.Find("vadPath")) {
        if (v->IsString() && !v->strVal.empty()) {
            vadPath = Utf8ToWide(v->strVal);
            hasVadPath = true;
        }
    }
    if (const JsonValue* v = root.Find("svDir")) {
        if (v->IsString() && !v->strVal.empty()) {
            svDir = Utf8ToWide(v->strVal);
            hasSvDir = true;
        }
    } else if (modelType == "sense_voice" && !modelDir.empty() && localAsr.GetSvDir().empty()) {
        svDir = modelDir;
        hasSvDir = true;
    }
    if (const JsonValue* v = root.Find("qwenAsrDir")) {
        if (v->IsString() && !v->strVal.empty()) {
            qwenAsrDir = Utf8ToWide(v->strVal);
            hasQwenDir = true;
        }
    }
    if (const JsonValue* v = root.Find("vadThreshold")) {
        if (v->IsNumber()) {
            vadThreshold = static_cast<float>(v->AsDouble(0.45));
            hasVadThresh = true;
        }
    }

    localAsr.ConfigureMerge(
        hasNvsDir ? &nvsDir : nullptr,
        hasNvsModel ? &nvsModel : nullptr,
        hasVadPath ? &vadPath : nullptr,
        hasSvDir ? &svDir : nullptr,
        hasQwenDir ? &qwenAsrDir : nullptr,
        hasVadThresh ? &vadThreshold : nullptr,
        threads);

    std::wstring vocalCacheDir = Utf8ToWide(root.GetString("vocalCacheDir", ""));
    if (vocalCacheDir.empty() && !modelDir.empty()) {
        std::wstring mRoot = AlignEngine::ParentDir(modelDir);
        std::wstring fRoot = AlignEngine::ParentDir(mRoot);
        if (!fRoot.empty()) vocalCacheDir = fRoot + L"\\vocal_cache";
    }

    bool hasMaxVocalFiles = false;
    int maxVocalFiles = 30;
    if (const JsonValue* v = root.Find("maxVocalCacheFiles")) {
        if (v->IsNumber()) {
            maxVocalFiles = (std::max)(0, v->AsInt(30));
            hasMaxVocalFiles = true;
        }
    }

    if (hasNvsDir || hasNvsModel || !vocalCacheDir.empty() || hasMaxVocalFiles) {
        auto& shared = lyricforge::local_asr::GetSharedNvs();
        std::lock_guard<std::mutex> nvsLk(shared.mu);
        if (hasNvsDir) shared.configuredDir = nvsDir;
        if (hasNvsModel) shared.configuredModel = nvsModel;
        if (!vocalCacheDir.empty()) shared.vocalCacheDir = vocalCacheDir;
        if (hasMaxVocalFiles) shared.maxVocalCacheFiles = maxVocalFiles;
    }

    return ReturnStr("{\"ok\":true}");
}

char* ApiSubmit(void** args) {
    auto& eng = GetEngine();
    std::string json = ArgStr(args, 0);
    JsonValue root;
    if (!JsonParser::Parse(json, root) || !root.IsObject()) {
        return ReturnStr("{\"ok\":false,\"error\":\"invalid json\"}");
    }
    std::string songId = root.GetString("songId", "");
    std::wstring audioPath = Utf8ToWide(root.GetString("audioPath", ""));
    std::wstring cacheDir = Utf8ToWide(root.GetString("cacheDir", ""));
    int playhead = root.GetInt("playheadIdx", 0);
    bool unsynced = root.GetBool("unsynced", false);
    bool useVocalSep = root.GetBool("useVocalSep", false);
    auto lines = ParseLinesArray(root, unsynced);
    int gen = eng.Submit(songId, audioPath, cacheDir, playhead, unsynced, useVocalSep, std::move(lines));
    return ReturnStr("{\"ok\":true,\"generation\":" + std::to_string(gen) + "}");
}

char* ApiPlayhead(void** args) {
    auto& eng = GetEngine();
    int idx = (args && args[0]) ? *static_cast<int*>(args[0]) : 0;
    eng.UpdatePlayhead(idx);
    return ReturnStr("{\"ok\":true}");
}

char* ApiPoll(void**) {
    return ReturnStr(GetEngine().PollResultsJson());
}

char* ApiCancel(void**) {
    GetEngine().Cancel();
    return ReturnStr("{\"ok\":true}");
}

char* ApiStatus(void**) {
    return ReturnStr(GetEngine().StatusJson(GetHttpClient().ActiveCount(), GetLocalAsrEngine()));
}

char* ApiUnload(void**) {
    GetEngine().UnloadSync();
    GetLocalAsrEngine().UnloadSync();
    {
        auto& shared = lyricforge::local_asr::GetSharedNvs();
        std::lock_guard<std::mutex> nvsLk(shared.mu);
        shared.engine.Unload();
    }
    return ReturnStr("{\"ok\":true}");
}

char* ApiDownloadStart(void** args) {
    auto& eng = GetEngine();
    std::string json = ArgStr(args, 0);
    JsonValue root;
    std::string err;
    if (!JsonParser::Parse(json, root, &err) || !root.IsObject()) {
        return ReturnStr("{\"ok\":false,\"error\":\"" + JsonEscape("下载参数 JSON 解析失败: " + err) + "\"}");
    }
    auto items = ParseDownloadItems(root);
    if (items.empty()) {
        return ReturnStr("{\"ok\":false,\"error\":\"下载文件列表为空\"}");
    }
    std::string tag = root.GetString("tag", "");
    bool ok = eng.StartDownload(std::move(items), tag);
    return ReturnStr(ok ? "{\"ok\":true}" : "{\"ok\":false,\"error\":\"启动下载任务失败\"}");
}

char* ApiDownloadCancel(void**) {
    GetEngine().CancelDownload();
    return ReturnStr("{\"ok\":true}");
}

char* ApiFindAudio(void** args) {
    std::string sId = ArgStr(args, 0);
    std::string cDir = ArgStr(args, 1);
    std::wstring found = FindNcmCacheFile(Utf8ToWide(cDir), Utf8ToWide(sId));
    return ReturnStr(WideToUtf8(found));
}

char* ApiHttpStart(void** args) {
    std::string reqJson = ArgStr(args, 0);
    return ReturnStr(GetHttpClient().Start(reqJson));
}

char* ApiHttpPoll(void** args) {
    int reqId = (args && args[0]) ? *static_cast<int*>(args[0]) : 0;
    return ReturnStr(GetHttpClient().Poll(reqId));
}

char* ApiHttpCancel(void** args) {
    int reqId = (args && args[0]) ? *static_cast<int*>(args[0]) : 0;
    return ReturnStr(GetHttpClient().Cancel(reqId));
}

char* ApiLocalAsrStart(void** args) {
    std::string reqJson = ArgStr(args, 0);
    return ReturnStr(GetLocalAsrEngine().StartJob(reqJson));
}

char* ApiLocalAsrPoll(void** args) {
    int jobId = (args && args[0]) ? *static_cast<int*>(args[0]) : 0;
    return ReturnStr(GetLocalAsrEngine().PollJob(jobId));
}

char* ApiLocalAsrCancel(void** args) {
    int jobId = (args && args[0]) ? *static_cast<int*>(args[0]) : 0;
    return ReturnStr(GetLocalAsrEngine().CancelJob(jobId));
}

char* ApiWriteLyricsTag(void** args) {
    std::string reqJson = ArgStr(args, 0);
    JsonValue root;
    std::string err;
    if (!JsonParser::Parse(reqJson, root, &err) || !root.IsObject()) {
        return ReturnStr("{\"ok\":false,\"errorCode\":\"INVALID_JSON\",\"error\":\"参数 JSON 解析失败\"}");
    }
    std::wstring audioPath = Utf8ToWide(root.GetString("audioPath", ""));
    std::string lyrics = root.GetString("lyrics", "");
    auto res = lyricforge::WriteLyricsTagToAudioFile(audioPath, lyrics);
    if (!res.ok) {
        return ReturnStr("{\"ok\":false,\"errorCode\":\"" + JsonEscape(res.errorCode) +
                         "\",\"error\":\"" + JsonEscape(res.error) + "\"}");
    }
    return ReturnStr("{\"ok\":true,\"format\":\"" + JsonEscape(res.format) +
                     "\",\"bytesWritten\":" + std::to_string(res.bytesWritten) + "}");
}

}  // namespace

extern "C" __declspec(dllexport) int BetterNCMPluginMain(BetterNCMNativePlugin::PluginAPI* api) {
    if (!api || !api->addNativeAPI) return 0;

    using T = BetterNCMNativePlugin::NativeAPIType;
    static T args1Str[] = {T::String};
    static T args1Int[] = {T::Int};
    static T args2Str[] = {T::String, T::String};

    api->addNativeAPI(args1Str, 1, "lyricforge.configure", ApiConfigure);
    api->addNativeAPI(args1Str, 1, "lyricforge.submit", ApiSubmit);
    api->addNativeAPI(args1Int, 1, "lyricforge.playhead", ApiPlayhead);
    api->addNativeAPI(nullptr, 0, "lyricforge.poll", ApiPoll);
    api->addNativeAPI(nullptr, 0, "lyricforge.cancel", ApiCancel);
    api->addNativeAPI(nullptr, 0, "lyricforge.status", ApiStatus);
    api->addNativeAPI(nullptr, 0, "lyricforge.unload", ApiUnload);
    api->addNativeAPI(args1Str, 1, "lyricforge.download_start", ApiDownloadStart);
    api->addNativeAPI(nullptr, 0, "lyricforge.download_cancel", ApiDownloadCancel);
    api->addNativeAPI(args2Str, 2, "lyricforge.find_audio", ApiFindAudio);
    api->addNativeAPI(args1Str, 1, "lyricforge.http_start", ApiHttpStart);
    api->addNativeAPI(args1Int, 1, "lyricforge.http_poll", ApiHttpPoll);
    api->addNativeAPI(args1Int, 1, "lyricforge.http_cancel", ApiHttpCancel);
    api->addNativeAPI(args1Str, 1, "lyricforge.local_asr_start", ApiLocalAsrStart);
    api->addNativeAPI(args1Int, 1, "lyricforge.local_asr_poll", ApiLocalAsrPoll);
    api->addNativeAPI(args1Int, 1, "lyricforge.local_asr_cancel", ApiLocalAsrCancel);
    api->addNativeAPI(args1Str, 1, "lyricforge.write_lyrics_tag", ApiWriteLyricsTag);
    return 0;
}

BOOL APIENTRY DllMain(HMODULE hMod, DWORD reason, LPVOID lpvReserved) {
    if (reason == DLL_PROCESS_ATTACH) {
        DisableThreadLibraryCalls(hMod);
        wchar_t buf[MAX_PATH * 2] = {0};
        if (GetModuleFileNameW(hMod, buf, MAX_PATH * 2)) {
            std::wstring p(buf);
            size_t slash = p.find_last_of(L"\\/");
            g_dllDir = (slash == std::wstring::npos) ? L"." : p.substr(0, slash);
        }
    } else if (reason == DLL_PROCESS_DETACH) {
        // 仅在显式 FreeLibrary (lpvReserved == nullptr) 时回收线程与句柄；
        // 进程退出 (lpvReserved != nullptr) 时采用堆分配单例不触发全局析构，彻底避免 OS Loader Lock 下 join() 死锁。
        if (lpvReserved == nullptr) {
            if (g_httpClient) {
                g_httpClient->StopAll();
                delete g_httpClient;
                g_httpClient = nullptr;
            }
            if (g_localAsr) {
                g_localAsr->UnloadSync();
                delete g_localAsr;
                g_localAsr = nullptr;
            }
            {
                auto& shared = lyricforge::local_asr::GetSharedNvs();
                std::lock_guard<std::mutex> nvsLk(shared.mu);
                shared.engine.Unload();
            }
            if (g_engine) {
                g_engine->Stop();
                delete g_engine;
                g_engine = nullptr;
            }
        }
    }
    return TRUE;
}
