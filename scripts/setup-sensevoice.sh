#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PYTHON_BIN="${PYTHON_BIN:-python3.10}"
VENV_DIR="${SENSEVOICE_VENV:-"$ROOT_DIR/.venv-sensevoice"}"

if ! command -v "$PYTHON_BIN" >/dev/null 2>&1; then
  echo "Python not found: $PYTHON_BIN" >&2
  echo "Install Python 3.10/3.11/3.12, or rerun with PYTHON_BIN=/path/to/python." >&2
  exit 1
fi

if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "ffmpeg is required for video/audio decoding." >&2
  echo "Install it with: brew install ffmpeg" >&2
  exit 1
fi

"$PYTHON_BIN" -m venv "$VENV_DIR"
"$VENV_DIR/bin/python" -m pip install --upgrade pip wheel setuptools
"$VENV_DIR/bin/python" -m pip install --upgrade funasr torch torchaudio

cat <<EOF
SenseVoice environment is ready.

Python path:
$VENV_DIR/bin/python

Use this path in InsightHub:
AI Provider -> Enable video speech transcription -> SenseVoice Python Path

Default model:
iic/SenseVoiceSmall
EOF
