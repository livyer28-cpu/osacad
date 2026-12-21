# Performance baseline — 0.31.246 (page md5 1231851c000ea79e4f866459bda649ea)

Measured in the app's own page in headless Chrome, 412×915, CPU throttled 6× to stand in for the phone, median of 3–5
runs, on a drawing of 6,944 entities (the size of the drawing on his phone):

| operation | before (0.31.246) |
| --- | --- |
| `hit()` one tap on an object | 8.0 ms |
| `CAD.qtyTable(doc,{unit:'m'})` full compute | 41.7 ms |
| `CAD.snapExt` one point | 4.8 ms |
| `draw()` full redraw | 28.9 ms |

Already improved before this baseline (see 0.31.237): a settings option tap 48.8 → 3.3 ms, the snap chip 22.8 → 5.5 ms.

What is still open, in order:
1. `qtyTable` computes over every entity on each open and on each unit change. A cache keyed on the drawing's version, the
   layer visibility, the unit and the title would remove the repeat cost; it must invalidate on any edit and on a layer
   being shown or hidden, because hidden layers are part of the result (marked *).
2. `hit()` scans every entity per tap. A uniform grid over entity bounding boxes, rebuilt when `doc._v` changes, narrows the
   candidates. It must fall back to a full scan for any entity whose bounding box cannot be computed, so a pick is never
   missed.
3. `draw()` is a full repaint per pan frame. The geometry layer can be cached to an offscreen canvas and blitted while only
   the view offset changes; a zoom or an edit invalidates it.

Method: `/tmp/pickm.js` (throwaway probe) — it builds the 6,944-entity drawing with `doc.add` directly (never `doc.line`,
whose undo snapshot makes the build O(n²) and hangs the probe).
