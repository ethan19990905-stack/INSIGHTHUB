#!/usr/bin/env python3
import argparse
import contextlib
import json
import os
import re
import subprocess
import sys
import tempfile
import traceback


def parse_args():
    parser = argparse.ArgumentParser(
        description="Transcribe an audio/video file with SenseVoice."
    )
    parser.add_argument("--audio", required=True, help="Path to the audio/video file.")
    parser.add_argument(
        "--model",
        required=True,
        help="Local model path or model repo, for example iic/SenseVoiceSmall.",
    )
    parser.add_argument(
        "--vad-model",
        default="fsmn-vad",
        help="Local VAD model path or model repo.",
    )
    parser.add_argument(
        "--language",
        default="",
        help="Optional language code. Leave empty for auto detection.",
    )
    parser.add_argument(
        "--device",
        default="cpu",
        help='Inference device, for example "cpu", "cuda:0", or "mps".',
    )
    return parser.parse_args()


def main():
    args = parse_args()

    with tempfile.TemporaryDirectory(prefix="insighthub-sensevoice-") as temp_dir:
        audio_path = os.path.join(temp_dir, "audio.wav")
        emit_progress({"stage": "preparing_audio", "message": "Preparing video audio"})
        extract_audio(args.audio, audio_path)

        with contextlib.redirect_stdout(sys.stderr):
            AutoModel, rich_transcription_postprocess, merge_vad = (
                import_funasr_runtime()
            )

            emit_progress({"stage": "loading_model", "message": "Loading SenseVoice model"})

            model = AutoModel(
                model=args.model,
                vad_model=args.vad_model,
                vad_kwargs={"max_single_segment_time": 30000},
                device=args.device,
                disable_update=True,
            )

            emit_transcription_progress(0, 1)
            progress = SenseVoiceProgress(model, merge_vad, merge_length_s=15)

            with progress.track_inference():
                result = model.generate(
                    input=audio_path,
                    cache={},
                    language=args.language or "auto",
                    use_itn=True,
                    batch_size_s=60,
                    merge_vad=True,
                    merge_length_s=15,
                )

            progress.complete()

            items = result if isinstance(result, list) else [result]
            segments = collect_segments(items, rich_transcription_postprocess)
            raw_text = " ".join(get_text(item) for item in items).strip()
            text = " ".join(segment["text"] for segment in segments).strip()

            if not text and raw_text:
                text = rich_transcription_postprocess(raw_text).strip()

    emit_progress({"stage": "completed", "message": "Video transcription completed"})

    payload = {
        "text": text,
        "language": detect_language(raw_text),
        "segments": segments,
        "duration": None,
    }

    emit_json(payload)


def emit_json(payload):
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def collect_segments(items, postprocess):
    segments = []

    for item in items:
        sentence_info = item.get("sentence_info") if isinstance(item, dict) else None

        if isinstance(sentence_info, list):
            for sentence in sentence_info:
                if not isinstance(sentence, dict):
                    continue

                raw_text = sentence.get("text") or sentence.get("sentence") or ""
                text = postprocess(str(raw_text)).strip()

                if not text:
                    continue

                segments.append(
                    {
                        "id": len(segments),
                        "start": milliseconds_to_seconds(sentence.get("start")),
                        "end": milliseconds_to_seconds(sentence.get("end")),
                        "text": text,
                    }
                )

        raw_text = get_text(item)
        text = postprocess(raw_text).strip()

        if text and not segments:
            segments.append(
                {
                    "id": len(segments),
                    "start": 0,
                    "end": 0,
                    "text": text,
                }
            )

    return segments


def import_funasr_runtime():
    try:
        from funasr.auto.auto_model import AutoModel
        from funasr.utils.postprocess_utils import rich_transcription_postprocess
        from funasr.utils.vad_utils import merge_vad

        return AutoModel, rich_transcription_postprocess, merge_vad
    except Exception as exc:
        raise RuntimeError(
            "FunASR is not installed in the configured Python environment. "
            "Run scripts/setup-sensevoice.sh, then save that venv python path in InsightHub."
        ) from exc


