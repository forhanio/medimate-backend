# TFLite medicine-recognition integration and evaluation

## Current state

No `.tflite` model, licensed medicine-image dataset, class-label contract, or
evaluation annotations are present. The app does not perform medicine
recognition and must not display inferred medicine names. The local evaluator
below scores predictions produced by a separately validated inference runner;
it does not load a model, preprocess images, run inference, or establish
clinical suitability.

Its `TFL3` magic-byte check is only an artifact preflight. It is not a
FlatBuffer/schema validation and does not prove that the file can be loaded by
TensorFlow Lite.

## Required assets and integration contract

Before implementing an app inference adapter, obtain and review:

- A model file with documented architecture, input tensor shape, color order,
  resize/crop policy, normalization, output tensors, labels, confidence
  semantics, quantization, and runtime version.
- Written model and dataset license/usage rights, redistribution terms,
  provenance, data handling constraints, and attribution requirements.
- A stable class-label file with an explicit unknown/abstain policy. Avoid
  mapping uncertain outputs to a medicine name.
- Separate training, tuning, and locked evaluation partitions. Prevent
  patient/image/batch leakage and near-duplicate leakage. Document out-of-
  distribution and poor-quality image behavior.
- A validated preprocessing implementation that exactly matches the model
  contract, runs offline, uses bounded image size/memory, and does not upload
  images without separate explicit consent and privacy review.

The app must present predictions as unverified suggestions, allow abstention,
avoid dosage or treatment advice, and require the user to confirm package
label/prescription with a pharmacist or clinician. It must not auto-create or
modify a medication record from a recognition result.

## Evaluation workflow

1. Obtain licensed, representative, labeled images and freeze the evaluation
   split before model selection. Keep the test split out of training and
   threshold tuning.
2. Run an independently validated TFLite inference runner with the documented
   preprocessing and model artifact. Produce a UTF-8 CSV with exactly these
   columns:

   ```text
   sample_id,true_label,predicted_label,confidence
   ```

   `sample_id` must be a non-identifying opaque identifier. Use
   `__ABSTAIN__` for a deliberate abstention. Confidence must be numeric in
   `[0,1]`.
3. Evaluate the output with the script below, supplying the real model artifact
   and license/dataset references. The script emits aggregate metrics only; it
   does not print sample IDs or image paths.
4. Have an independent reviewer verify model/dataset hashes, split integrity,
   label mapping, and that predictions came from the declared runner. The
   script cannot independently prove this provenance.
5. Report top-1 accuracy, coverage, covered accuracy, per-class precision,
   recall, F1/support, class imbalance, and failure/abstention behavior. Add
   top-k and calibration analysis only when implemented and validated.
6. Predefine acceptance thresholds with clinical/product owners. Review
   false-positive medicine confusions and low-confidence behavior before any
   release. No metric alone establishes safety or clinical utility.

Example (paths and provenance identifiers are placeholders):

```sh
python3 scripts/evaluate_medicine_recognition.py \
  --model /secure/path/validated-model.tflite \
  --predictions-csv /secure/path/locked-eval-predictions.csv \
  --dataset-reference APPROVED_DATASET_REVISION \
  --dataset-license APPROVED_LICENSE_REFERENCE
```

Use only authorized local files. The example was not run against a real model
or dataset and reports no model accuracy.

## Evaluator checks

```sh
python3 -m unittest discover -s scripts -p 'test_*.py'
```

Unit fixtures are synthetic and test input validation/metric arithmetic only.
They are not model outputs, a dataset, an accuracy result, or a clinical
acceptance report.

## Release gate

Recognition remains **BLOCKED** until the licensed model and dataset,
preprocessing/runtime contract, independent locked-split evaluation,
clinician/product thresholds, privacy review, offline behavior, and Android
device/resource checks are complete and signed off. Never substitute a
placeholder model or fabricate predictions to clear this gate.
