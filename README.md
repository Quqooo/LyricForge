# LyricForge

面向 **网易云音乐 3.x (x64 · BetterNCM)** 的综合歌词增强插件，集 **歌词生成（云端原生音频 LLM + 本地离线 ASR）、20ms 逐字对齐、智能流式翻译与音译** 于一体。

## 核心特性

### 1. 歌词生成（云端 + 本地双路线）
- **云端原生音频 LLM 路线**：
  - 不做模型白名单限制，直接通过原生 WinHTTP 通道向所配模型发送轻量 MP3 音频（单声道 32–48 kbps，Shine 原生编码），若接口拒绝音频输入则给出明确提示。
  - 支持「无歌词且非纯音乐时自动生成」（默认关闭）以及「手动强制生成」（不忽略纯音乐，应对官方误标纯音乐的场景）。
- **本地离线轻量路线**：
  - **可选人声分离前处理（NeriPlayer NVS）**：支持标准档 `nvs-m-v1`（~25 MB）与极致档 `nvs-p-v5`（~200 MB，SDR 10.90 dB），保留 44.1/48 kHz 立体声 STFT/iSTFT 复数掩码分离，可同时用于本地 ASR 与云端音频生成前去伴奏。
  - **Silero VAD v5 切句**：切除纯前奏/间奏，避免 ASR 幻觉并输出带粗时间边界的人声句段。
  - **双本地离线 ASR 模型**：支持 `SenseVoice-small INT8`（复用对齐模型，极速）与 `Qwen3-ASR-0.6B INT8`（多语高精度），均按需下载、支持分段进度与随时取消。
- **自动闭环串联**：生成纯文本歌词后，自动交由 **NLA v3 无时间轴盲对齐** 产出 20ms 逐字时间轴，并按需衔接流式翻译/音译写入本地缓存。

### 2. 智能流式翻译与音译
- **4 大主流 LLM 协议**：原生支持 **OpenAI Chat Completions 兼容**、**OpenAI Responses API**、**Google Gemini 原生**、**Anthropic Messages**，全部经 Native DLL (`WinHTTP`) 异步流式转发，彻底绕过 CEF 91 CORS 限制，支持系统代理与自定义代理。
- **正向外语判定**：以“是否存在多句（默认 `>= 2` 句，可配）明确非中文外语内容”触发自动翻译/音译，自动模式忽略纯音乐；手动强制翻译/重译、音译/重生成均不忽略纯音乐。
- **单次合并请求**：共用模型且同时需要译文与音译时，自动合并为单次 `[行号|T]` / `[行号|R]` 流式请求（若音译勾选独立端点则自动拆分）。
- **自由提示词 + 锁定格式**：不设冗余的源/目标语言下拉项，风格与目标语言完全由用户自定义提示词控制，仅末尾限定结构化输出格式的指令不可编辑。
- **可选附带音频辅助**：翻译/音译可选附带压缩 MP3 音频辅助理解风格与情绪（默认关闭，遇模型不支持自动无缝回退纯文本）。

### 3. 20ms 逐字对齐
- 集成 **NLA v3**（默认，~8.6 MB，中/粤/英/日歌声专精，支持无时间轴盲对齐与全局 LRC 偏移自动纠偏）与 **SenseVoice-small INT8**（~228 MB，含韩语）。
- 支持流式音频缓存监听补算、跨模型逐字缓存回退复用、下一首空闲预对齐，以及 `fetch` 源头歌词响应合成注入（命中缓存 0ms 秒出，兼容 `RNPN-Native`、`RefinedNowPlayingNext`、`LyricBarNext` 等插件）。

