#pragma once
#define WIN32_LEAN_AND_MEAN
#include <windows.h>

#include "../audio_decoder.h"
#include "../mini_json.h"
#include "local_asr_interface.h"
#include "nvs_engine.h"
#include "qwen3_asr.h"
#include "sense_voice_asr.h"
#include "silero_vad.h"
#include "vocal_cache.h"

#include <algorithm>
#include <atomic>
#include <cstdint>
#include <memory>
#include <mutex>
#include <sstream>
#include <string>
#include <thread>
#include <unordered_map>
#include <vector>

namespace lyricforge::local_asr {

struct LocalAsrJobConfig {
    std::string songId;
    std::wstring audioPath;
    std::wstring cacheDir;
    std::string asrModel = "sense_voice";  // "sense_voice" | "qwen3_asr"
    std::string langHint = "auto";
    bool useVocalSep = false;
    std::string nvsModel = "nvs-m-v1";
    float vadThreshold = 0.45f;
    int numThreads = 2;

    std::wstring nvsDir;
    std::wstring vocalCacheDir;
    std::wstring vadPath;
    std::wstring svDir;
    std::wstring qwenAsrDir;
};

struct LocalAsrJobState {
    int jobId = 0;
    std::atomic<bool> cancelled{false};
    std::atomic<bool> finished{false};

    std::mutex mu;
    std::string state = "decoding";  // decoding | separating | vad | transcribing | done | cancelled | error
    std::string stageLabel = "正在初始化...";
    int nvsDone = 0;
    int nvsTotal = 0;
    int segDone = 0;
    int segTotal = 0;
    int nextLineIndex = 0;
    std::vector<std::pair<int, LocalAsrLine>> pendingLines;
    std::string errorCode;
    std::string error;
};

class LocalAsrEngine {
public:
    LocalAsrEngine() = default;
    ~LocalAsrEngine() { UnloadSync(); }

    void SetDllDir(const std::wstring& dir) {
        std::lock_guard<std::mutex> lk(cfgMu_);
        dllDir_ = dir;
        vad_.SetDllDir(dir);
        senseVoice_.SetDllDir(dir);
        qwen3Asr_.SetDllDir(dir);
    }

    void ConfigureMerge(const std::wstring* nvsDir,
                        const std::string* nvsModel,
                        const std::wstring* vadPath,
                        const std::wstring* svDir,
                        const std::wstring* qwenAsrDir,
                        const float* vadThreshold,
                        int numThreads) {
        std::lock_guard<std::mutex> lk(cfgMu_);
        if (nvsDir && !nvsDir->empty()) nvsDir_ = *nvsDir;
        if (nvsModel && !nvsModel->empty()) nvsModel_ = NormalizeNvsModelName(*nvsModel);
        if (vadPath && !vadPath->empty()) vadPath_ = *vadPath;
        if (svDir && !svDir->empty()) svDir_ = *svDir;
        if (qwenAsrDir && !qwenAsrDir->empty()) qwenAsrDir_ = *qwenAsrDir;
        if (vadThreshold) vadThreshold_ = (std::max)(0.10f, (std::min)(0.90f, *vadThreshold));
        if (numThreads > 0) numThreads_ = (std::max)(1, (std::min)(numThreads, 4));
    }

    std::wstring GetNvsDir() const { std::lock_guard<std::mutex> lk(cfgMu_); return nvsDir_; }
    std::string GetNvsModel() const { std::lock_guard<std::mutex> lk(cfgMu_); return nvsModel_; }
    std::wstring GetVadPath() const { std::lock_guard<std::mutex> lk(cfgMu_); return vadPath_; }
    std::wstring GetSvDir() const { std::lock_guard<std::mutex> lk(cfgMu_); return svDir_; }
    std::wstring GetQwenAsrDir() const { std::lock_guard<std::mutex> lk(cfgMu_); return qwenAsrDir_; }

    bool IsVadLoaded() const { return vadLoaded_.load(); }
    bool IsSenseVoiceLoaded() const { return svLoaded_.load(); }
    bool IsQwen3Loaded() const { return qwenLoaded_.load(); }

