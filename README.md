# LyricForge

面向 **网易云音乐 3.x (BetterNCM)** 的一站式歌词增强插件，集 **歌词生成、20ms 逐字对齐、流式翻译与音译、手动编辑歌词、写入本地音频元数据** 于一体。

## 界面预览

![Preview](assets/preview.png)

## 核心功能

### 1. 歌词生成（三种方式可选）
- **云端语音识别（云端 ASR）**：支持 OpenAI 兼容、Deepgram、ElevenLabs 三类语音转写服务，转写完成后自动进行逐字对齐。
- **本地离线识别（本地 ASR）**：支持 `Qwen3-ASR-0.6B`（多语高精度）与 `SenseVoice-small`（轻量高速），内置静音切句与长句分段，模型按需下载、离线运行。
- **原生音频大模型（原生音频 LLM）**：支持直接将音频发送给具备原生音频理解能力的大模型听写歌词。
- **人声分离与润色**：生成前可开启 NVS 人声分离去除伴奏干扰（分离结果自动缓存，重新生成时直接复用），云端 / 本地识别也支持搭配大模型润色断句。
- **灵活触发**：支持为无歌词歌曲自动生成（默认关闭），也可在顶部操作栏随时手动触发（不忽略纯音乐，方便应对官方误标场景）。

### 2. 流式翻译与音译
- **主流接口兼容**：支持 OpenAI 兼容、OpenAI Responses、Google Gemini、Anthropic 接口，支持配置思考等级与系统 / 自定义代理。
- **智能触发**：自动识别外语歌词并翻译或音译（自动模式忽略纯音乐）；手动点击翻译或音译时可随时强制重译。
- **省时省流**：共用同一模型且同时开启翻译与音译时自动合并为单次请求；也可为音译单独指定模型。
- **高度可定制**：支持自定义提示词来决定翻译风格与目标语言，也可选附带音频辅助大模型理解歌曲情绪与语境。

### 3. 逐字对齐、AMLL 词库与实时显示
- **双对齐模型**：默认采用轻量高速的 **NLA v3**（~8.6 MB，支持中 / 粤 / 英 / 日歌词，可为无时间轴歌词生成逐字时间轴并自动纠正整首偏移）；也可选用 **SenseVoice-small**（支持韩语）。
- **AMLL 逐字歌词库（可选）**：支持接入开源社区维护的 AMLL TTML 逐字歌词库（默认关闭），可自由切换「官方优先 / AMLL 优先」、「是否优先于本地逐字对齐」以及背景人声展示方式（忽略 / 括号附在行尾 / 拆为独立行），并支持多镜像源与自定义模板。
- **自然保留间奏**：保留歌词中的间奏空行；若前一句演唱尾音占用到下一段间奏，会自动缩减间奏时长，仅在完全占用时才移除。
- **即刻上屏与秒开缓存**：生成、翻译、音译与对齐结果会实时推送显示（在 `RNPN-Native` 下支持逐字流式上屏，其余歌词插件自动按句更新）；切歌空闲时可预对齐下一首，命中本地缓存后切回秒开。

### 4. 手动编辑与本地写入
- **编辑歌词**：已有官方歌词或生成缓存时可打开毛玻璃编辑浮层，直接修改歌词文本、逐句时间轴与译文（自带语法高亮，同时间戳第二行自动识别并高亮为译文），保存时可一键勾选联动执行翻译、音译或对齐（默认勾选对齐）。
- **写入歌词**：播放本地无加密音乐时，可将当前逐句歌词与译文直接写入音频文件元数据，支持 **MP3、FLAC、M4A / MP4、OGG、Opus、WAV** 格式，安全保留原有音质与其他标签信息。
- **快捷控制与缓存管理**：设置页顶部提供当前歌曲快捷操作栏（生成、翻译、音译、重新对齐、取消任务、清除缓存、写入歌词、编辑歌词），通用页支持自定义歌词与人声缓存上限及按类别清理缓存。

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

- **ONNX Runtime 1.20.1**（~5.4 MB ZIP，解压至 `runtime\onnxruntime.dll`，MIT）：仅在下载 `SenseVoice-small`、`Silero VAD` 或 `Qwen3-ASR` 时自动按需拉取并校验 SHA-256，使用 `NLA v3` / `NVS` / 云端接口无需下载。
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

构建完成后，发行包位于 `dist\LyricForge-<版本号>.plugin`；

开发调试可将 `dist\` 下的 `main.js`、`manifest.json`、`style.css` 与 `lyricforge_native.dll` 复制至 `<BETTERNCM_PROFILE>\plugins_dev\LyricForge\`。

---

## 外部集成契约（`window.LyricForge`）

```js
window.LyricForge = {
  version: "1.0.0",
  isEnabled() { /* 插件总开关是否启用 */ },
  isAmllEnabled() { /* AMLL 逐字歌词库是否实际生效（总开关 && AMLL 开关） */ },
  getAmllState() { /* AMLL 生效状态、优先级与背景人声模式快照 */ },
  getCapabilities() { /* 脱敏能力与各动作就绪状态（canGenerate/canTranslate/canRomanize/canAlign 等） */ },
  getCurrentState() { /* 当前曲 songId、lyricSource、本地音源状态、缓存与任务状态 */ },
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

## 致谢与协议

感谢以下开源项目与社区生态提供的支持：

- [cwuom/NeriPlayer](https://github.com/cwuom/NeriPlayer)（GPL-3.0）：提供 NLA v3 逐字对齐与 NVS 人声分离核心算法与模型。
- [amll-dev/amll-ttml-db](https://github.com/amll-dev/amll-ttml-db)（CC0-1.0）：提供开源社区精校 TTML 逐字歌词库。
- [toots/shine](https://github.com/toots/shine)（LGPL-2.0）与 [mackron/miniaudio](https://github.com/mackron/miniaudio)（MIT-0）：提供本地音频编解码与重采样支持。
- [microsoft/onnxruntime](https://github.com/microsoft/onnxruntime)（MIT）与 [k2-fsa/sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx)：提供本地离线语音识别与语音检测模型及推理引擎支持。
- BetterNCM 及相关网易云音乐歌词插件生态。

本项目依据 [GNU General Public License v3.0 (GPL-3.0)](LICENSE) 开源发布（Copyright (c) 2026 Quqooo），详细第三方组件与模型许可声明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
