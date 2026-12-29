# LyricForge

面向 **网易云音乐 3.x (x64 · BetterNCM)** 的综合歌词增强插件，集 **歌词生成（云端 ASR + 本地离线 ASR + 原生音频 LLM）、20ms 逐字对齐、智能流式翻译与音译、语法高亮手动编辑与本地音频元数据写入** 于一体。

## 核心特性

### 1. 歌词生成（三路线可选）
- **云端 ASR 路线**：
  - 支持 **OpenAI 兼容**（`/audio/transcriptions`）、**Deepgram**（`/v1/listen`）与 **ElevenLabs Scribe**（`/v1/speech-to-text`）三种云端语音转写协议。
  - 可配合 NVS 人声分离去伴奏与可选 LLM 润色断句，完成后自动衔接 NLA v3 生成 20ms 逐字时间轴。
- **本地离线 ASR 路线**：
  - **可选人声分离前处理（NeriPlayer NVS）**：支持标准档 `NVS-M v1`（~25.4 MB）与极致档 `NVS-P v5`（~200.6 MB，SDR 10.90 dB），保留 44.1/48 kHz 立体声 STFT/iSTFT 复数掩码分离，可同时用于云端 ASR、本地 ASR 与原生音频 LLM 生成前去伴奏；分离后的人声自动缓存至磁盘，重新生成时直接复用。
  - **Silero VAD v5 切句**：切除纯前奏/间奏，避免 ASR 幻觉并输出带粗时间边界的人声句段，配合智能长句切分与可选 LLM 润色断句。
  - **双本地离线 ASR 模型**：支持 `Qwen3-ASR-0.6B INT8`（多语高精度）与 `SenseVoice-small INT8`（复用对齐模型，极速），均按需下载、支持分段进度与随时取消。
- **原生音频 LLM 路线**：
  - 不做模型白名单限制，直接通过原生 WinHTTP 通道向所配模型发送轻量 MP3 音频（单声道 32–48 kbps，Shine 原生编码），若接口拒绝音频输入则给出明确提示。
- **自动与手动触发**：支持「无歌词且非纯音乐时自动生成」（默认关闭）以及「手动强制生成」（不忽略纯音乐，应对官方误标纯音乐的场景）；生成后自动串联 **NLA v3 无时间轴盲对齐**，并按需衔接流式翻译与音译。

### 2. 智能流式翻译与音译
- **4 大主流 LLM 协议**：原生支持 **OpenAI Chat Completions 兼容**、**OpenAI Responses API**、**Google Gemini 原生**、**Anthropic Messages**，全部经 Native DLL (`WinHTTP`) 异步流式转发，绕过 CEF 91 CORS 限制，支持系统代理与自定义 HTTP/HTTPS 代理。
- **显式思考等级控制**：各 LLM 端点均支持显式指定思考等级（关闭 / 低 / 中 / 高 / 跟随模型默认），不支持该参数的接口自动回退。
- **正向外语判定**：以“是否存在多句（默认 `>= 2` 句，可配）明确非中文外语内容”触发自动翻译/音译，自动模式忽略纯音乐；手动强制翻译/重译、音译/重生成均不忽略纯音乐。
- **单次合并请求**：共用模型且同时需要译文与音译时，自动合并为单次 `[行号|T]` / `[行号|R]` 流式请求（若音译勾选独立端点则自动拆分）。
- **自由提示词 + 锁定格式**：不设冗余的源/目标语言下拉项，风格与目标语言完全由用户自定义提示词控制，仅末尾限定结构化输出格式的指令不可编辑。
- **可选附带音频辅助**：翻译/音译可选附带压缩 MP3 音频辅助理解风格与情绪（默认关闭，遇模型不支持自动无缝回退纯文本）。

