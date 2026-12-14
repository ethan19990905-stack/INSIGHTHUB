# InsightHub

[中文文档](#快速开始) | [English Documentation](#english-documentation)

面向 macOS 的 Electron 桌面应用，用于提取与整理小红书笔记知识（正文、图片、评论及可选的视频语音转录），并支持 B 站媒体下载与本地/云端 AI 翻译分析。

---

## 快速开始

### 方式一：直接下载安装包（推荐普通用户）

1. 前往 [Releases](https://github.com/ethan19990905-stack/INSIGHTHUB/releases) 页面，下载最新的 `InsightHub-*-arm64.dmg`（适用于 Apple Silicon / M 系列芯片 Mac）。
2. 双击打开 `.dmg` 文件，将 **InsightHub** 拖入 **应用程序（Applications）** 文件夹。
3. 从“应用程序”中启动 InsightHub。（首次打开若系统提示“无法验证开发者”，可**右键点击应用 → 打开**，或在 **系统设置 → 隐私与安全性** 中选择仍要打开。）

### 方式二：从源码运行（适合开发者）

```bash
git clone https://github.com/ethan19990905-stack/INSIGHTHUB.git
cd INSIGHTHUB
npm install
npm start
```

> **说明**：B 站音视频无损合并（`ffmpeg`）、本地语音转录（SenseVoice / Whisper MLX）及本地 Qwen 翻译等进阶功能需要额外配置，详见下文说明。

## B 站媒体下载

B 站工作区内置独立的媒体下载器：打开 B 站视频页面，扫描可用资源，选择一个视频轨和一个兼容的音频轨，即可在本地无损合并并保存为 MP4。该流程在保存文件后即结束，不会触发语音识别、翻译或 AI 分析。

合并音视频轨需要安装 FFmpeg：

```bash
brew install ffmpeg
```

## 本地视频语音转录配置

视频语音转录默认关闭。默认本地转录引擎为 **SenseVoice**：

```bash
brew install ffmpeg
./scripts/setup-sensevoice.sh
```

安装完成后，在 InsightHub 中进行如下设置：

- 启用视频语音转录（Enable video speech transcription）：开启
- 转录引擎（Transcription Engine）：`SenseVoice - default`
- SenseVoice Python 路径：`.venv-sensevoice/bin/python`
- SenseVoice 模型：`iic/SenseVoiceSmall`
- 语言（Language）：`中文 / Chinese` 或 `Auto detect`

你也可以显式切换为 **Whisper MLX** 转录引擎：

```bash
brew install ffmpeg
./scripts/setup-whisper-mlx.sh
```

安装完成后，在 InsightHub 中进行如下设置：

- 启用视频语音转录（Enable video speech transcription）：开启
- 转录引擎（Transcription Engine）：`Whisper MLX`
- Whisper Python 路径：`.venv-whisper/bin/python`
- Whisper 模型：`Medium - recommended`
- 语言（Language）：`中文 / Chinese` 或 `Auto detect`

如果视频语音转录失败，InsightHub 会记录一条警告，并继续收集正文、图片、评论和执行最终 AI 分析。

## 英文转中文 TXT 翻译

翻译是一个独立模块，不会同时加载 ASR 语音识别模型和 Qwen 模型。请使用以下命令安装专用的 Apple Silicon 环境：

```bash
./scripts/setup-translation-mlx.sh
```

在应用中打开 **Transcription Settings → Transcript Translation**，启用翻译并选择 **Local Model（本地模型）** 或 **Cloud API（云端 API）**：
- 云端 API 支持 DeepSeek、Qwen、OpenAI 以及自定义 OpenAI 兼容端点。
- DeepSeek、Qwen 和 OpenAI 会复用主 AI 配置中保存的 Base URL 和 API Key，同时保留独立的翻译模型设置；自定义翻译端点则完全独立配置。
- 启用后，翻译仅在 ASR 转录完成后开始。英文原文始终保留，翻译成功后会新增 **Chinese Transcript** 结果标签页。如果翻译失败，系统仅会提示警告，不会丢弃英文转录文本或影响其余分析流程。

运行本地 Qwen 翻译命令行（默认输出为 `lecture_zh.txt`）：

```bash
node scripts/translate-txt.js --provider local --input lecture.txt
```

本地模型为 `Qwen/Qwen3-8B-MLX-4bit`，模型文件缓存在本仓库外部的 `~/Library/Caches/InsightHub/huggingface`。若中断，可使用 `--resume` 从匹配的断点继续翻译。

若使用 OpenAI 兼容端点，请显式配置非敏感字段：

```bash
export INSIGHTHUB_TRANSLATION_BASE_URL="https://your-provider.example/v1"
export INSIGHTHUB_TRANSLATION_MODEL="your-model"
node scripts/translate-txt.js --provider api --test-connection
node scripts/translate-txt.js --provider api --input lecture.txt
```

命令行（CLI）会按以下顺序读取 API Key：
1. Electron 主进程注入的值
2. 环境变量 `INSIGHTHUB_TRANSLATION_API_KEY`
3. macOS 钥匙串（Keychain）中服务名为 `InsightHub.translation.openai-compatible`、账户名为 `default` 的密码项

同时支持项目根目录下的 `.env` 文件（已被 Git 忽略）。**切勿**将 API Key 作为命令行参数传入或写入源码中。应用内输入的 API Key 会通过 Electron `safeStorage`（基于 macOS 钥匙串）加密存储，绝不会返回给渲染进程、写入日志或保存在翻译断点文件中。旧版独立翻译 API 设置会自动迁移至自定义服务商配置中。

开发时可在仓库根目录创建 `.env`（已被 Git 忽略）：

```dotenv
INSIGHTHUB_TRANSLATION_API_KEY=
INSIGHTHUB_TRANSLATION_BASE_URL=
INSIGHTHUB_TRANSLATION_MODEL=
```

如需使用 macOS 钥匙串，请在「钥匙串访问」中新建密码项：服务名称填 `InsightHub.translation.openai-compatible`，账户填 `default`，密码填你的 API Key；Base URL 和模型名仍属于普通非敏感配置。

## 开源协议

本项目基于 [ISC License](LICENSE) 开源。

---

## English Documentation

macOS-first Electron app for extracting Xiaohongshu note knowledge from author text, optional article images, comments, and optional video speech transcripts.

### Quick Start

#### Option 1: Download Installer (Recommended for Users)

1. Go to the [Releases](https://github.com/ethan19990905-stack/INSIGHTHUB/releases) page and download the latest `InsightHub-*-arm64.dmg` (for Apple Silicon Macs).
2. Open the `.dmg` file and drag **InsightHub** into your **Applications** folder.
3. Launch InsightHub from Applications. (If macOS shows an unidentified-developer prompt on first launch, right-click the app → **Open**, or allow it in **System Settings → Privacy & Security**.)

#### Option 2: Run from Source (For Developers)

```bash
git clone https://github.com/ethan19990905-stack/INSIGHTHUB.git
cd INSIGHTHUB
npm install
npm start
```

> **Note:** Optional features such as Bilibili track muxing (`ffmpeg`), local speech transcription (SenseVoice / Whisper MLX), and local Qwen translation require additional setup described below.

### Bilibili Media Download

The Bilibili workspace includes an independent media downloader. Open a
Bilibili video page, scan the available resources, choose one video track and
one compatible audio track, then save the losslessly muxed MP4 locally. This
workflow stops after saving the file and does not start speech recognition,
translation, or AI analysis.

FFmpeg is required for merging separate tracks:

```bash
brew install ffmpeg
```

### Local Video Transcription Setup

Video transcription is disabled by default. SenseVoice is the default local
transcription engine:

```bash
brew install ffmpeg
./scripts/setup-sensevoice.sh
```

Then open InsightHub and set:

- Enable video speech transcription: on
- Transcription Engine: `SenseVoice - default`
- SenseVoice Python Path: `.venv-sensevoice/bin/python`
- SenseVoice Model: `iic/SenseVoiceSmall`
- Language: `中文 / Chinese` or `Auto detect`

Whisper MLX is still available when you explicitly switch the transcription
engine to `Whisper MLX`:

```bash
brew install ffmpeg
./scripts/setup-whisper-mlx.sh
```

Then open InsightHub and set:

- Enable video speech transcription: on
- Transcription Engine: `Whisper MLX`
- Whisper Python Path: `.venv-whisper/bin/python`
- Whisper Model: `Medium - recommended`
- Language: `中文 / Chinese` or `Auto detect`

If video transcription fails, InsightHub records a warning and continues collecting text, images, comments, and final AI analysis.

### English to Chinese TXT Translation

Translation is an independent module. It does not load an ASR model and a Qwen
model together. Install its dedicated Apple Silicon environment with:

```bash
./scripts/setup-translation-mlx.sh
```

In the app, open **Transcription Settings → Transcript Translation**. Enable
translation and choose either **Local Model** or **Cloud API**. Cloud API
translation supports DeepSeek, Qwen, OpenAI, and a custom OpenAI-compatible
endpoint. DeepSeek, Qwen, and OpenAI reuse the Base URL and API key saved in
that provider's main AI profile while keeping a separate translation model;
the custom translation endpoint remains independent. When enabled, translation
starts only after ASR finishes. The English transcript is always preserved, and
a successful translation adds the **Chinese Transcript** result tab. A
translation failure is reported as a warning without discarding the English
transcript or failing the rest of the analysis.

Run local Qwen translation (output defaults to `lecture_zh.txt`):

```bash
node scripts/translate-txt.js --provider local --input lecture.txt
```

The local model is `Qwen/Qwen3-8B-MLX-4bit`. Its files are cached under
`~/Library/Caches/InsightHub/huggingface`, outside this repository. Use
`--resume` to continue a matching checkpoint after interruption.

For an OpenAI-compatible endpoint, configure the non-secret fields explicitly:

```bash
export INSIGHTHUB_TRANSLATION_BASE_URL="https://your-provider.example/v1"
export INSIGHTHUB_TRANSLATION_MODEL="your-model"
node scripts/translate-txt.js --provider api --test-connection
node scripts/translate-txt.js --provider api --input lecture.txt
```

The CLI API key is read, in order, from an injected value supplied by the Electron
main process, `INSIGHTHUB_TRANSLATION_API_KEY`, or macOS Keychain service
`InsightHub.translation.openai-compatible` with account `default`. A local
`.env` is supported and is ignored by Git. Do not pass API keys as CLI flags or
put them in source files. API keys entered in the app are encrypted through
Electron `safeStorage` (backed by macOS Keychain) and are never returned to the
renderer, logged, or stored in translation checkpoints. Existing standalone
translation API settings are migrated to the custom provider profile.

For development, create a repository-root `.env` (already ignored by Git):

```dotenv
INSIGHTHUB_TRANSLATION_API_KEY=
INSIGHTHUB_TRANSLATION_BASE_URL=
INSIGHTHUB_TRANSLATION_MODEL=
```

For macOS Keychain, use Keychain Access to create a password item whose service
name is `InsightHub.translation.openai-compatible`, account is `default`, and
password is the API key. Base URL and model remain ordinary non-secret config.

### License

This project is licensed under the [ISC License](LICENSE).
