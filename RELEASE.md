# OSACAD release snapshot - 0.31.584 (versionCode 613)

- Version: **0.31.584**
- versionCode: **613** (`android/app/build.gradle`)
- Build date: 2026-12-21
- Branch: `release/0.31.584` (read-only snapshot, do not develop here)
- Tag: `v0.31.584`
- Source tree: 700 files (`cad/`, `android/`, `app/`, `docs/`, `tools/`, `ship.sh`, `sign_release.sh`, `CHANGES.md`, `README.md`). `SHA256SUMS` lists 698 of them and all 698 verify; the two it does not list are the two `SHA256SUMS` files themselves.
- Source archive (the zip this branch was unpacked from): sha256 `df2259d9cf3b69bca3150eac06d084d2f46296d70c5f958bbee84270b04ef1d2`, attached to the GitHub Release `v0.31.584`.
- APK: `OSACAD-0.31.584.apk`, sha256 `fe1729355c134673f43f0d3a55d9ec61f8284f2880eabe0ec2b464f80e572fcd`, attached to the same Release.
- `cad/cad.html` in this tree is byte-identical to `assets/cad.html` inside the APK (sha256 `25db327823020e2fb7a52cfaa7ab207461477c1fe596247ef1e4e5e113629b83`).
- No keystore, password, key or token is stored in this repository. Release signing reads `BLDGEN_KS` and `BLDGEN_KS_PASS` from the build environment.

## What changed in 0.31.584

- Fixed the false "unsaved changes" dot: a tab that was never edited no longer shows `*`.
- Tab names are unique now; a repeated file gets its own name instead of the same name twice.
- The drawing's notes and warnings are printed on the sheet (the plot notes), and the "more lines" count line is no longer drawn.
- The tool rail edit bar carries its name (most used) and a step-back button that walks the order back one move at a time.
- Plot output stays at 15 pages with the accepted margins and centring.