### 3. 20ms 逐字对齐与实时流式推送
- **双对齐模型**：集成 **NLA v3**（默认，~8.6 MB，中/粤/英/日歌声专精，支持无时间轴盲对齐与全局 LRC 偏移自动纠偏）与 **SenseVoice-small INT8**（~228 MB，含韩语）。
- **空行保留与占位调和**：全链路保留歌词中的空行与间奏时间轴；若对齐后的逐字结束时间占用下一句空行，自动后移并缩减空行时长，仅完全占用时移除该空行，缓存回放合成的 `yrc` 同样保留间奏空行。
- **缓存监听与 0ms 回放**：支持流式音频缓存监听补算（兼容 `.idx` 延迟刷新探测）、跨模型逐字缓存回退复用、下一首空闲预对齐，以及 `fetch` 源头歌词响应合成注入（命中缓存 0ms 秒出）。
- **双粒度流式上屏**：正式接入 `RNPN-Native` 统一接口 `window.RNPN.lyrics`（`snapshot` / `patch` / `replace`），通用页可切换 **逐字 / 逐句** 流式推送粒度；生成、润色、翻译、音译与对齐均在可更新的第一时间增量上屏；网易云原生及 `RefinedNowPlayingNext`、`LyricBarNext` 等插件自动采用通用逐句更新。

### 4. 手动歌词编辑与本地音频元数据写入
- **语法高亮歌词编辑浮层（「编辑歌词」）**：
  - 在已有官方歌词或生成的缓存歌词时可用，以标准逐句双语 LRC 展示当前歌词（同时间戳第二行自动识别并染色为译文，不含音译，完整保留空行），支持直接手动修改歌词、逐句时间轴与译文时间轴进行纠错。
  - 提供实时语法高亮（区分有效/异常时间戳、译文、元信息与注释，适配浅色/深色主题）与快捷键（`Ctrl+S` 保存、`Esc` 关闭）。
  - 底部提供保存后联动勾选：**翻译 / 音译 / 对齐**（默认勾选 **对齐**），保存后立即推送上屏并以手动编辑版本持久化覆盖缓存。
- **写入本地音频文件元数据（「写入歌词」）**：
  - 仅当前曲目为本地非加密音源时可用，直接通过原生模块将逐句歌词（含双语译文与空行，不含音译）无损写入音频元数据，支持 **MP3**（ID3v2.3/v2.4 `USLT`）、**FLAC**（Vorbis Comment `LYRICS`）、**M4A / MP4**（`©lyr` 及 `stco`/`co64` 偏移修正）、**OGG Vorbis / Opus** 与 **WAV**（RIFF `id3 ` 块），写入采用临时文件原子替换并安全处理占用锁定。
- **单曲一键清缓存（「清除缓存」）**：
  - 位于顶部快捷操作栏「取消任务」旁，可一键停止当前曲进行中任务并清除该曲全部歌词缓存及手动编辑覆盖版本（保留人声分离缓存便于复用）。

