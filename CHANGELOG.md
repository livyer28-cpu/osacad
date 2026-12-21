# CHANGELOG

The full, build-by-build history lives in `CHANGES.md` (219 KB, every version since the first). This file is the index and the format; it does not duplicate that history.

Entry format: version / files touched / why / change / result (test or measurement).

## Unshipped (tree only, 21/12 14:02) — Paper Space phase 1
- `cad/index.src.html`: `window.Layouts` model (layouts with paper/orientation/margins, viewports referencing the model, model<->paper transforms, own undo/redo consulted by undoAction/redoAction).
- `cad/cadcore.js`: DXF writer emits a LAYOUT per layout and a VIEWPORT per viewport with real values; the reader keeps paper viewports (`doc.paperViewports`) instead of reporting them lost.
- `cad/layout_test.js`: 8 tests, 0/8 on the shipped page before the change, 8/8 after.

## Index
- **0.31.601** — `cad/index.src.html`: the stray «القيم الافتراضية» bar inside the drawing joystick panel removed (it swallowed canvas touches); the panel body is `pointer-events:none`, its controls `auto`; a fold control added. Result: a tap at (120,500) on 390x844 now places a point; the panel dropped 232x156 -> 232x80 px.
- **0.31.600** — `cad/index.src.html`: typed length/angle applies on Enter through the same resolver as the panel confirm; values refused by name; zero-length entities refused; the angle is a visible field; the shop link removed from the page-range dialog. Result: «5000@45» -> 5000.000 at 45.000°.
- **0.31.599** — `cad/index.src.html`: `.defbar` body no longer takes canvas touches.
- **0.31.598** — `cad/index.src.html`: the green button's label comes from the execute key («تنفيذ»).
- **0.31.597** — `cad/index.src.html`: the green button runs `enterAction` instead of `cancelToolAction`; the element count is always in the strip.
- **0.31.596** — `cad/index.src.html`: the notification area grows to `min(46vh,320px)` and scrolls.
- **0.31.595** — Arabic on the plot is real text through PDFAR; 26 sheet literals moved into `plangtext.js`; `check-text-literals.js` wired into the build.

Earlier entries: see `CHANGES.md`.
