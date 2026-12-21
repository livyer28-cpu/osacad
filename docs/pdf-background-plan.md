# PDF -> DXF: getting the freeze off the screen

State on 2026-12-16, measured on his own structural sheet
`R1029-08-KCD-DWG-ALL-STR-1202` (2.8 MB, one page, 35.6 MB of DXF text, 448,016 entities).

## What the stages cost today (all on the main thread)

| stage | ms |
|---|---|
| conversion, of which operator-list handoff | 3455 (1609) |
| conversion, of which DXF text handoff | (1666) |
| `CAD.loadDXF` parse of the result | 5273 |
| `openCommit` | 1316 |
| total, tap to drawing | 10043 |

Longest single frame gap on the main thread: 2300-3000 ms.

## What was proven

* Moving `loadDXF` into a worker built from the app's own core script removes the freeze: longest frame gap
  falls to **53 ms** and `pick` stays under **3 ms** while 35.6 MB parses. Prototype measured, then removed
  from the app because the result could not be loaded back (see below).
* The three Dukkan files cannot run as a *module* worker on `file://`: module workers are refused outright
  (a classic worker from the same blob answers fine), `importScripts` of a blob URL is refused inside a blob
  worker, and pdf.js uses `import.meta`, so it cannot be run as a classic script either. pdf.js therefore stays
  on the main thread, which is where the 1.6 s operator-list handoff comes from: even with pdf.js's own worker
  ported correctly, `getOperatorList` still costs 1.4 s for 708,606 operations.
* Fill paths are **not** the reason the drawing is big: disabling `fill`/`eoFill` changed 448,016 segments to
  448,064 and 36,441 KB to 36,445 KB. The sheet really carries that many stroke segments.

## The exact failure to fix next

The worker returned `{ok:1, doc}` and the main thread rebuilt it with `Object.assign(new CAD.Doc(), doc)`, but the
app's import path then ended with 0 entities in `doc` and no error in `window.onerror` or
`unhandledrejection`. Next steps, in order:

1. Wrap `openCommit` in try/catch and print the exception; check which field the app reads that the rebuilt
   document does not carry (`raw`, `undoS`, `_v`, `hn`, `nid`, `lvcol`).
2. If the shape is the problem, send the document back as JSON text and rebuild with
   `new CAD.Doc()` + the app's own restore path (`doc.restore`), which already knows the full shape.
3. Then wire: progress overlay with a real percentage, a cancel button that terminates the worker, and the
   drawing stays usable until the new one is ready.

The engine files themselves are already inside the page (`dk_pdfjs_src`, `dk_worker_src`, `dk_core_src`) and the
conversion is byte-identical to Dukkan's verified DXF (430 LINE, PAGE_1, 36,550 bytes).
