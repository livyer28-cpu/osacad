# PROJECT_MASTER — OSACAD

Android CAD application for a practising engineer (Arabic-first, RTL), built as a single-page web app packaged in an Android shell.

## Components
- `cad/index.src.html` — the whole app UI and logic (canvas editor, tools, dialogs, DXF import/export, plot pipeline glue, i18n). Largest file; the app's behaviour lives here.
- `cad/cadcore.js` — the geometry/document core: entities, DXF read/write (`loadDXF`, `toDXF`, `saveVerified`, `compareDocs`), and the PDF plot pipeline (`_plotPage`, `_pdfBuild`, `plotPDFSheets`, `sheetPlotDoc`).
- `cad/plangtext.js` — the plan-text language table (room names, table headers, title-block rows) with ar/en/fr; `check-text-literals.js` verifies every literal is in the table during the build.
- `app/engine.js` — the parametric building generator: `BLDGEN.generate()`, sheets, title block (`frame()`), tables, takeoff rules.
- `cad/build.sh` — inlines the sources into `cad/cad.html`, runs the test suites, runs the text-literal check.
- `android/` — the Android shell; `android/app/src/main/assets/cad.html` is the packaged page.
- `ship.sh`, `sign_release.sh` — build + sign + verify.

## Output paths that matter
- PDF plot: `plotPDFSheets(sheets, doc, {scale, mmPerUnit, paper, raster})` -> a real PDF; Arabic goes through PDFAR (Type0/Identity-H, shaped), Latin through Helvetica.
- DXF: `CAD.toDXF(doc)` / `saveVerified` with a canonical compare (`cdCanon`) so a re-save does not invent differences.

## Unit model
Drawings are metres; `$INSUNITS` 6 on export; takeoff reports metres (exterior wall 98.000 units = 98 m).
