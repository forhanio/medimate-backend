#!/usr/bin/env python3
"""Train a package-category classifier from a reviewed specimen-grouped manifest."""

import argparse
import csv
import hashlib
import json
import math
import re
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path

from evaluate_medicine_recognition import ABSTAIN_LABEL, score_predictions, validate_tflite_artifact

UNKNOWN = "__UNKNOWN__"
SPLITS = ("train", "validation", "test")
IMAGE_SIZE = 128
SEED = 1729


@dataclass(frozen=True)
class Sample:
    path: Path
    label: str
    specimen: str
    split: str


def read_manifest(manifest: Path, image_root: Path) -> tuple[list[Sample], list[str]]:
    image_root = image_root.resolve(strict=True)
    samples = []
    groups = {}
    hashes = set()
    support = defaultdict(set)
    with manifest.open(encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source)
        if reader.fieldnames != ["file", "category", "specimen", "split"]:
            raise ValueError("manifest must contain file,category,specimen,split in that order")
        for row in reader:
            file, label, specimen, split = [row[column] or "" for column in reader.fieldnames]
            if split not in SPLITS or not specimen or not (
                label == UNKNOWN or re.fullmatch(r"[a-z][a-z0-9_-]{1,39}", label)
            ):
                raise ValueError("invalid category, specimen or split")
            if label == UNKNOWN and split == "train":
                raise ValueError("unknown packages must be reserved for validation and test")
            if groups.setdefault(specimen, (label, split)) != (label, split):
                raise ValueError("a physical specimen crosses categories or splits")
            path = (image_root / file).resolve(strict=True)
            if (
                not path.is_relative_to(image_root) or not path.is_file()
                or path.suffix.lower() not in {".jpg", ".jpeg", ".png"}
                or not 0 < path.stat().st_size <= 12 * 1024 * 1024
            ):
                raise ValueError("image is outside the dataset or has an unsupported format or size")
            with path.open("rb") as image:
                digest = hashlib.file_digest(image, "sha256").hexdigest()
            if digest in hashes:
                raise ValueError("duplicate image bytes found in the manifest")
            hashes.add(digest)
            support[split, label].add(specimen)
            samples.append(Sample(path, label, specimen, split))
    labels = sorted({sample.label for sample in samples if sample.label != UNKNOWN})
    if len(labels) < 2:
        raise ValueError("at least two package categories are required")
    for split, minimum in zip(SPLITS, [3, 2, 2]):
        required = labels if split == "train" else labels + [UNKNOWN]
        for label in required:
            if len(support[split, label]) < minimum:
                raise ValueError(f"{split}/{label} requires at least {minimum} distinct specimens")
    return samples, labels


def validation_threshold(rows, max_unknown_accept, minimum_known_coverage):
    known = [row for row in rows if row["true_label"] != UNKNOWN]
    unknown = [row for row in rows if row["true_label"] == UNKNOWN]
    thresholds = sorted({0.0, 1.0, *(float(row["confidence"]) for row in rows)})
    best = None
    for threshold in thresholds:
        covered = [row for row in known if row["confidence"] >= threshold]
        false_accept_rate = sum(row["confidence"] >= threshold for row in unknown) / len(unknown)
        if len(covered) / len(known) < minimum_known_coverage or false_accept_rate > max_unknown_accept:
            continue
        accurate = sum(row["true_label"] == row["predicted_label"] for row in covered)
        candidate = (accurate / len(covered), len(covered), threshold)
        if best is None or candidate > best:
            best = candidate
    if best is None:
        raise ValueError("no validation threshold satisfies the declared unknown/coverage limits")
    return best[2]


