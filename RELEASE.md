# OSACAD release snapshot - 0.31.587 (versionCode 616)

- Version: **0.31.587**
- versionCode: **616** (`android/app/build.gradle`)
- Build date: 2026-12-21
- Branch: `release/0.31.587` (read-only snapshot, do not develop here)
- Tag: `v0.31.587`
- Source tree: 701 files. `SHA256SUMS` lists 699 of them and all 699 verify; the two it does not list are the two `SHA256SUMS` files themselves.
- Source archive (the zip this branch was unpacked from): sha256 `6dfa7bb1bcebc1b3aeafc3075a2fcb6fc1fce0dcff89f66769b6c8876cb75cda`, attached to the GitHub Release `v0.31.587`.
- APK: `OSACAD-0.31.587.apk`, sha256 `304c7fb8b661957c9a721bab10ddeea10e082921b4dd8d163d60b6d25ff17097`, attached to the same Release.
- `cad/cad.html` in this tree is byte-identical to `assets/cad.html` inside the APK (sha256 `ce731ae60f9d0eaa84a54a7ad1e8b2f9c5dce9c176d7e873aca1084406961fb1`).
- No keystore, password, key or token is stored in this repository. Release signing reads `BLDGEN_KS` and `BLDGEN_KS_PASS` from the build environment.
- `CHANGES.md` in the source tree stops at 0.31.267 - this file and the GitHub Release notes are the record for this version.

## What changed in 0.31.587

- Fixes the 0.31.586 save-gate fault that blocked saving any drawing made inside the app. The gate compared the field sets both ways, and the file read back carries a handle the in-memory entity never had, so an app-drawn line never matched itself and the save stopped with "missing 42, extra 42". The gate now compares only the fields the drawing itself carries and requires each one in the file: a field the reader adds is not a loss, a field the drawing had and the file does not is.
- Known at release, fixed in 0.31.588: a 2,739-entity villa still failed the gate with 928 missing / 928 extra, because the writer renumbers handles on every save.
