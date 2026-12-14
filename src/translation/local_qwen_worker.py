#!/usr/bin/env python3
import argparse
import contextlib
import gc
import json
import os
import sys
import time
from pathlib import Path


def parse_args():
    parser = argparse.ArgumentParser(description="InsightHub local MLX translation worker")
    parser.add_argument("--model", required=True)
    parser.add_argument("--cache-dir", required=True)
    return parser.parse_args()


def emit(payload):
    print(json.dumps(payload, ensure_ascii=False), flush=True)


def model_is_cached(model_name, cache_dir):
    model_path = Path(model_name).expanduser()
    if model_path.exists():
        return True

    repo_cache_name = "models--" + model_name.replace("/", "--")
    snapshots = Path(cache_dir) / "hub" / repo_cache_name / "snapshots"
    if not snapshots.is_dir():
        return False

    return any((snapshot / "config.json").exists() for snapshot in snapshots.iterdir())


def memory_snapshot(mx=None):
    result = {
        "process_rss_bytes": None,
        "system_available_bytes": None,
        "system_memory_percent": None,
        "swap_used_bytes": None,
        "mlx_active_memory_bytes": None,
        "mlx_cache_memory_bytes": None,
        "mlx_peak_memory_bytes": None,
    }

    try:
        import psutil

        process = psutil.Process()
        virtual_memory = psutil.virtual_memory()
        swap = psutil.swap_memory()
        result.update(
            {
                "process_rss_bytes": process.memory_info().rss,
                "system_available_bytes": virtual_memory.available,
                "system_memory_percent": virtual_memory.percent,
                "swap_used_bytes": swap.used,
            }
        )
    except Exception:
        pass

    if mx is not None:
        for key, method_name in (
            ("mlx_active_memory_bytes", "get_active_memory"),
            ("mlx_cache_memory_bytes", "get_cache_memory"),
            ("mlx_peak_memory_bytes", "get_peak_memory"),
        ):
            try:
                result[key] = int(getattr(mx, method_name)())
            except Exception:
                pass

    return result


def error_code_for_exception(exc, phase, was_cached=True):
    message = str(exc).lower()

    if any(
        marker in message
        for marker in (
            "out of memory",
            "memoryerror",
            "failed to allocate",
            "resource exhausted",
            "metal command buffer",
        )
    ):
        return "TRANSLATION_LOCAL_OOM"

    if phase == "load":
        if not was_cached and any(
            marker in message
            for marker in (
                "connection",
                "download",
                "timed out",
                "timeout",
                "huggingface",
                "resolve",
                "offline",
            )
        ):
            return "TRANSLATION_LOCAL_MODEL_DOWNLOAD_FAILED"
        return "TRANSLATION_LOCAL_MODEL_LOAD_FAILED"

    return "TRANSLATION_LOCAL_INFERENCE_FAILED"


def build_prompt(tokenizer, messages):
    kwargs = {
        "tokenize": False,
        "add_generation_prompt": True,
        "enable_thinking": False,
    }

    try:
        return tokenizer.apply_chat_template(messages, **kwargs)
    except TypeError:
        kwargs.pop("enable_thinking", None)
        return tokenizer.apply_chat_template(messages, **kwargs)