def assess_held_out(rows, threshold, max_unknown, min_coverage, min_accuracy):
    evaluated = [
        {**row, "predicted_label": (
            row["predicted_label"] if row["confidence"] >= threshold else ABSTAIN_LABEL
        )}
        for row in rows
    ]
    known = [row for row in evaluated if row["true_label"] != UNKNOWN]
    unknown = [row for row in evaluated if row["true_label"] == UNKNOWN]
    if not known or not unknown:
        raise ValueError("held-out evaluation requires both known and unknown images")
    known_covered = [row for row in known if row["predicted_label"] != ABSTAIN_LABEL]
    correct = sum(row["true_label"] == row["predicted_label"] for row in known_covered)
    accuracy = correct / len(known_covered) if known_covered else 0.0
    unknown_rate = sum(row["predicted_label"] != ABSTAIN_LABEL for row in unknown) / len(unknown)
    accepted = (
        len(known_covered) / len(known) >= min_coverage
        and accuracy >= min_accuracy
        and unknown_rate <= max_unknown
    )
    return evaluated, score_predictions(known), len(unknown), unknown_rate, accepted


def run_training(samples, labels, manifest, output, epochs, max_unknown, min_coverage, min_accuracy):
    import numpy as np
    import tensorflow as tf
    from PIL import Image, ImageOps

    Image.MAX_IMAGE_PIXELS = 16_000_000
    tf.keras.utils.set_random_seed(SEED)
    tf.config.experimental.enable_op_determinism()
    class_ids = {label: index for index, label in enumerate(labels)}

    def pixels(path):
        with Image.open(path) as source:
            if source.width * source.height > Image.MAX_IMAGE_PIXELS:
                raise ValueError("image exceeds the decoded pixel budget")
            oriented = ImageOps.exif_transpose(source).convert("RGB")
            return np.asarray(oriented.resize((IMAGE_SIZE, IMAGE_SIZE), Image.Resampling.BILINEAR), dtype=np.float32)

    def dataset(split):
        members = [sample for sample in samples if sample.split == split and sample.label != UNKNOWN]

        def load_pairs():
            for sample in members:
                yield pixels(sample.path), class_ids[sample.label]

        data = tf.data.Dataset.from_generator(load_pairs, output_signature=(
            tf.TensorSpec((IMAGE_SIZE, IMAGE_SIZE, 3), tf.float32), tf.TensorSpec((), tf.int32)
        ))
        if split == "train":
            data = data.shuffle(min(len(members), 100), seed=SEED)
        return data.batch(16).prefetch(1)

    model = tf.keras.Sequential([
        tf.keras.Input((IMAGE_SIZE, IMAGE_SIZE, 3)),
        tf.keras.layers.Rescaling(1.0 / 255),
        tf.keras.layers.Conv2D(16, 3, strides=2, activation="relu"),
        tf.keras.layers.MaxPooling2D(),
        tf.keras.layers.Conv2D(32, 3, activation="relu"),
        tf.keras.layers.MaxPooling2D(),
        tf.keras.layers.Conv2D(64, 3, activation="relu"),
        tf.keras.layers.GlobalAveragePooling2D(),
        tf.keras.layers.Dense(len(labels), activation="softmax"),
    ])
    model.compile(optimizer="adam", loss="sparse_categorical_crossentropy")
    model.fit(dataset("train"), validation_data=dataset("validation"), epochs=epochs,
              callbacks=[tf.keras.callbacks.EarlyStopping(patience=4, restore_best_weights=True)])

    converter = tf.lite.TFLiteConverter.from_keras_model(model)
    model_bytes = converter.convert()
    interpreter = tf.lite.Interpreter(model_content=model_bytes, num_threads=1)
    interpreter.allocate_tensors()
    input_index = interpreter.get_input_details()[0]["index"]
    output_index = interpreter.get_output_details()[0]["index"]

    def infer(split):
        for sample in samples:
            if sample.split != split:
                continue
            interpreter.set_tensor(input_index, pixels(sample.path)[None, ...])
            interpreter.invoke()
            scores = interpreter.get_tensor(output_index)[0]
            index = int(np.argmax(scores))
            confidence = float(scores[index])
            if not math.isfinite(confidence) or not 0 <= confidence <= 1:
                raise ValueError("invalid TensorFlow Lite probability")
            yield {"true_label": sample.label, "predicted_label": labels[index], "confidence": confidence}

    threshold = validation_threshold(list(infer("validation")), max_unknown, min_coverage)
    test_rows, metrics, unknown_support, unknown_rate, accepted = assess_held_out(
        list(infer("test")), threshold, max_unknown, min_coverage, min_accuracy,
    )
    matrix = [[sum(row["true_label"] == truth and row["predicted_label"] == predicted
                   for row in test_rows) for predicted in labels + [ABSTAIN_LABEL]]
              for truth in labels + [UNKNOWN]]
    contract = {
        "model_version": "packaging-category-v1", "labels": labels, "seed": SEED,
        "preprocessing": {"layout": "NHWC", "shape": [1, IMAGE_SIZE, IMAGE_SIZE, 3],
                          "dtype": "float32", "pixels": "RGB 0-255 with EXIF orientation and bilinear resize",
                          "normalization": "internal division by 255"},
        "threshold": threshold, "unknown_test_support": unknown_support,
        "unknown_false_accept_rate": unknown_rate,
        "held_out_gate": {"accepted": accepted, "minimum_known_coverage": min_coverage,
                          "minimum_covered_accuracy": min_accuracy, "maximum_unknown_false_accept_rate": max_unknown},
        "evaluation": {**metrics, "evaluation_type": "held_out_tflite_inference"},
        "tensorflow": tf.__version__, "manifest_sha256": hashlib.sha256(manifest.read_bytes()).hexdigest(),
        "model_sha256": hashlib.sha256(model_bytes).hexdigest(),
    }
    output.mkdir()
    (output / "model-card.json").write_text(json.dumps(contract, indent=2) + "\n", encoding="utf-8")
    with (output / "confusion.csv").open("w", encoding="utf-8", newline="") as source:
        writer = csv.writer(source)
        writer.writerow(["actual/predicted", *labels, ABSTAIN_LABEL])
        writer.writerows([label, *row] for label, row in zip(labels + [UNKNOWN], matrix))
    if not accepted:
        raise ValueError("held-out release gate failed; evaluation evidence saved without a deployable model")
    model_file = output / "packaging.tflite"
    model_file.write_bytes(model_bytes)
    if validate_tflite_artifact(model_file) != contract["model_sha256"]:
        raise ValueError("exported model does not match the evaluated artifact")
    (output / "labels.json").write_text(json.dumps(labels, indent=2) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", required=True, type=Path)
    parser.add_argument("--image-root", required=True, type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--preflight", action="store_true", help="check group/split rules without TensorFlow")
    parser.add_argument("--epochs", type=int, default=25)
    parser.add_argument("--max-unknown-accept", type=float, default=0.05)
    parser.add_argument("--minimum-known-coverage", type=float, default=0.50)
    parser.add_argument("--minimum-covered-accuracy", type=float, default=0.80)
    args = parser.parse_args()
    if not (0 <= args.max_unknown_accept < 1 and 0 < args.minimum_known_coverage <= 1
            and 0 < args.minimum_covered_accuracy <= 1 and args.epochs > 0):
        parser.error("invalid validation limits or epoch count")
    if not args.preflight and (args.output is None or args.output.exists()):
        parser.error("training requires a new --output directory")
    try:
        samples, labels = read_manifest(args.manifest, args.image_root)
        if args.preflight:
            print(json.dumps({"samples": len(samples), "categories": labels,
                              "split_counts": {split: sum(s.split == split for s in samples) for split in SPLITS}}))
        else:
            run_training(samples, labels, args.manifest, args.output, args.epochs,
                         args.max_unknown_accept, args.minimum_known_coverage, args.minimum_covered_accuracy)
    except (OSError, ValueError, ImportError) as error:
        parser.exit(2, f"{error}\n")


if __name__ == "__main__":
    main()