### 5. 分页设置与本地缓存管理
- 采用 MSP 毛玻璃风格的 **4 标签页布局**（**生成 / 翻译 / 对齐 / 通用**）+ 顶部当前歌曲快捷操作栏。
- 独立数据目录 `<BETTERNCM_PROFILE>\LyricForge\` 与 v2 单曲分片缓存（`generated` / `aligned` / `preAligned` / `translated` / `romanized` 独立落盘，支持按分支清理）。
- 通用页提供独立滑块分别控制 **歌词缓存数量上限**（默认 500 首）与 **人声分离缓存数量上限**（默认 30 份），拖至最右端均为无限制。

---

## 安装与使用

### 前置条件
- Windows x64 + 网易云音乐 3.x (x64) + BetterNCM 1.3.4+

### 安装方式
1. 前往 [Releases](../../releases) 下载最新的 `LyricForge-<版本号>.plugin`（建议同时核对 `SHA256SUMS.txt`）。
2. 将 `.plugin` 文件放入 `<BETTERNCM_PROFILE>\plugins\` 目录，重启网易云音乐即可。
3. 打开 BetterNCM 设置 → **LyricForge**：
   - 在 **「对齐」** 页点击下载 `NLA v3`（推荐，约 8.6 MB）即可自动开启逐字对齐；
   - 在 **「翻译」** / **「生成」** 页填写你的接口协议、Base URL、API Key 与模型名即可启用流式翻译、音译、云端 ASR 或原生音频 LLM 生成；
   - 在 **「生成」** 页切换为本地 ASR 路线后，可按需下载 `Silero VAD`、`NVS` 人声分离与本地 ASR 模型。

---

## 按需下载模型与非商用提示

插件发行包**不包含任何模型权重**，所有模型均在用户点击下载后按需从对应官方源或镜像拉取：

- **ONNX Runtime 1.20.1**（~5.4 MB ZIP，解压至 `runtime\onnxruntime.dll`，MIT）：仅在下载 `SenseVoice-small`、`Silero VAD` 或 `Qwen3-ASR` 时自动按需拉取并校验 SHA-256，使用 `NLA v3` / `NVS` / 云端接口无需下载，大幅缩减 `.plugin` 发行包体积。
- **NLA v3**（~8.6 MB）：源自 `cwuom/NeriPlayer`
- **NVS-M v1 / NVS-P v5**（~25.4 MB / ~200.6 MB）：源自 `cwuom/NeriPlayer`（**权重仅限非商业用途 / CC BY-NC-SA 4.0**）
- **SenseVoice-small INT8**（~228 MB）：阿里 FunAudioLLM（`sherpa-onnx` 导出）
- **Silero VAD v5**（~2.2 MB）：Silero Team（MIT）
- **Qwen3-ASR-0.6B INT8**（~987 MB）：阿里 Qwen 团队（`sherpa-onnx` 导出，Apache-2.0）

完整第三方源码、运行库与模型许可说明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

---

## 从源码构建

### 环境要求
- Windows x64
- Node.js >= 20
- [MSYS2 UCRT64](https://www.msys2.org/)（安装 `mingw-w64-ucrt-x86_64-gcc`、`mingw-w64-ucrt-x86_64-binutils` 与 `mingw-w64-ucrt-x86_64-zlib`）

### 构建、测试与打包

```powershell
# 1. 安装前端构建依赖（esbuild）
npm install

# 2. 全量构建（编译 lyricforge_native.dll 并打包 dist/main.js；无需预置 onnxruntime.dll）
npm run build

# 3. 运行离线单元测试
npm test

# 4. 打包为 BetterNCM .plugin 文件并生成 SHA256SUMS.txt
npm run pack
```

构建完成后，发行包位于 `dist\LyricForge-<版本号>.plugin`；开发调试可将 `dist\` 下的 `main.js`、`manifest.json`、`style.css` 与 `lyricforge_native.dll` 复制至 `<BETTERNCM_PROFILE>\plugins_dev\LyricForge\`。

---

## 外部集成契约（`window.LyricForge`）

```js
window.LyricForge = {
  version: "0.1.0",
  getCurrentState() { /* 当前曲 songId、本地音源状态、缓存与任务状态 */ },
  actions: {
    generate({ force = true } = {}) {},
    translate({ force = true } = {}) {},
    romanize({ force = true } = {}) {},
    realign({ force = true } = {}) {},
    cancel() {},
    clearCurrentSongCache() {},
    writeLyricsToFile() {},
    getEditableLyrics() {},
    saveEditedLyrics(rawText, { triggerTranslate = false, triggerRomanize = false, triggerAlign = true } = {}) {},
  },
  subscribe(listener) { /* 返回取消订阅函数 */ },
};
```

---

## 免责声明

- 本插件仅面向本地歌词增强与研究学习用途；所有第三方模型及云端接口均由用户自行配置并按需访问，请遵守网易云音乐用户协议、各模型开源许可及相应 API 服务条款。

## AI 使用披露

本项目基于人工需求规划与架构设计，由 Gemini Neon 完成源码实现、原生引擎集成、文档编写与自动化测试验证。

## 许可协议

本项目依据 [GNU General Public License v3.0 (GPL-3.0)](LICENSE) 开源发布（Copyright (c) 2026 Quqooo）。

项目内嵌并静态编译了来自 [cwuom/NeriPlayer](https://github.com/cwuom/NeriPlayer)（GPL-3.0）的歌词对齐与人声分离核心代码及 [shine](https://github.com/toots/shine)（LGPL-2.0），详细第三方声明与许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
