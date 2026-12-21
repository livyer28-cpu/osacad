# OSACAD release snapshot - 0.31.588 (versionCode 617)

- Version: **0.31.588**
- versionCode: **617** (`android/app/build.gradle`)
- Build date: 2026-12-21
- Branch: `release/0.31.588` (read-only snapshot, do not develop here)
- Tag: `v0.31.588`
- Source tree: 701 files. `SHA256SUMS` lists 699 of them and all 699 verify; the two it does not list are the two `SHA256SUMS` files themselves.
- Source archive (the zip this branch was unpacked from): sha256 `adcb4be8d4696fe9897d5feb311027c115ba52a18bc5b32e9416b844e82d8198`, attached to the GitHub Release `v0.31.588`.
- APK: `OSACAD-0.31.588.apk`, sha256 `3a7ec7def5f5dc18f188c5f7213a94c5efcbccaa0da29a7fc3fdb6d0a1f2d95d`, attached to the same Release.
- `cad/cad.html` in this tree is byte-identical to `assets/cad.html` inside the APK (sha256 `f8ede0b478e3fe05c006b4d4bb600a67aba3af681adc38f51a78b8afe55c3864`).
- No keystore, password, key or token is stored in this repository. Release signing reads `BLDGEN_KS` and `BLDGEN_KS_PASS` from the build environment.
- `CHANGES.md` in the source tree stops at 0.31.267 - this file and the GitHub Release notes are the record for this version.

## What changed in 0.31.588

- Villa save fixed. Three separate causes: the comparison leaned on the handle, which the writer renumbers on every save (1000 in the drawing, 1157 in the file), so every handled entity counted missing and extra at once; TEXT carries its point twice, as `p` and as `x`/`y`, and the read-back has only `p`; and a polyline's all-zero bulge array and a circle's default extrusion are written as "nothing" because they are the defaults. The gate now ignores the handle, drops `x`/`y` when `p` is present, and treats those two defaults as absent.
- Known at release, fixed in 0.31.590: a 2,739-entity villa still failed with 14 missing / 14 extra, all TEXT where the drawing carries `l` and the file carries `layer`.