    void UnloadSync() {
        CancelJob(0);
        {
            std::lock_guard<std::mutex> wlk(workerJoinMu_);
            if (worker_.joinable()) worker_.join();
        }
        std::lock_guard<std::mutex> elk(engineMu_);
        vad_.Unload();
        senseVoice_.Unload();
        qwen3Asr_.Unload();
        vadLoaded_.store(false);
        svLoaded_.store(false);
        qwenLoaded_.store(false);
    }

    std::string StartJob(const std::string& reqJson) {
        JsonValue root;
        std::string parseErr;
        if (!JsonParser::Parse(reqJson, root) || !root.IsObject()) {
            return "{\"ok\":false,\"errorCode\":\"INVALID_JSON\",\"error\":\"" +
                   JsonEscape("本地 ASR 请求 JSON 解析失败: " + parseErr) + "\"}";
        }

        LocalAsrJobConfig jobCfg;
        {
            std::lock_guard<std::mutex> lk(cfgMu_);
            jobCfg.nvsDir = nvsDir_;
            jobCfg.nvsModel = nvsModel_;
            jobCfg.vadPath = vadPath_;
            jobCfg.svDir = svDir_;
            jobCfg.qwenAsrDir = qwenAsrDir_;
            jobCfg.vadThreshold = vadThreshold_;
            jobCfg.numThreads = numThreads_;
        }

        jobCfg.songId = root.GetString("songId", "");
        jobCfg.audioPath = Utf8ToWideLocal(root.GetString("audioPath", ""));
        jobCfg.cacheDir = Utf8ToWideLocal(root.GetString("cacheDir", ""));
        std::string asrModel = root.GetString("asrModel", "sense_voice");
        jobCfg.asrModel = (asrModel == "qwen3_asr") ? "qwen3_asr" : "sense_voice";
        jobCfg.langHint = root.GetString("langHint", "auto");
        jobCfg.useVocalSep = root.GetBool("useVocalSep", false);

        std::string nm = root.GetString("nvsModel", "");
        if (!nm.empty()) jobCfg.nvsModel = NormalizeNvsModelName(nm);
        std::string nd = root.GetString("nvsDir", "");
        if (!nd.empty()) jobCfg.nvsDir = Utf8ToWideLocal(nd);
        std::string vcd = root.GetString("vocalCacheDir", "");
        if (!vcd.empty()) jobCfg.vocalCacheDir = Utf8ToWideLocal(vcd);
        std::string vp = root.GetString("vadPath", "");
        if (!vp.empty()) jobCfg.vadPath = Utf8ToWideLocal(vp);
        std::string sd = root.GetString("svDir", "");
        if (!sd.empty()) jobCfg.svDir = Utf8ToWideLocal(sd);
        std::string qd = root.GetString("qwenAsrDir", "");
        if (!qd.empty()) jobCfg.qwenAsrDir = Utf8ToWideLocal(qd);

        if (const JsonValue* vt = root.Find("vadThreshold")) {
            if (vt->IsNumber()) {
                jobCfg.vadThreshold = (std::max)(0.10f, (std::min)(0.90f, static_cast<float>(vt->AsDouble(0.45))));
            }
        }
        int nt = root.GetInt("numThreads", 0);
        if (nt > 0) jobCfg.numThreads = (std::max)(1, (std::min)(nt, 4));

        // 每次仅运行一个重型本地推理任务：先取消旧任务并等待线程退出
        CancelJob(0);
        {
            std::lock_guard<std::mutex> wlk(workerJoinMu_);
            if (worker_.joinable()) worker_.join();

            auto state = std::make_shared<LocalAsrJobState>();
            {
                std::lock_guard<std::mutex> mlk(jobsMu_);
                GcFinishedJobsLocked();
                state->jobId = nextJobId_++;
                state->state = "decoding";
                state->stageLabel = "正在准备解码音频...";
                jobs_[state->jobId] = state;
                activeJobId_ = state->jobId;
            }

            std::wstring dllDirCopy;
            {
                std::lock_guard<std::mutex> clk(cfgMu_);
                dllDirCopy = dllDir_;
            }

            worker_ = std::thread([this, state, jobCfg = std::move(jobCfg), dllDirCopy]() mutable {
                RunJob(state, jobCfg, dllDirCopy);
            });
            return "{\"ok\":true,\"jobId\":" + std::to_string(state->jobId) + "}";
        }
    }

