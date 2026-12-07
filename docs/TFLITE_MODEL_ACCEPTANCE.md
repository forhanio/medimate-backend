# TFLite medicine-recognition integration and evaluation

## Instructor requirement and candidate review

The instructor requires on-device TensorFlow Lite inference for medicine
strip/category recognition. The scanner remains blocked. No validated model
or substitute prediction is included in the submission.

| Candidate | Evidence | Decision |
|---|---|---|
| [Pharmassist, DOI 10.17632/zbnhmbbymd.1](https://data.mendeley.com/datasets/zbnhmbbymd/1) | CC BY 4.0, 53 tablet/strip classes. Repository metadata lists 2,050 original and 2,947 augmented photographs. The downloadable CSV received HTTP 403 during this workspace review. | Relevant training candidate. Verify physical-strip grouping and keep related originals/augmented copies together. The listing does not provide a validated trained TensorFlow Lite artifact. |
| [Pharmassist v2 on Roboflow](https://universe.roboflow.com/kapstudying/pharmassistv2) | CC BY 4.0, 53 labels and one public dataset version. The project listed zero trained models. The advertised general detection API is hosted. | Candidate for obtaining images. Verify provenance and independence from the Mendeley dataset before splitting. It provides no suitable on-device weights. |
| [MedPackID, DOI 10.17632/d23kndp3sv.1](https://data.mendeley.com/datasets/d23kndp3sv/1) | CC BY 4.0, 1,444 images and predefined splits. published benchmark tasks include packaging and pill detection using a regional dataset. | Useful independent packaging research. Evaluated detector/local retrieval results are not evidence for a validated target-market on-device strip classifier. |

Required to unblock: a redistributable trained `.tflite` file or complete
accessible training data with provenance, ordered labels, exact input and
output tensor specifications, representative local device/packaging samples,
and an independent evaluation split that keeps image variants and physical
strips together. Freeze the labels and test split before export. The app
needs camera/gallery boundaries, uncertainty and abstention, explicit user
confirmation and Android offline inference evidence before acceptance.
Record per-class metrics and unseen-package rejection, and link any
approved visual result to the edit form without auto-saving it.

## r3 reproducible preparation

`scripts/train_packaging_classifier.py` accepts a reviewed CSV with header
`file,category,specimen,split`. Use broad categorical labels such as
`blister` or `bottle`, and reserve `__UNKNOWN__` for independently collected
validation/test examples. Use a physical package identifier for `specimen`.
Put all views, crops and augmentations of that package in the same split.
The preflight rejects cross-split specimen IDs, duplicate image bytes,
unsupported inputs and missing per-class group support. A maintainer must
also review near duplicates, original license/attribution, and independent
coverage. A successful preflight is a lower bound, not quality certification.

```bash
python3 -B scripts/train_packaging_classifier.py --preflight \
  --manifest /approved/packs/manifest.csv --image-root /approved/packs/images
python3 -B scripts/train_packaging_classifier.py \
  --manifest /approved/packs/manifest.csv --image-root /approved/packs/images \
  --output ./packaging-experiment
```

Use a compatible Python/TensorFlow CPU environment with NumPy and Pillow for
the training command. The standard-library preflight and its four regression
cases run independently of TensorFlow. Training fixes the random seed,
exports the actual TensorFlow Lite file, chooses an abstention threshold
from validation only, and runs the exported model on the held-out set. It
emits the ordered labels, model SHA-256, tensor/preprocessing contract,
coverage, unknown false acceptance, per-class metrics and confusion matrix.
Record and retain failure examples with the approved evaluation dataset.
The untouched test set may not inform tuning.

No approved local specimen-grouped data or trained artifact was available in
r3. These commands do not currently produce a submission model. The
synthetic tests exercise validation logic only. Before camera/gallery
integration and disclosure, validate actual Android offline inference,
uncertainty/low-confidence rejection, safe editable confirmation, and the
absence of medicine identity or dose suggestions.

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

## r4 dataset access checks

- The Mendeley Pharmassist, MedPackID and Mobile-Captured Pharmaceutical
  Packages download metadata requests returned HTTP 403 from this
  environment. Repository catalogs were visible, while image bytes,
  specimen group identifiers and proposed split contents remained
  unavailable for integrity inspection.
- [Mobile-Captured Pharmaceutical Packages](https://data.mendeley.com/datasets/bjy2svvmn8/1)
  lists CC BY 4.0, 150 physical packages and 26 views per package. It
  remains a candidate after checking the package-format labels, package
  groups, coverage and an independent unknown set. Multiple views of
  the same package belong in one split.
- The 4 training-preflight and 4 evaluator regression cases passed with
  synthetic fixtures. A verified TFLite artifact, labels and independent
  model performance metrics remain blocked on the assets above.

## r5 corpus inspection and held-out release gate

| Public artifact checked | Result |
|---|---|
| [Pharmassist](https://data.mendeley.com/datasets/zbnhmbbymd/1) metadata | Publisher SHA-256 verified. All 4,997 image IDs are unique. The metadata contains 2,050 raw and 2,947 augmented rows and 53 medicine labels, with no physical-blister grouping column or augmentation-parent mapping. A random image split cannot establish independence. |
| [Mobile-Captured Pharmaceutical Medication Packages](https://data.mendeley.com/datasets/bjy2svvmn8/1) workbook | Publisher SHA-256 verified. The workbook indexes 150 medications by product, dose, size and dosage form. Dosage form is not a visual packaging class. A specimen-to-photo manifest and independently reviewed visual format labels are needed. |
| [MedPackID](https://data.mendeley.com/datasets/d23kndp3sv/1) YOLO labels | Publisher SHA-256 verified. The task distinguishes packaging and pills, with no separate blister, bottle and carton labels. The paper reports identity overlap across its predefined partitions. These labels alone do not support the requested physical-package-grouped classification. |
| [MEDISEG publisher metadata](https://api.figshare.com/v2/articles/28574786) | CC BY 4.0 segmentation dataset focused on pills. It may supply negative candidates after review. The published task does not provide the missing independently grouped visual package classes. |
| Hugging Face candidate `timlrx-resaro/meds-images` and `gokuljegadeesan/Medicine_boxes_annotated` | Public catalog APIs returned no license declaration. Excluded from the training corpus. |

r5 records a frozen held-out gate with engineering defaults of at least 50% known coverage, at least 80% accuracy among covered known samples and at most 5% false acceptance on unknown samples. Threshold selection still uses validation only. These limits are reproducibility settings and do not establish clinical suitability. The report and confusion matrix remain available when the held-out result fails. The deployable model and ordered labels are saved only after the gate passes. Regression tests use synthetic inputs to check coverage, accuracy and unknown rejection separately.

Required next inputs are a redistribution-licensed, independently reviewed image corpus with grouped physical package or product IDs; ordered visual packaging classes; and a separately collected unknown set representing varied capture devices/backgrounds. Prefer a documented train/validation/test manifest that ties augmentations to the original specimen. Alternatively supply a licensed prevalidated TFLite file with its exact preprocessing/tensor contract and independent evidence. A compatible TensorFlow CPU runtime is required to train the bundled pipeline. The current workspace has no such corpus or TensorFlow installation. No recognition model, camera inference or accuracy numbers are included in r5.

## 8 December follow-up on public corpora and models

| Candidate and source | License and suitability |
|---|---|
| [PharmaPack conference record](https://zenodo.org/records/1159780) and [paper](https://www.eurasip.org/Proceedings/Eusipco/Eusipco2017/papers/1570347067.pdf) | The publisher record hosts the paper only. The documented original dataset site was inaccessible during this review. The paper says packages were to be made publicly available and describes enrollment plus repeated views of the **same** enrolled packages for matching. A usable corpus with verifiable image reuse terms, packaging-type labels, and independent specimen partitions was unavailable for review. |
| [Ultralytics Medical-pills](https://huggingface.co/datasets/Ultralytics/Medical-pills) | Publisher marks the dataset AGPL-3.0 and describes proof-of-concept object detection. Available annotations are bounding boxes for individual pills, not visual packaging categories such as blister, carton and bottle. A specimen-keyed independent package evaluation manifest was unavailable. |
| [Deep Package Detection](https://github.com/industoai/Deep-Package-Detection) | Repo marks CC BY-NC 4.0 and publishes a general industrial package detector. Its bottles, cans, cartons and jars do not establish medicine-package or blister coverage or independent medical-package evaluation. |
| [PillScanServer](https://github.com/PillScan365/PillScanServer) | The public implementation describes external OpenAI vision and a Taiwan medication catalog. It is a hosted inference workflow and does not supply a redistributable, independently validated on-device TFLite classifier. |

The previous publisher-checksummed Pharmassist, Mobile-Captured and MedPackID results remain above. No reviewed candidate supplied all of documented usage rights, visual packaging categories, physical-specimen grouping, and independent known/unknown evaluation. No model was trained or integrated on that evidence.
