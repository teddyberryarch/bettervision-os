# BETTERVISION TrueDepth Pilot 0.8 (iPhone, offline)

Recovered from the original measurement branch `bv/measurement-precision-20261223`, commit `b537a024a3cccf8a19a35b703045725cd07adf74`. The complete acquisition/landmark block (449 lines), preview/mark views, `DepthMath.swift`, and original math tests are reused. The original 0.7 app included production pair/push and an online exam view. Those paths are deliberately **not included** here. No edits to the original branch or production.

- iPhone device with supported TrueDepth camera, iOS 16 or later; unsigned developer IPA requires signing/installation separately.
- Combined mode: 12 synchronized frames, BV-FIT-1 / BV-FIT-2 JSON; optional two-point marks. Shape mode: BF1. Gap mode: BV1 references, three independent repeats exported together.
- Copy all three BV1 codes, one BF1 code, or BV-FIT JSON on device only, expires in 120 seconds; paste into consumer or store app TrueDepth reference review. Nothing is automatically sent, recorded, or converted to a clinical PD, prescription, fitting measurement, or order.
- `BVDepthCaptureView(onExport: ...)` is reusable via a future native host bridge. The callback is an explicit user action, and standalone build uses local-only pasteboard. The host integration itself is not yet wired.
- Native device capture and calibration remain unverified until an actual iPhone test. The CI math fixtures and compile checks do not certify accuracy.

Build workflow: `.github/workflows/bv-depth-pilot.yml`. Distinct bundle ID: `com.bettervision.depthpilot.offline`, app version 0.8. No signing secrets are stored.