    std::string PollJob(int jobId) {
        std::shared_ptr<LocalAsrJobState> job;
        {
            std::lock_guard<std::mutex> lk(jobsMu_);
            auto it = jobs_.find(jobId);
            if (jobId > 0 && it != jobs_.end()) job = it->second;
        }
        if (!job) {
            return "{\"ok\":false,\"jobId\":" + std::to_string(jobId) +
                   ",\"state\":\"cancelled\",\"stageLabel\":\"\""
                   ",\"nvsDone\":0,\"nvsTotal\":0,\"segDone\":0,\"segTotal\":0"
                   ",\"lines\":[],\"errorCode\":\"NOT_FOUND\",\"error\":\"任务不存在\"}";
        }

        std::string curState, curLabel, curErrCode, curErr;
        int nvsD = 0, nvsT = 0, segD = 0, segT = 0;
        std::vector<std::pair<int, LocalAsrLine>> outLines;
        {
            std::lock_guard<std::mutex> lk(job->mu);
            curState = job->state;
            curLabel = job->stageLabel;
            nvsD = job->nvsDone;
            nvsT = job->nvsTotal;
            segD = job->segDone;
            segT = job->segTotal;
            outLines.swap(job->pendingLines);
            curErrCode = job->errorCode;
            curErr = job->error;
        }

        std::ostringstream oss;
        oss << "{\"ok\":true,\"jobId\":" << jobId
            << ",\"state\":\"" << JsonEscape(curState) << "\""
            << ",\"stageLabel\":\"" << JsonEscape(curLabel) << "\""
            << ",\"nvsDone\":" << nvsD
            << ",\"nvsTotal\":" << nvsT
            << ",\"segDone\":" << segD
            << ",\"segTotal\":" << segT
            << ",\"lines\":[";
        for (size_t i = 0; i < outLines.size(); ++i) {
            if (i > 0) oss << ',';
            oss << "{\"index\":" << outLines[i].first
                << ",\"startMs\":" << outLines[i].second.startMs
                << ",\"endMs\":" << outLines[i].second.endMs
                << ",\"text\":\"" << JsonEscape(outLines[i].second.text) << "\"}";
        }
        oss << "],\"errorCode\":\"" << JsonEscape(curErrCode) << "\""
            << ",\"error\":\"" << JsonEscape(curErr) << "\"}";
        return oss.str();
    }

    std::string CancelJob(int jobId) {
        std::lock_guard<std::mutex> lk(jobsMu_);
        if (jobId == 0) {
            for (auto& kv : jobs_) {
                if (!kv.second->finished.load()) {
                    kv.second->cancelled.store(true);
                }
            }
        } else {
            auto it = jobs_.find(jobId);
            if (it != jobs_.end()) {
                it->second->cancelled.store(true);
            }
        }
        return "{\"ok\":true}";
    }

private:
    mutable std::mutex cfgMu_;
    std::wstring dllDir_;
    std::wstring nvsDir_;
    std::string nvsModel_ = "nvs-m-v1";
    std::wstring vadPath_;
    std::wstring svDir_;
    std::wstring qwenAsrDir_;
    float vadThreshold_ = 0.45f;
    int numThreads_ = 2;

    std::mutex jobsMu_;
    int nextJobId_ = 1;
    int activeJobId_ = 0;
    std::unordered_map<int, std::shared_ptr<LocalAsrJobState>> jobs_;

    std::mutex workerJoinMu_;
    std::thread worker_;

    std::mutex engineMu_;
    SileroVadDetector vad_;
    SenseVoiceAsrEngine senseVoice_;
    Qwen3AsrEngine qwen3Asr_;
    std::atomic<bool> vadLoaded_{false};
    std::atomic<bool> svLoaded_{false};
    std::atomic<bool> qwenLoaded_{false};

