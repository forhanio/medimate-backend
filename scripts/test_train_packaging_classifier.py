import csv
import tempfile
import unittest
from pathlib import Path

from train_packaging_classifier import UNKNOWN, assess_held_out, read_manifest, validation_threshold


class PackagingPreflightTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.manifest = self.root / "manifest.csv"
        self.rows = []
        for split, count in (("train", 3), ("validation", 2), ("test", 2)):
            labels = ["blister", "bottle"] if split == "train" else ["blister", "bottle", UNKNOWN]
            for label in labels:
                for index in range(count):
                    specimen = f"{split}-{label}-{index}"
                    file = f"{specimen}.png"
                    (self.root / file).write_bytes(specimen.encode())
                    self.rows.append([file, label, specimen, split])

    def load(self):
        with self.manifest.open("w", newline="") as stream:
            writer = csv.writer(stream)
            writer.writerow(["file", "category", "specimen", "split"])
            writer.writerows(self.rows)
        return read_manifest(self.manifest, self.root)

    def test_requires_explicit_independent_support(self):
        self.assertEqual(self.load()[1], ["blister", "bottle"])
        self.rows.pop()
        with self.assertRaisesRegex(ValueError, "distinct specimens"):
            self.load()

    def test_rejects_physical_strip_reused_across_splits(self):
        self.rows[6][2] = self.rows[0][2]
        with self.assertRaisesRegex(ValueError, "crosses"):
            self.load()

    def test_rejects_duplicate_image_even_when_specimen_label_differs(self):
        self.rows[7][0] = self.rows[0][0]
        with self.assertRaisesRegex(ValueError, "duplicate image"):
            self.load()

    def test_validation_only_threshold_can_refuse_an_unsafe_candidate(self):
        rows = [
            {"true_label": "bottle", "predicted_label": "bottle", "confidence": 0.88},
            {"true_label": "blister", "predicted_label": "blister", "confidence": 0.93},
            {"true_label": UNKNOWN, "predicted_label": "blister", "confidence": 0.55},
        ]
        self.assertEqual(validation_threshold(rows, 0, 0.5), 0.88)
        rows[2]["confidence"] = 0.99
        with self.assertRaisesRegex(ValueError, "no validation threshold"):
            validation_threshold(rows, 0, 0.5)

    def test_export_gate_checks_the_frozen_threshold_on_held_out_images(self):
        rows = [
            {"true_label": "bottle", "predicted_label": "bottle", "confidence": 0.92},
            {"true_label": "blister", "predicted_label": "blister", "confidence": 0.91},
            {"true_label": UNKNOWN, "predicted_label": "blister", "confidence": 0.61},
        ]
        evaluate = lambda: assess_held_out(rows, 0.90, 0.05, 0.75, 0.80)
        self.assertTrue(evaluate()[-1])
        rows[2]["confidence"] = 0.95
        _, _, _, unknown_rate, accepted = evaluate()
        self.assertEqual(unknown_rate, 1.0)
        self.assertFalse(accepted)
        rows[2]["confidence"] = 0.61
        rows[1]["predicted_label"] = "bottle"
        self.assertFalse(evaluate()[-1])
        rows[1]["confidence"] = 0.20
        self.assertFalse(evaluate()[-1])
