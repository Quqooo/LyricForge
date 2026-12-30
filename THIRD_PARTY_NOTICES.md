# 第三方开源组件与外部模型声明 (Third-Party Notices)

本项目的源码与发行产物包含或按需使用以下第三方组件与公开模型，其版权与许可归各自原作者所有。

## 1. 源码内嵌并静态编译的第三方组件

### 1.1 NeriPlayer（`lyricalign` / `vocalsep` 核心模块）
- **来源**：[cwuom/NeriPlayer](https://github.com/cwuom/NeriPlayer)（训练与导出仓库：[cwuom/neri-vocal-separation](https://github.com/cwuom/neri-vocal-separation)）
- **使用位置**：`native/nla_aligner/lyricalign/`、`native/nla_aligner/vocalsep/`
- **用途**：NLA v3 歌词逐字对齐（CTC、Mel、读音表、分词、重采样）与 NVS 人声分离 FFT / STFT 算法。
- **许可协议**：**GNU General Public License v3.0 (GPL-3.0)**

### 1.2 Shine (3.1.1)
- **来源**：[toots/shine](https://github.com/toots/shine)
- **使用位置**：`native/third_party/shine/`
- **用途**：轻量定点 MP3 编码器（将音频压为单声道 32–48 kbps MP3 供原生音频 LLM 使用）。
- **许可协议**：**GNU Library General Public License v2.0 (LGPL-2.0)**（完整文本见 `native/third_party/shine/COPYING`）

### 1.3 miniaudio
- **来源**：[mackron/miniaudio](https://github.com/mackron/miniaudio)
- **使用位置**：`native/third_party/include/miniaudio.h`
- **用途**：音频解码（MP3 / FLAC / WAV）与重采样。
- **许可协议**：**MIT-0 / Public Domain**

---

## 2. 运行时按需下载并延迟加载的第三方运行库（不随插件发行包分发）

### 2.1 Microsoft ONNX Runtime (1.20.1)
- **来源**：[microsoft/onnxruntime](https://github.com/microsoft/onnxruntime)（`onnxruntime-win-x64-1.20.1.zip`）
- **使用位置**：仓库仅保留官方 C API 头文件（`native/third_party/include/onnxruntime_*.h`）；`onnxruntime.dll` 不内置在仓库与 `.plugin` 发行包中，仅当用户首次下载需要 ONNX 的模型（SenseVoice-small / Silero VAD / Qwen3-ASR）时自动从官方源或镜像按需拉取、解压并校验 SHA-256 至 `<BETTERNCM_PROFILE>\LyricForge\runtime\onnxruntime.dll`，首次推理时再经 `LoadLibraryW` 延迟加载。
- **许可协议**：**MIT License**

### 2.2 MinGW-w64、GCC Runtime & zlib (`libgcc` / `libstdc++` / `libz`)
- **许可协议**：MinGW-w64 CRT（ZPL 2.1 / Public Domain / MIT）；GCC 运行时库（GPLv3 with GCC Runtime Library Exception 3.1）；zlib（zlib License，用于原生侧解压按需下载的运行库 ZIP）。

---

## 3. 构建期工具依赖（不随插件发行包分发）

- **esbuild**（[evanw/esbuild](https://github.com/evanw/esbuild)，**MIT License**）：将前端模块打包为兼容 Chromium 91 的 `dist/main.js`。

---

## 4. 运行时按需下载的外部开源模型（不内置于仓库与发行包）

以下模型均不随本仓库或发行包分发，仅在用户主动点击下载时由客户端从对应上游仓库（或用户所选镜像）按需拉取至本地 `<BETTERNCM_PROFILE>\LyricForge\models\`，使用请遵守各自模型许可条款：

| 模型 | 上游来源 | 许可说明 |
| :--- | :--- | :--- |
| **NLA v3**（`nla-t-v3.pte` / `nla-c-v3.pte` / `nla-pron-v3.bin`） | [cwuom/NeriPlayer (`lyric-alignment-v3`)](https://github.com/cwuom/NeriPlayer/releases/tag/lyric-alignment-v3) | 遵循 NeriPlayer 发布许可 |
| **NVS-M v1 / NVS-P v5**（`nvs-m-v1.pte` / `nvs-p-v5-f16.gguf`） | [cwuom/NeriPlayer (`vocal-separation-v4`)](https://github.com/cwuom/NeriPlayer/releases/tag/vocal-separation-v4) | **CC BY-NC-SA 4.0 / 仅限非商业用途** |
| **SenseVoice-small INT8** | 阿里 FunAudioLLM（经 [k2-fsa/sherpa-onnx](https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17) 导出） | FunAudioLLM / Apache-2.0（以上游模型页为准） |
| **Silero VAD v5** | Silero Team（经 [k2-fsa/sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models) 发布） | **MIT License** |
| **Qwen3-ASR-0.6B INT8** | 阿里 Qwen 团队（经 [sherpa-onnx](https://huggingface.co/csukuangfj2/sherpa-onnx-qwen3-asr-0.6B-int8-2026-03-25) 导出） | **Apache-2.0** |

---

## 5. 运行时按需访问的外部开源词库（不内置于仓库与发行包）

- **AMLL TTML DB**（[amll-dev/amll-ttml-db](https://github.com/amll-dev/amll-ttml-db)）：仅当用户在设置中手动启用 AMLL 逐字歌词库后按需拉取，许可协议为 **CC0-1.0（Public Domain）**。