class SenseVoiceProgress:
    """Translate FunASR's VAD batches into stable, monotonic progress."""

    def __init__(self, auto_model, merge_vad, merge_length_s):
        self.auto_model = auto_model
        self.merge_vad = merge_vad
        self.merge_length_ms = merge_length_s * 1000
        self.current = 0
        self.total = 0
        self.started = False

    @contextlib.contextmanager
    def track_inference(self):
        had_instance_override = "inference" in vars(self.auto_model)
        instance_override = vars(self.auto_model).get("inference")
        original_inference = self.auto_model.inference

        def inference_with_progress(*args, **kwargs):
            inference_model = kwargs.get("model")
            if inference_model is None and len(args) > 2:
                inference_model = args[2]

            results = original_inference(*args, **kwargs)

            if inference_model is self.auto_model.vad_model:
                self.start_from_vad(results)
            elif inference_model is self.auto_model.model:
                self.advance(results)

            return results

        self.auto_model.inference = inference_with_progress
        try:
            yield
        finally:
            if had_instance_override:
                self.auto_model.inference = instance_override
            else:
                del self.auto_model.inference

    def start_from_vad(self, results):
        total = 0

        for item in results if isinstance(results, list) else []:
            segments = item.get("value") if isinstance(item, dict) else None
            if not isinstance(segments, list):
                continue

            total += len(self.merge_vad(segments, self.merge_length_ms))

        self.current = 0
        self.total = max(total, 1)
        self.started = True
        emit_transcription_progress(self.current, self.total)

    def advance(self, results):
        if not self.started:
            return

        completed = len(results) if isinstance(results, list) else 1
        self.current = min(self.total, self.current + max(completed, 0))
        emit_transcription_progress(self.current, self.total)

    def complete(self):
        if not self.started:
            self.total = 1

        self.current = self.total
        emit_transcription_progress(self.current, self.total)


def emit_transcription_progress(current, total):
    emit_progress(
        {
            "stage": "transcribing",
            "message": "Transcribing video audio",
            "current": current,
            "total": total,
            "unit": "segments",
        }
    )


def get_text(item):
    if not isinstance(item, dict):
        return ""

    return str(item.get("text") or item.get("sentence") or "")


def extract_audio(input_path, output_path):
    errors = []

    for command in create_audio_extract_commands(input_path, output_path):
        try:
            completed = subprocess.run(
                command,
                check=False,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.PIPE,
                text=True,
            )
        except FileNotFoundError as exc:
            errors.append(str(exc))
            continue

        if completed.returncode == 0:
            return

        errors.append((completed.stderr or "").strip())

    raise RuntimeError(
        "Audio extraction failed: " + " | ".join(error for error in errors if error)
    )


def create_audio_extract_commands(input_path, output_path):
    commands = []
    ffmpeg_path = os.environ.get("INSIGHTHUB_FFMPEG_PATH")

    for candidate in [ffmpeg_path, "ffmpeg"]:
        if not candidate:
            continue

        commands.append(
            [
                candidate,
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                "-i",
                input_path,
                "-vn",
                "-ac",
                "1",
                "-ar",
                "16000",
                output_path,
            ]
        )

    commands.append(
        [
            "/usr/bin/afconvert",
            "-f",
            "WAVE",
            "-d",
            "LEI16@16000",
            "-c",
            "1",
            input_path,
            output_path,
        ]
    )

    return commands


def milliseconds_to_seconds(value):
    try:
        return float(value) / 1000
    except (TypeError, ValueError):
        return 0


def detect_language(text):
    match = re.search(r"<\|([a-z]+)\|>", text or "")
    return match.group(1) if match else ""


def emit_progress(payload):
    print(
        "INSIGHTHUB_PROGRESS " + json.dumps(payload, ensure_ascii=False),
        file=sys.stderr,
        flush=True,
    )


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        traceback.print_exc(file=sys.stderr)
        print(str(exc), file=sys.stderr)
        emit_json(
            {
                "text": "",
                "language": "",
                "segments": [],
                "duration": None,
                "error": str(exc),
                "errorType": type(exc).__name__,
            }
        )
        sys.exit(1)
