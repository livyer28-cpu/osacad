# The DWG engine: status

This file replaces the removal plan written on 2026-12-12. That plan described an app that no longer exists: it
listed `libosadwg.so` in the `full` and `fast` flavours and `assets/dwgwasm.js` in the shipped APK. Neither is in
the tree or in the package now.

- No edition of the packed APK carries a native library: `unzip -l` on the release APK lists 0 `.so` files, and
  the `jniLibs` directories are gone.
- `assets/dwgwasm.js` is gone too. Nothing loaded it once the DWG read path moved to acad-ts. The one test that
  needs the bundle copies it from `DWG_BUNDLE` at run time (`cad/browser_dimension_test.js`).
- DWG open goes through acad-ts (`OSAACADTS.read`) in every edition. DWG save went with the native writer; DXF
  save and every other export are unaffected.
- Lite never carried either component.

If the engine is ever brought back, write the plan again from the current tree: the old file's paths, sizes and
handles no longer describe this app.