def translate_request(payload, model, tokenizer, mx, stream_generate, make_sampler):
    messages = payload.get("messages")
    options = payload.get("options") or {}

    if not isinstance(messages, list) or not messages:
        raise ValueError("Translation request messages are missing.")

    max_tokens = max(1, int(options.get("max_output_tokens") or 1800))
    temperature = float(options.get("temperature") or 0.0)
    top_p = float(options.get("top_p") or 1.0)
    prompt = build_prompt(tokenizer, messages)
    sampler = make_sampler(temp=temperature, top_p=top_p)
    started_at = time.perf_counter()
    parts = []
    final_response = None

    with contextlib.redirect_stdout(sys.stderr):
        for response in stream_generate(
            model,
            tokenizer,
            prompt=prompt,
            max_tokens=max_tokens,
            sampler=sampler,
        ):
            parts.append(response.text)
            final_response = response

    mx.synchronize()
    translated_text = "".join(parts).strip()
    input_tokens = getattr(final_response, "prompt_tokens", None)
    output_tokens = getattr(final_response, "generation_tokens", None)
    peak_memory = getattr(final_response, "peak_memory", None)
    finish_reason = getattr(final_response, "finish_reason", None)

    return {
        "translated_text": translated_text,
        "input_tokens": int(input_tokens) if input_tokens is not None else None,
        "output_tokens": int(output_tokens) if output_tokens is not None else None,
        "total_tokens": (
            int(input_tokens) + int(output_tokens)
            if input_tokens is not None and output_tokens is not None
            else None
        ),
        "estimated_cost": None,
        "elapsed_time": time.perf_counter() - started_at,
        "finish_reason": finish_reason,
        "peak_memory_gb": float(peak_memory) if peak_memory is not None else None,
        "memory": memory_snapshot(mx),
    }


def release_model(model, tokenizer, mx):
    del model
    del tokenizer
    gc.collect()

    try:
        mx.clear_cache()
        mx.synchronize()
    except Exception:
        pass


def main():
    args = parse_args()
    cache_dir = str(Path(args.cache_dir).expanduser().resolve())
    os.environ["HF_HOME"] = cache_dir
    os.environ["HF_HUB_CACHE"] = str(Path(cache_dir) / "hub")
    os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
    Path(cache_dir).mkdir(parents=True, exist_ok=True)
    was_cached = model_is_cached(args.model, cache_dir)
    emit({"type": "model_status", "cached": was_cached})

    try:
        import mlx.core as mx
        from mlx_lm import load, stream_generate
        from mlx_lm.sample_utils import make_sampler
    except Exception as exc:
        emit(
            {
                "type": "fatal",
                "code": "TRANSLATION_LOCAL_DEPENDENCY_MISSING",
                "message": (
                    "mlx-lm is not installed in the translation Python environment. "
                    "Run scripts/setup-translation-mlx.sh. " + str(exc)
                )[:2000],
            }
        )
        return 2

    load_started_at = time.perf_counter()

    try:
        with contextlib.redirect_stdout(sys.stderr):
            model, tokenizer = load(args.model)
        mx.synchronize()
    except Exception as exc:
        cached_after_attempt = model_is_cached(args.model, cache_dir)
        emit(
            {
                "type": "fatal",
                "code": error_code_for_exception(
                    exc, "load", cached_after_attempt
                ),
                "message": ("Unable to load local Qwen model: " + str(exc))[:2000],
                "details": {"model_cached": cached_after_attempt},
            }
        )
        return 3

    emit(
        {
            "type": "ready",
            "model_load_time": time.perf_counter() - load_started_at,
            "model_cached": was_cached,
            "memory": memory_snapshot(mx),
        }
    )

    for line in sys.stdin:
        try:
            payload = json.loads(line)
        except json.JSONDecodeError:
            continue

        if payload.get("type") == "shutdown":
            release_model(model, tokenizer, mx)
            emit({"type": "shutdown_complete"})
            return 0

        if payload.get("type") != "translate":
            continue

        request_id = payload.get("id")

        try:
            result = translate_request(
                payload, model, tokenizer, mx, stream_generate, make_sampler
            )
            emit({"type": "result", "id": request_id, "result": result})
        except Exception as exc:
            emit(
                {
                    "type": "error",
                    "id": request_id,
                    "code": error_code_for_exception(exc, "inference"),
                    "message": ("Local Qwen chunk inference failed: " + str(exc))[
                        :2000
                    ],
                    "details": {"memory": memory_snapshot(mx)},
                }
            )

    release_model(model, tokenizer, mx)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(130)
