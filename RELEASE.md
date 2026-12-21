# OSACAD release snapshot - 0.31.590 (versionCode 619)

- Version: **0.31.590**
- versionCode: **619** (`android/app/build.gradle`)
- Build date: 2026-12-21
- Branch: `release/0.31.590` (read-only snapshot, do not develop here)
- Tag: `v0.31.590`
- Source tree: 701 files. `SHA256SUMS` lists 699 of them and all 699 verify; the two it does not list are the two `SHA256SUMS` files themselves.
- Source archive (the zip this branch was unpacked from): sha256 `3a39560901175e0edb7942b0123bc1aa62208c2e52bd7f35bcfd92a6ce60801d`, attached to the GitHub Release `v0.31.590`.
- APK: `OSACAD-0.31.590.apk`, sha256 `9643491f304530924ee90ef59d9de4a1c5b34395e3b78bfd45f477d01e3f61df`, attached to the same Release.
- `cad/cad.html` in this tree is byte-identical to `assets/cad.html` inside the APK (sha256 `4112e6b410d2d5749df5a7ddcf23a261c25a81bd3c2fe84422c8e5714bc545cd`).
- No keystore, password, key or token is stored in this repository. Release signing reads `BLDGEN_KS` and `BLDGEN_KS_PASS` from the build environment.
- `CHANGES.md` in this tree now carries a dated entry for each version from 0.31.586 to 0.31.590, so the source changelog and these notes agree.

## What changed in 0.31.590

1. Field synonyms folded to one shape before the save comparison: `l`/`layer`, `p`/`x`/`y`, an all-zero bulge, the default extrusion and the handle now go through one function (`cdCanon`), and the comparison only sees that shape. Measured on a 2,739-entity villa: two save-and-reopen cycles, 2,739 in and 2,739 out, zero missing and zero extra (LINE 1,020, TEXT 1,379, PLINE 226, HATCH 96, CIRCLE 18).
2. TEXT carrying `x`/`y` instead of `p` used to throw and the file would not open; the point is now normalised to `p` on the way in and on the way out.
3. Unit conversion on open is never silent: a file declaring anything other than millimetres is converted and the opened line itself carries the note with the unit and the factor.
4. `$INSUNITS` on the import path: the declared unit is read from the header, converted, and set to 4, so import, save and share agree on millimetres.
5. Deferred and named as deferred: the stamp as a drawn entity on `S-STAMP`, net clear height, column protrusion as a warning, and blocker-versus-warning in the generator messages.
