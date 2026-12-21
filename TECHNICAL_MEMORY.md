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