### 4. 分页设置与扩展契约
- 采用 MSP 毛玻璃风格的 **4 标签页布局**（**生成 / 翻译 / 对齐 / 通用**）+ 顶部当前歌曲快捷操作栏。
- 独立数据目录 `<BETTERNCM_PROFILE>\LyricForge\` 与 v2 单曲分片缓存（`generated` / `aligned` / `preAligned` / `translated` / `romanized` 独立落盘、按分支清理）。
- 默认以逐句级原地增量推送兼容现有播放页生态，同时完整预留 `char` 级流式事件 `lyricforge-patch` 与全局动作契约 `window.LyricForge`（`getCurrentState` / `actions` / `subscribe`），供后续播放页自定义工具栏无缝接入。

---

## 安装与使用

### 前置条件
- Windows x64 + 网易云音乐 3.x (x64) + BetterNCM 1.3.4+
- **路径要求**：BetterNCM 及其数据目录请放在**纯英文路径**下（避免内置 `.plugin` 解压库因中文路径失败）。
- **互斥提示**：本插件已完整整合原 `LyricAligner` 能力，安装前请先移除或禁用旧版 `LyricAligner`（`manifest.json` 已声明 `incompatible: ["LyricAligner"]`）。

### 安装方式
1. 前往 [Releases](../../releases) 下载最新的 `LyricForge-<版本号>.plugin`（建议同时核对 `SHA256SUMS.txt`）。
2. 将 `.plugin` 文件放入 `<BETTERNCM_PROFILE>\plugins\` 目录，重启网易云音乐即可。
3. 打开 BetterNCM 设置 → **LyricForge**：
   - 在 **「对齐」** 页点击下载 `NLA v3`（推荐，约 8.6 MB）即可自动开启逐字对齐；
   - 在 **「翻译」** / **「生成」** 页填写你的 LLM 协议、Base URL、API Key 与模型名即可启用流式翻译、音译或原生音频歌词生成；
   - 在 **「生成」** 页切换为本地轻量路线后，可按需下载 `Silero VAD`、`NVS` 人声分离与本地 ASR 模型。

---

## 按需下载模型与非商用提示

插件发行包**不包含任何模型权重**，所有模型均在用户点击下载后按需从对应官方源或镜像拉取：

- **ONNX Runtime 1.20.1**（~5.4 MB ZIP，解压至 `runtime\onnxruntime.dll`，MIT）：仅在下载 `SenseVoice-small`、`Silero VAD` 或 `Qwen3-ASR` 时自动按需拉取并校验 SHA-256，使用 `NLA v3` / `NVS` / 云端 LLM 无需下载，大幅缩减 `.plugin` 发行包体积。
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

构建完成后，发行包位于 `dist\LyricForge-<版本号>.plugin`。如需本地开发同步到便携版 `plugins_dev` 目录：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\sync.ps1 -TargetDir "D:\NCMPortable\BetterNCM\plugins_dev\LyricForge"
```

---

## 外部集成契约（`window.LyricForge`）

```js
window.LyricForge = {
  version: "0.1.0",
  getCurrentState() { /* 当前曲 songId 及生成/对齐/翻译/音译任务状态 */ },
  actions: {
    generate({ force = true } = {}) {},
    translate({ force = true } = {}) {},
    romanize({ force = true } = {}) {},
    realign({ force = true } = {}) {},
    cancel() {},
  },
  subscribe(listener) { /* 返回取消订阅函数 */ },
};
```

---

## 免责声明

- 本插件仅面向本地歌词增强与研究学习用途；所有第三方模型及云端 LLM 接口均由用户自行配置并按需访问，请遵守网易云音乐用户协议、各模型开源许可及相应 API 服务条款。

## AI 使用披露

本项目基于人工需求规划与架构设计，由 AI 多代理协作完成源码实现、原生引擎集成、文档编写与自动化测试验证。

## 许可协议

本项目依据 [GNU General Public License v3.0 (GPL-3.0)](LICENSE) 开源发布（Copyright (c) 2026 Quqooo）。

项目内嵌并静态编译了来自 [cwuom/NeriPlayer](https://github.com/cwuom/NeriPlayer)（GPL-3.0）的歌词对齐与人声分离核心代码及 [shine](https://github.com/toots/shine)（LGPL-2.0），详细第三方声明与许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