    static std::wstring Utf8ToWideLocal(const std::string& s) {
        if (s.empty()) return L"";
        int n = MultiByteToWideChar(CP_UTF8, 0, s.c_str(), static_cast<int>(s.size()), nullptr, 0);
        if (n <= 0) return L"";
        std::wstring out(n, L'\0');
        MultiByteToWideChar(CP_UTF8, 0, s.c_str(), static_cast<int>(s.size()), &out[0], n);
        return out;
    }

    void GcFinishedJobsLocked() {
        if (jobs_.size() <= 16) return;
        for (auto it = jobs_.begin(); it != jobs_.end();) {
            if (it->second->finished.load() && it->first != activeJobId_) {
                it = jobs_.erase(it);
            } else {
                ++it;
            }
        }
    }

    static void FailJob(const std::shared_ptr<LocalAsrJobState>& job,
                        const std::string& code,
                        const std::string& msg) {
        std::lock_guard<std::mutex> lk(job->mu);
        if (job->cancelled.load()) {
            job->state = "cancelled";
            job->stageLabel = "已取消";
        } else {
            job->state = "error";
            job->errorCode = code;
            job->error = msg;
            job->stageLabel = msg;
        }
        job->finished.store(true);
    }

    static void CancelFinishJob(const std::shared_ptr<LocalAsrJobState>& job) {
        std::lock_guard<std::mutex> lk(job->mu);
        job->state = "cancelled";
        job->stageLabel = "已取消";
        job->finished.store(true);
    }

