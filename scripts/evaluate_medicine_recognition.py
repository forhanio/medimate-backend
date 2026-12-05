#!/usr/bin/env python3
"""Score externally generated TFLite predictions; this script does no inference."""

import argparse
import csv
import hashlib
import json
import math
import sys
from pathlib import Path

ABSTAIN_LABEL = "__ABSTAIN__"
REQUIRED_COLUMNS = {"sample_id", "true_label", "predicted_label", "confidence"}


def validate_tflite_artifact(path: Path) -> str:
    if path.suffix.lower() != ".tflite":
        raise ValueError("model artifact must use the .tflite extension")

    digest = hashlib.sha256()
    size = 0
    header = b""
    with path.open("rb") as model:
        while chunk := model.read(1024 * 1024):
            if len(header) < 8:
                header += chunk[: 8 - len(header)]
            size += len(chunk)
            digest.update(chunk)

    if size < 8 or header[4:8] != b"TFL3":
        raise ValueError("model artifact does not contain the TFL3 file identifier")
    return digest.hexdigest()


def read_predictions(path: Path) -> list[dict[str, str | float]]:
    try:
        source = path.open("r", encoding="utf-8-sig", newline="")
    except OSError as error:
        raise ValueError("cannot read predictions CSV") from error

    rows: list[dict[str, str | float]] = []
    seen_samples: set[str] = set()
    with source:
        reader = csv.DictReader(source)
        if reader.fieldnames is None or not REQUIRED_COLUMNS.issubset(
            set(reader.fieldnames)
        ):
            raise ValueError("predictions CSV is missing required columns")

        for line_number, row in enumerate(reader, start=2):
            sample_id = (row.get("sample_id") or "").strip()
            true_label = (row.get("true_label") or "").strip()
            predicted_label = (row.get("predicted_label") or "").strip()
            if not sample_id or not true_label or not predicted_label:
                raise ValueError(f"predictions CSV has an empty field at line {line_number}")
            if sample_id in seen_samples:
                raise ValueError("predictions CSV contains duplicate sample IDs")
            if true_label == ABSTAIN_LABEL:
                raise ValueError("ground-truth labels cannot use the abstain label")
            seen_samples.add(sample_id)

            try:
                confidence = float(row.get("confidence", ""))
            except (TypeError, ValueError) as error:
                raise ValueError(f"invalid confidence at line {line_number}") from error
            if not math.isfinite(confidence) or not 0 <= confidence <= 1:
                raise ValueError(f"confidence must be between 0 and 1 at line {line_number}")

            rows.append(
                {
                    "true_label": true_label,
                    "predicted_label": predicted_label,
                    "confidence": confidence,
                }
            )

    if not rows:
        raise ValueError("predictions CSV contains no evaluation rows")
    return rows


def score_predictions(rows: list[dict[str, str | float]]) -> dict[str, object]:
    truth = [str(row["true_label"]) for row in rows]
    predicted = [str(row["predicted_label"]) for row in rows]
    labels = sorted(set(truth))
    count = len(rows)
    covered = sum(label != ABSTAIN_LABEL for label in predicted)
    correct = sum(actual == guess for actual, guess in zip(truth, predicted))
    covered_correct = sum(
        actual == guess
        for actual, guess in zip(truth, predicted)
        if guess != ABSTAIN_LABEL
    )

    per_class: list[dict[str, object]] = []
    f1_values: list[float] = []
    for label in labels:
        true_positive = sum(
            actual == label and guess == label
            for actual, guess in zip(truth, predicted)
        )
        false_positive = sum(
            actual != label and guess == label
            for actual, guess in zip(truth, predicted)
        )
        false_negative = sum(
            actual == label and guess != label
            for actual, guess in zip(truth, predicted)
        )
        support = sum(actual == label for actual in truth)
        precision = (
            true_positive / (true_positive + false_positive)
            if true_positive + false_positive
            else 0.0
        )
        recall = true_positive / support
        f1 = (
            2 * precision * recall / (precision + recall)
            if precision + recall
            else 0.0
        )
        f1_values.append(f1)
        per_class.append(
            {
                "label": label,
                "support": support,
                "precision": round(precision, 6),
                "recall": round(recall, 6),
                "f1": round(f1, 6),
            }
        )

    return {
        "evaluation_type": "offline_prediction_scoring_only",
        "clinical_acceptance": False,
        "samples": count,
        "abstained": count - covered,
        "coverage": round(covered / count, 6),
        "top1_accuracy": round(correct / count, 6),
        "covered_accuracy": round(covered_correct / covered, 6) if covered else None,
        "macro_f1_over_ground_truth_classes": round(
            sum(f1_values) / len(f1_values), 6
        ),
        "per_class": per_class,
    }


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description=__doc__,
    )
    parser.add_argument("--model", required=True, type=Path)
    parser.add_argument("--predictions-csv", required=True, type=Path)
    parser.add_argument("--dataset-reference", required=True)
    parser.add_argument("--dataset-license", required=True)
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if not args.dataset_reference.strip() or not args.dataset_license.strip():
        print("dataset reference and license must be non-empty", file=sys.stderr)
        return 2
    try:
        model_sha256 = validate_tflite_artifact(args.model)
        rows = read_predictions(args.predictions_csv)
    except (OSError, ValueError, csv.Error) as error:
        print(str(error), file=sys.stderr)
        return 2

    result = {
        "model_sha256": model_sha256,
        "dataset_reference": args.dataset_reference.strip(),
        "dataset_license": args.dataset_license.strip(),
        **score_predictions(rows),
    }
    print(json.dumps(result, indent=2, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
