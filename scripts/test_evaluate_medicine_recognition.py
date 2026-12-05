import csv
import tempfile
import unittest
from pathlib import Path

from evaluate_medicine_recognition import (
    ABSTAIN_LABEL,
    read_predictions,
    score_predictions,
    validate_tflite_artifact,
)


class MedicineRecognitionEvaluationTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)

    def tearDown(self):
        self.temporary.cleanup()

    def write_model(self, content=b"\x00\x00\x00\x00TFL3synthetic-unit-fixture"):
        model = self.root / "unit-fixture.tflite"
        model.write_bytes(content)
        return model

    def write_predictions(self, rows):
        path = self.root / "predictions.csv"
        with path.open("w", encoding="utf-8", newline="") as output:
            writer = csv.DictWriter(
                output,
                fieldnames=[
                    "sample_id",
                    "true_label",
                    "predicted_label",
                    "confidence",
                ],
            )
            writer.writeheader()
            writer.writerows(rows)
        return path

    def test_artifact_preflight_returns_a_sha256_for_tfl3_header(self):
        digest = validate_tflite_artifact(self.write_model())
        self.assertEqual(len(digest), 64)

    def test_rejects_non_tflite_artifact(self):
        with self.assertRaisesRegex(ValueError, "TFL3"):
            validate_tflite_artifact(self.write_model(b"not-a-model"))

    def test_scores_predictions_and_abstention_without_outputting_samples(self):
        rows = [
            {
                "sample_id": "opaque-1",
                "true_label": "class_a",
                "predicted_label": "class_a",
                "confidence": "0.91",
            },
            {
                "sample_id": "opaque-2",
                "true_label": "class_b",
                "predicted_label": ABSTAIN_LABEL,
                "confidence": "0.40",
            },
        ]
        predictions = read_predictions(self.write_predictions(rows))
        metrics = score_predictions(predictions)

        self.assertEqual(metrics["samples"], 2)
        self.assertEqual(metrics["abstained"], 1)
        self.assertEqual(metrics["coverage"], 0.5)
        self.assertEqual(metrics["top1_accuracy"], 0.5)
        self.assertEqual(metrics["covered_accuracy"], 1.0)
        self.assertFalse(metrics["clinical_acceptance"])
        self.assertNotIn("opaque-1", str(metrics))

    def test_rejects_duplicate_samples_and_out_of_range_confidence(self):
        duplicate = [
            {
                "sample_id": "same",
                "true_label": "class_a",
                "predicted_label": "class_a",
                "confidence": "0.5",
            },
            {
                "sample_id": "same",
                "true_label": "class_a",
                "predicted_label": "class_a",
                "confidence": "0.5",
            },
        ]
        with self.assertRaisesRegex(ValueError, "duplicate"):
            read_predictions(self.write_predictions(duplicate))

        invalid_confidence = [
            {
                "sample_id": "opaque-1",
                "true_label": "class_a",
                "predicted_label": "class_a",
                "confidence": "1.1",
            }
        ]
        with self.assertRaisesRegex(ValueError, "between 0 and 1"):
            read_predictions(self.write_predictions(invalid_confidence))


if __name__ == "__main__":
    unittest.main()