    void RunJob(const std::shared_ptr<LocalAsrJobState>& job,
                const LocalAsrJobConfig& cfg,
                const std::wstring& dllDir) {
        auto updateStage = [&](const std::string& st, const std::string& label) {
            std::lock_guard<std::mutex> lk(job->mu);
            job->state = st;
            job->stageLabel = label;
        };

        if (job->cancelled.load()) { CancelFinishJob(job); return; }

        // 0. 定位本地音频文件或 .uc/.uc! 缓存
        std::wstring audioFile = cfg.audioPath;
        if (audioFile.empty() || GetFileAttributesW(audioFile.c_str()) == INVALID_FILE_ATTRIBUTES) {
            audioFile = aligner::FindNcmCacheFile(cfg.cacheDir, Utf8ToWideLocal(cfg.songId));
        }
        if (audioFile.empty() || GetFileAttributesW(audioFile.c_str()) == INVALID_FILE_ATTRIBUTES) {
            FailJob(job, "AUDIO_NOT_FOUND", "未找到本地音频或网易云缓存文件");
            return;
        }

        // 1. 音频解码 (+ 可选 NVS 人声分离，支持持久化人声缓存复用) -> 16kHz 单声道 PCM
        std::vector<float> pcm16k;
        std::string err;
        if (cfg.useVocalSep) {
            std::wstring vCacheDir = cfg.vocalCacheDir;
            size_t maxVocalFiles = VocalCache::kMaxVocalCacheFiles;
            {
                auto& shared = GetSharedNvs();
                std::lock_guard<std::mutex> nvsLk(shared.mu);
                if (vCacheDir.empty()) vCacheDir = shared.vocalCacheDir;
                if (shared.maxVocalCacheFiles >= 0) {
                    maxVocalFiles = static_cast<size_t>(shared.maxVocalCacheFiles);
                }
            }
            vCacheDir = VocalCache::ResolveCacheDir(vCacheDir, cfg.nvsDir);

            bool cacheHit = VocalCache::TryLoad(
                vCacheDir, cfg.songId, audioFile, cfg.nvsModel, 16000, pcm16k);
            if (cacheHit) {
                std::lock_guard<std::mutex> lk(job->mu);
                job->state = "separating";
                job->nvsDone = 1;
                job->nvsTotal = 1;
                job->stageLabel = "已命中人声分离缓存，复用纯人声...";
            } else {
                if (!NvsEngine::IsModelFilePresent(cfg.nvsDir, cfg.nvsModel)) {
                    FailJob(job, "NVS_MODEL_MISSING", "人声分离模型缺失，请先下载 " + cfg.nvsModel);
                    return;
                }
                updateStage("decoding", "正在解码立体声音频...");
                int stereoSr = 44100;
                std::vector<float> stereoPcm;
                if (!aligner::DecodeAudioToStereo(audioFile, stereoSr, stereoPcm, err, 1200)) {
                    FailJob(job, "AUDIO_DECODE_FAILED", err.empty() ? "音频立体声解码失败" : err);
                    return;
                }
                if (job->cancelled.load()) { CancelFinishJob(job); return; }

                updateStage("separating", "正在进行 NVS 人声分离...");
                bool sepOk = false;
                {
                    auto& shared = GetSharedNvs();
                    std::lock_guard<std::mutex> nvsLk(shared.mu);
                    if (job->cancelled.load()) { CancelFinishJob(job); return; }
                    if (!shared.engine.Load(cfg.nvsDir, cfg.nvsModel, err)) {
                        FailJob(job, "NVS_MODEL_MISSING", err.empty() ? "加载 NVS 模型失败" : err);
                        return;
                    }
                    sepOk = shared.engine.SeparateStereoToMono(
                        stereoPcm, stereoSr, 16000, pcm16k, job->cancelled,
                        [&](int done, int total) {
                            std::lock_guard<std::mutex> lk(job->mu);
                            job->state = "separating";
                            job->nvsDone = done;
                            job->nvsTotal = total;
                            job->stageLabel = "正在进行 NVS 人声分离 (" +
                                              std::to_string(done) + "/" + std::to_string(total) + ")...";
                        },
                        err);
                }
                stereoPcm.clear();
                stereoPcm.shrink_to_fit();

                if (job->cancelled.load()) { CancelFinishJob(job); return; }
                if (!sepOk) {
                    FailJob(job, "NVS_SEPARATION_FAILED", err.empty() ? "NVS 人声分离失败" : err);
                    return;
                }

                // 持久化写入人声分离结果缓存（写入失败不影响本次正常识别；maxVocalFiles == 0 表示无限制）
                VocalCache::Save(vCacheDir, cfg.songId, audioFile, cfg.nvsModel, 16000, pcm16k, maxVocalFiles);
            }
        } else {
            updateStage("decoding", "正在解码 16kHz 音频...");
            if (!aligner::DecodeAudioToMono(audioFile, 16000, pcm16k, err, /*applyHpf=*/false, 1200)) {
                FailJob(job, "AUDIO_DECODE_FAILED", err.empty() ? "音频解码失败" : err);
                return;
            }
            if (job->cancelled.load()) { CancelFinishJob(job); return; }
        }

        // 2. Silero VAD 人声切句
        updateStage("vad", "正在执行 Silero VAD 人声切句...");
        if (cfg.vadPath.empty() || GetFileAttributesW(cfg.vadPath.c_str()) == INVALID_FILE_ATTRIBUTES) {
            FailJob(job, "VAD_MODEL_MISSING", "Silero VAD 模型未下载或缺失");
            return;
        }

        std::vector<VadSegment> segments;
        {
            std::lock_guard<std::mutex> elk(engineMu_);
            if (job->cancelled.load()) { CancelFinishJob(job); return; }
            if (!vad_.LoadWithDllDir(dllDir, cfg.vadPath, err)) {
                vadLoaded_.store(false);
                FailJob(job, "VAD_LOAD_FAILED", err.empty() ? "加载 Silero VAD 失败" : err);
                return;
            }
            vadLoaded_.store(true);
            if (!vad_.DetectSegments16kEx(pcm16k, cfg.vadThreshold, &job->cancelled, segments, err)) {
                if (job->cancelled.load()) { CancelFinishJob(job); return; }
                if (err == "NO_SPEECH_DETECTED" || segments.empty()) {
                    FailJob(job, "NO_SPEECH_DETECTED", "未检测到有效人声片段（可能为纯音乐）");
                } else {
                    FailJob(job, "VAD_FAILED", err);
                }
                return;
            }
        }

        if (job->cancelled.load()) { CancelFinishJob(job); return; }
        if (segments.empty()) {
            FailJob(job, "NO_SPEECH_DETECTED", "未检测到有效人声片段（可能为纯音乐）");
            return;
        }

        {
            std::lock_guard<std::mutex> lk(job->mu);
            job->state = "transcribing";
            job->segDone = 0;
            job->segTotal = static_cast<int>(segments.size());
            job->stageLabel = "正在识别人声句段 (0/" + std::to_string(segments.size()) + ")...";
        }

        // 3. 本地离线 ASR 转写
        std::vector<LocalAsrLine> allLines;
        auto onSegProgress = [&](int done, int total, const LocalAsrLine* maybeLine) {
            std::lock_guard<std::mutex> lk(job->mu);
            job->state = "transcribing";
            job->segDone = done;
            job->segTotal = total;
            job->stageLabel = "正在识别人声句段 (" + std::to_string(done) + "/" + std::to_string(total) + ")...";
            if (maybeLine && !maybeLine->text.empty()) {
                job->pendingLines.emplace_back(job->nextLineIndex++, *maybeLine);
            }
        };

        {
            std::lock_guard<std::mutex> elk(engineMu_);
            if (job->cancelled.load()) { CancelFinishJob(job); return; }

            if (cfg.asrModel == "qwen3_asr") {
                if (svLoaded_.load()) {
                    senseVoice_.Unload();
                    svLoaded_.store(false);
                }
                if (!Qwen3AsrEngine::IsFilesPresent(cfg.qwenAsrDir)) {
                    FailJob(job, "ASR_MODEL_MISSING", "Qwen3-ASR-0.6B 模型未下载或不完整");
                    return;
                }
                if (!qwen3Asr_.LoadWithDllDir(dllDir, cfg.qwenAsrDir, cfg.numThreads, err)) {
                    qwenLoaded_.store(false);
                    FailJob(job, "ASR_LOAD_FAILED", err.empty() ? "加载 Qwen3-ASR 失败" : err);
                    return;
                }
                qwenLoaded_.store(true);
                if (!qwen3Asr_.TranscribeSegmentsEx(pcm16k, segments, cfg.langHint, &job->cancelled,
                                                   onSegProgress, allLines, err)) {
                    if (job->cancelled.load()) { CancelFinishJob(job); return; }
                    FailJob(job, "ASR_FAILED", err.empty() ? "Qwen3-ASR 识别失败" : err);
                    return;
                }
            } else {
                if (qwenLoaded_.load()) {
                    qwen3Asr_.Unload();
                    qwenLoaded_.store(false);
                }
                if (!SenseVoiceAsrEngine::IsFilesPresent(cfg.svDir)) {
                    FailJob(job, "ASR_MODEL_MISSING", "SenseVoice-small 模型未下载或不完整");
                    return;
                }
                if (!senseVoice_.LoadWithDllDir(dllDir, cfg.svDir, cfg.numThreads, err)) {
                    svLoaded_.store(false);
                    FailJob(job, "ASR_LOAD_FAILED", err.empty() ? "加载 SenseVoice 失败" : err);
                    return;
                }
                svLoaded_.store(true);
                if (!senseVoice_.TranscribeSegmentsEx(pcm16k, segments, cfg.langHint, &job->cancelled,
                                                     onSegProgress, allLines, err)) {
                    if (job->cancelled.load()) { CancelFinishJob(job); return; }
                    FailJob(job, "ASR_FAILED", err.empty() ? "SenseVoice 识别失败" : err);
                    return;
                }
            }
        }

        if (job->cancelled.load()) { CancelFinishJob(job); return; }
        if (allLines.empty()) {
            FailJob(job, "NO_SPEECH_DETECTED", "未识别出有效歌词文本");
            return;
        }

        {
            std::lock_guard<std::mutex> lk(job->mu);
            job->state = "done";
            job->stageLabel = "本地识别完成";
            job->finished.store(true);
        }
    }
};

}  // namespace lyricforge::local_asr
