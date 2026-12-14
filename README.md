# InsightHub

面向 macOS 的 Electron 桌面应用，用于提取与整理小红书笔记知识（正文、图片、评论及可选的视频语音转录），并支持 B 站媒体下载与本地/云端 AI 翻译分析。

macOS-first Electron app for extracting Xiaohongshu note knowledge from author text, optional article images, comments, and optional video speech transcripts.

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

## Quick Start

### Option 1: Download Installer (Recommended for Users)

1. Go to the [Releases](https://github.com/ethan19990905-stack/INSIGHTHUB/releases) page and download the latest `InsightHub-*-arm64.dmg` (for Apple Silicon Macs).
2. Open the `.dmg` file and drag **InsightHub** into your **Applications** folder.
3. Launch InsightHub from Applications. (If macOS shows an unidentified-developer prompt on first launch, right-click the app → **Open**, or allow it in **System Settings → Privacy & Security**.)

### Option 2: Run from Source (For Developers)

```bash
git clone https://github.com/ethan19990905-stack/INSIGHTHUB.git
cd INSIGHTHUB
npm install
npm start
```

> **Note:** Optional features such as Bilibili track muxing (`ffmpeg`), local speech transcription (SenseVoice / Whisper MLX), and local Qwen translation require additional setup described below.

## Bilibili Media Download

The Bilibili workspace includes an independent media downloader. Open a
Bilibili video page, scan the available resources, choose one video track and
one compatible audio track, then save the losslessly muxed MP4 locally. This
workflow stops after saving the file and does not start speech recognition,
translation, or AI analysis.

FFmpeg is required for merging separate tracks:

```bash
brew install ffmpeg
```

## Local Video Transcription Setup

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

## English to Chinese TXT Translation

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
