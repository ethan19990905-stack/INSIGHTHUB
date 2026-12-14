#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PYTHON_BIN="${PYTHON_BIN:-python3.10}"
VENV_DIR="${TRANSLATION_MLX_VENV:-"$ROOT_DIR/.venv-translation"}"
MODEL_CACHE="${INSIGHTHUB_TRANSLATION_MODEL_CACHE:-"$HOME/Library/Caches/InsightHub/huggingface"}"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "MLX translation requires macOS." >&2
  exit 1
fi

if [[ "$(uname -m)" != "arm64" ]]; then
  echo "MLX translation requires Apple Silicon (arm64)." >&2
  exit 1
fi

if ! command -v "$PYTHON_BIN" >/dev/null 2>&1; then
  echo "Python not found: $PYTHON_BIN" >&2
  echo "Install Python 3.10/3.11/3.12, or rerun with PYTHON_BIN=/path/to/python." >&2
  exit 1
fi

"$PYTHON_BIN" -m venv "$VENV_DIR"
"$VENV_DIR/bin/python" -m pip install --upgrade pip wheel setuptools
"$VENV_DIR/bin/python" -m pip install --upgrade mlx mlx-lm psutil huggingface_hub

echo "Translation MLX environment is ready."
echo "Python path: $VENV_DIR/bin/python"
echo "Model cache: $MODEL_CACHE"
echo "The model is downloaded on first use and is not stored in the project."
