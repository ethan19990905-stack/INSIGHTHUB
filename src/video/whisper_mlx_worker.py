#!/usr/bin/env python3
import argparse
import contextlib
import json
import sys
import types


def parse_args():
    parser = argparse.ArgumentParser(
        description="Transcribe an audio/video file with mlx-whisper."
    )
    parser.add_argument("--audio", required=True, help="Path to the audio/video file.")
    parser.add_argument(
        "--model",
        required=True,
        help="Local model path or Hugging Face repo, for example mlx-community/whisper-medium-mlx.",
    )
    parser.add_argument(
        "--language",
        default="",
        help="Optional language code. Leave empty for auto detection.",
    )
    return parser.parse_args()


def main():
    args = parse_args()

    try:
        import tqdm
    except ModuleNotFoundError as exc:
        raise RuntimeError(
            "tqdm is not installed in the configured Python environment. "
            "Run scripts/setup-whisper-mlx.sh, then save that venv python path in InsightHub."
        ) from exc

    mlx_whisper = import_mlx_whisper()

    emit_progress({"stage": "loading_model", "message": "Loading Whisper MLX model"})

    kwargs = {
        "path_or_hf_repo": args.model,
        "verbose": False,
    }

    if args.language:
        kwargs["language"] = args.language

    original_tqdm = tqdm.tqdm
    tqdm.tqdm = create_progress_tqdm(original_tqdm)

    try:
        with contextlib.redirect_stdout(sys.stderr):
            result = mlx_whisper.transcribe(args.audio, **kwargs)
    finally:
        tqdm.tqdm = original_tqdm

    emit_progress({"stage": "completed", "message": "Video transcription completed"})

    payload = {
        "text": result.get("text", ""),
        "language": result.get("language", ""),
        "segments": [
            {
                "id": segment.get("id", index),
                "start": segment.get("start", 0),
                "end": segment.get("end", 0),
                "text": segment.get("text", ""),
            }
            for index, segment in enumerate(result.get("segments", []) or [])
        ],
        "duration": result.get("duration"),
    }

    print(json.dumps(payload, ensure_ascii=False))


def import_mlx_whisper():
    install_scipy_signal_compatibility()

    try:
        import mlx_whisper
    except ModuleNotFoundError as exc:
        if exc.name == "mlx_whisper":
            raise RuntimeError(
                "mlx-whisper is not installed in the configured Python environment. "
                "Run scripts/setup-whisper-mlx.sh, then save that venv python path in InsightHub."
            ) from exc

        raise RuntimeError(
            f"mlx-whisper could not load because Python module '{exc.name}' is missing. "
            "Run scripts/setup-whisper-mlx.sh to repair the environment."
        ) from exc
    except Exception as exc:
        raise RuntimeError(
            f"mlx-whisper could not load: {type(exc).__name__}: {exc}"
        ) from exc

    return mlx_whisper


def install_scipy_signal_compatibility():
    """Work around SciPy wheels rejected by stricter recent macOS loaders.

    mlx-whisper imports scipy.signal eagerly for optional word timestamps, even
    though InsightHub only requests segment timestamps. Recent macOS versions
    reject SciPy's _spropack extension before transcription can start. A small
    NumPy-backed signal.medfilt shim keeps the unused optional path importable
    without modifying the installed environment.
    """
    try:
        from scipy import signal  # noqa: F401
        return
    except ImportError as exc:
        message = str(exc)
        is_macos_loader_issue = (
            "_spropack" in message
            and "zero-fill section type" in message
            and "offset field is not zero" in message
        )

        if not is_macos_loader_issue:
            raise

    for module_name in list(sys.modules):
        if module_name == "scipy" or module_name.startswith("scipy."):
            del sys.modules[module_name]

    scipy_module = types.ModuleType("scipy")
    scipy_module.__version__ = "1.15.3"
    signal_module = types.ModuleType("scipy.signal")
    signal_module.medfilt = numpy_medfilt
    scipy_module.signal = signal_module
    sys.modules["scipy"] = scipy_module
    sys.modules["scipy.signal"] = signal_module


def numpy_medfilt(volume, kernel_size=None):
    import numpy as np

    values = np.asarray(volume)
    width = normalize_medfilt_width(kernel_size, values.ndim)
    padding = [(0, 0)] * values.ndim
    padding[-1] = (width // 2, width // 2)
    padded = np.pad(values, padding, mode="constant")
    windows = np.lib.stride_tricks.sliding_window_view(
        padded,
        window_shape=width,
        axis=-1,
    )
    return np.median(windows, axis=-1)


def normalize_medfilt_width(kernel_size, dimensions):
    if kernel_size is None:
        return 3

    if isinstance(kernel_size, int):
        widths = [kernel_size] * dimensions
    else:
        widths = [int(value) for value in kernel_size]

    if len(widths) != dimensions or any(
        width <= 0 or width % 2 == 0 for width in widths
    ):
        raise ValueError("Each medfilt kernel dimension must be a positive odd integer.")

    if any(width != 1 for width in widths[:-1]):
        raise ValueError("The Whisper SciPy compatibility layer only filters the last axis.")

    return widths[-1]


def emit_progress(payload):
    print(
        "INSIGHTHUB_PROGRESS " + json.dumps(payload, ensure_ascii=False),
        file=sys.stderr,
        flush=True,
    )


def create_progress_tqdm(original_tqdm):
    class InsightHubTqdm:
        def __init__(self, *args, **kwargs):
            self.total = normalize_number(kwargs.get("total"))
            self.unit = kwargs.get("unit", "")
            self.disable = kwargs.get("disable", False)
            self.current = 0
            self._fallback = None

            if self.disable:
                self._fallback = original_tqdm(*args, **kwargs)
                return

            emit_progress(
                {
                    "stage": "transcribing",
                    "message": "Transcribing video audio",
                    "current": 0,
                    "total": self.total,
                    "unit": self.unit,
                }
            )

        def __enter__(self):
            if self._fallback:
                self._fallback.__enter__()
            return self

        def __exit__(self, exc_type, exc, traceback):
            if self._fallback:
                return self._fallback.__exit__(exc_type, exc, traceback)

            if exc_type is None:
                emit_progress(
                    {
                        "stage": "transcribing",
                        "message": "Transcribing video audio",
                        "current": self.total or self.current,
                        "total": self.total,
                        "unit": self.unit,
                    }
                )
            return False

        def update(self, amount=1):
            if self._fallback:
                return self._fallback.update(amount)

            self.current += normalize_number(amount) or 0
            current = min(self.current, self.total) if self.total else self.current
            emit_progress(
                {
                    "stage": "transcribing",
                    "message": "Transcribing video audio",
                    "current": current,
                    "total": self.total,
                    "unit": self.unit,
                }
            )
            return None

    return InsightHubTqdm


def normalize_number(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
