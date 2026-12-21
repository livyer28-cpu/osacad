# TECHNICAL_MEMORY — findings, dead ends, constraints

## The plot cannot see a title-block row (21/12, measured)
- `sheetPlotDoc(doc, sh)` returns the sheet's own entities when `sh.e` exists; the plot's `FUR` collection reads layer `A-TITLE` from that.
- Measured with a probe (`/tmp/hisrun/atitle3.js`): the block's texts arrive with `rowKey`, `rowVal`, `rowW` all **undefined**, and 9 sheets' blocks share the same A-TITLE layer in the document. One frame edge cannot serve them all.
- Consequence: a row object must either (a) come from the sheet's own entity list untouched, or (b) travel through the DXF in XDATA — and `app/engine.js` has no XDATA support at all today.
- `furn.fx1` (frame right edge from the block's own lines) exists only in experiment copies, not in the tree.

## `window.LANG` is empty in the plot (21/12)
Reading `window.LANG` to decide RTL returns false — the app's `LANG` is not a window property. Decide RTL from the block's own text content instead.

## Run splitting
`segs()` splits a mixed string into Arabic and Latin runs; `txRow` places the Arabic at `xr - wA` and the Latin to its left. Placing each run independently is what split a row across the block on 21/12 — the row must be measured and clipped as one unit.

## What worked
- The Arabic font path (PDFAR, Type0/Identity-H) is sound: 0 "?" and 84 Arabic chars in `pdftotext` on the shipped build.
- `doc.line`/`doc.pline` accept exact world points via `typedPoint(x,y)` (`_exactW`), so a typed length is never shortened by a snap.
- `joyAngleMode()` already resolves the angle from typed -> stick -> crosshair; the panel's confirm path was correct all along.

## Traps
- `cad.html` is generated; editing it is lost at the next build.
- The regression runner takes an ABSOLUTE page path; a relative one silently loads `about:blank` and every check fails with "X is not defined".
- Arabic regex literals: `إنهاء` vs `أنهاء` — a hamza difference makes a test fail for the wrong reason.
- A synthetic `KeyboardEvent` is not evidence; use `Input.dispatchKeyEvent`.
- `elementFromPoint` can say `cv` while a real touch lands elsewhere; log the real target from a capture-phase listener.

## Arabic title block — the last measured attempt (21/12, BLOCKED)
Approach tried: the sheet owns the table; `blockRow(x, y, w, key, val, h)` writes the row's own frame line plus one TEXT per cell at real coordinates, with the key right-aligned to the row's right edge and widths from `PDFAR.enc(s).w * h` for Arabic (per-character metric for Latin).
Result on the page: rows no longer overlap, but the block came out unreadable (~3 mm tall) because the block's world extent grew from ~9 to ~13 units while the plot still fits the block to a fixed 190 mm (`sf = target / ((bx1 - bx0) * k)` in the `furn` builder). Any future attempt must fix that fit as well as the row layout.

## Paper Space phase 1 — compatibility and gap report (21/12, measured from the tree)
**What the DXF writer emits today** (`cad/cadcore.js`, the OBJECTS section):
- Root dictionary -> ACAD_LAYOUT dictionary -> two LAYOUT objects ("Model", "Layout1") and two PLOTSETTINGS objects.
- Both are fixed stubs: all plot values 0.0, flag 688, paper 9, margins 0.0, scale factors 1.0, `g(76, 0)` = zero viewports; the layout extents are the drawing's bounding box.
- No `VIEWPORT` entity is written anywhere (measured: zero `g(0,"VIEWPORT")` in the file).

**What the reader does today** (`loadDXF`):
- OBJECTS: `LAYOUT` and `PLOTSETTINGS` are in the `benign` list -> skipped silently, not kept, not flagged.
- ENTITIES: `VIEWPORT` is in the "kept verbatim but cannot be edited here" list -> pushed to `doc.raw`, counted in `doc.unsupported`, with a loss message.
- There is no paper/model split: every entity in ENTITIES becomes a model entity. Paper-space entities from another program land in the model drawing.

**What exists to build on (not to replace):**
- `openSheetView(i)` — frames the canvas on a generated sheet and shows a bar with "plot this sheet".
- `plotOneSheet(i)` — plots one sheet through `plotPDFSheets`.
- `sheetBox(sh)` — the sheet's box in model units.
- `sheetChrome(el, onClose)` — chrome for a sheet dialog.
- `dxfSaveSheet(nm, text, allowLoss, rep)` — the DXF save dialog.
- `drawPaper(g, s, a)` — draws a paper sheet in the app's own renderer with fixed coordinates (46/232/320/436); a visual, not a space.

**Gaps to close for a real paper space:**
1. A layout model (name, paper size A0-A4, orientation, margins, plot settings) that saves and reopens with the file.
2. A paper-space coordinate system and the three transforms (model -> paper -> screen) with viewports holding their own pan/zoom/scale.
3. Viewport entities: create, move, resize, scale, each referencing model entities (no copies).
4. Undo/redo over every layout operation.
5. Gesture routing: sheet gestures vs viewport gestures vs model gestures.
6. DXF: write LAYOUT + VIEWPORT with real values, or state the limitation plainly; read them back instead of discarding.
7. The plot path must consume the new transform (and that is what fixes the A3 title block size).
8. Language table entries for every new string in ar/en/fr.

## Layout test count (so an old figure is not read as a contradiction)
The layout suite's own count is the number `node cad/layout_test.js` prints (`LAYOUT_TESTS pass=N fail=M`). It grew from 11 to 12 when `viewport_fill` was added, and to 14 with the tab-strip tests. Any older note that says 11 is a snapshot of an earlier run, not a contradiction: the suite is the source of truth.

## The generated project holds FOURTEEN sheets, not nine — measured 21/12 14:47
`SHEETS.length = 14` on the default project (2739 entities). Entities whose anchor lies in each sheet's box:
0 EXCAVATION PLAN (extent only) 22 ents / 10 texts · 1 COLUMN GRID & FOUNDATION 234/74 · 2 FLOOR PLAN LEVEL 1 424/45 · 3 FLOOR PLAN LEVEL 2 407/48 · 4 SECTION A-A 58/13 · 5 SOUTH ELEVATION 44/8 · 6 SCHEDULES & QUANTITIES 283/207 · 7 DESIGN ACCEPTANCE MATRIX 160/128 · 8 FRAMING PLAN L1 115/73 · 9 FRAMING PLAN L2 115/73 · 10 COLUMN SCHEDULE 89/67 · 11 REBAR SCHEDULE & QUANTITIES 601/500 · 12 STRUCTURAL DESIGN BASIS 48/44 · 13 REVIEW CHECKLIST 105/75.
Sheet 0 really is empty by design ("extent only"): a box and ten texts. A viewport that targets it shows exactly the frame + three lines that the A3 render showed. Use sheet 2 (FLOOR PLAN LEVEL 1) for any render that must show a real plan. The earlier "nine sheets in one document" note was wrong; the nine came from a different count (plot pages at 1:100), not from SHEETS.
