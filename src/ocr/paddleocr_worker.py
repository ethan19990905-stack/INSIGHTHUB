#!/usr/bin/env python3
import argparse
import json
import sys
import time


def emit(payload):
    print(json.dumps(payload, ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--image", required=True)
    parser.add_argument("--index", required=True)
    args = parser.parse_args()
    started_at = time.time()

    try:
        from paddleocr import PaddleOCR
    except Exception as exc:
        emit({
            "imageIndex": int(args.index),
            "source": args.image,
            "text": "",
            "success": False,
            "error": (
                "PaddleOCR is not installed or failed to import: "
                + str(exc)
            ),
            "engine": "paddleocr"
        })
        return 0

    try:
        ocr = PaddleOCR(use_angle_cls=True, lang="ch")
        raw = ocr.ocr(args.image, cls=True)
        lines = []
        confidences = []

        for page in raw or []:
            for item in page or []:
                if len(item) < 2:
                    continue

                text_info = item[1]

                if not text_info:
                    continue

                text = text_info[0] if len(text_info) > 0 else ""
                confidence = text_info[1] if len(text_info) > 1 else None

                if text:
                    lines.append(str(text).strip())

                if isinstance(confidence, (int, float)):
                    confidences.append(float(confidence))

        confidence = (
            sum(confidences) / len(confidences)
            if len(confidences) > 0
            else None
        )
        emit({
            "imageIndex": int(args.index),
            "source": args.image,
            "text": "\n".join([line for line in lines if line]),
            "success": True,
            "error": None,
            "confidence": confidence,
            "durationMs": int((time.time() - started_at) * 1000),
            "engine": "paddleocr"
        })
        return 0
    except Exception as exc:
        emit({
            "imageIndex": int(args.index),
            "source": args.image,
            "text": "",
            "success": False,
            "error": str(exc),
            "engine": "paddleocr"
        })
        return 0


if __name__ == "__main__":
    sys.exit(main())
