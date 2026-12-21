# OSACAD release snapshot - 0.31.586 (versionCode 615)

- Version: **0.31.586**
- versionCode: **615** (`android/app/build.gradle`)
- Build date: 2026-12-21
- Branch: `release/0.31.586` (read-only snapshot, do not develop here)
- Tag: `v0.31.586`
- Source tree: 701 files. `SHA256SUMS` lists 699 of them and all 699 verify; the two it does not list are the two `SHA256SUMS` files themselves.
- Source archive (the zip this branch was unpacked from): sha256 `47dea817bf80e3bbe7a049f25807a6f67da5780766e0cf432af5e256fbe9ca3e`, attached to the GitHub Release `v0.31.586`.
- APK: `OSACAD-0.31.586.apk`, sha256 `374b916a9565fcb171a5f6cdfbf8ea4d82b536fe63bfa2e1745533c747ebd4d2`, attached to the same Release.
- `cad/cad.html` in this tree is byte-identical to `assets/cad.html` inside the APK (sha256 `2c37ffd4b62ca6dbc42dd2de0a7403881a1d1eb6b176bc8bd8120541fe0ad4ad`).
- No keystore, password, key or token is stored in this repository. Release signing reads `BLDGEN_KS` and `BLDGEN_KS_PASS` from the build environment.
- `CHANGES.md` in the source tree stops at 0.31.267 - this file and the GitHub Release notes are the record for this version.

## What changed in 0.31.586

- Thumbnail card on the start screen: it takes the drawing's own ink box off the painted canvas, fills the card with it, and grows every ink pixel by one so a hairline stays a line at 96 px. Measured: test-plan.dxf 5.6% ink (was 0.2%), the villa file 13.2%.
- New save gate: `CAD.saveVerified` writes the DXF, reads it back, compares, and blocks the save when an element is missing, extra or non-finite. 14 regression tests.
- Known fault in this build, fixed in 0.31.587: the gate also blocked saving a drawing made inside the app ("missing 42, extra 42"), because the file read back carries a handle the in-memory entity never had.
