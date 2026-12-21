# Redraw cost on the big drawing — measured, then fixed (0.31.253)

Osama's report: «الخطوط والتطبيق مايترسمش كل مرة» — the drawing does not get redrawn every time (stutter / dropped
frames while panning, zooming and after a finger lift), not a request for a new feature.

## What was measured first

Method: the page that ships in the APK (`cad.html`), headless Chrome, 412×915 at device scale 2, CPU throttled 6×
(same method as `docs/perf-baseline-0.31.246.md`), one drawing of **6,944 entities** (3,000 LINE + 1,000 CIRCLE +
500 TEXT + 2,444 LINE), built in the page with `doc.add`.

Instrumentation: `draw()` wrapped to time each call, and `clearRect`, `drawImage`, `stroke`, `fill`, `fillText`,
`beginPath`, `getBoundingClientRect` wrapped to count and time each call. Script: `cad/probe_perf_phases.js`.

### Before (0.31.252 code)

| interaction | draw() calls | frame ms median | frame ms max | total ms | getBoundingClientRect |
|---|---|---|---|---|---|
| tap on empty area | 1 | 2.9 | 2.9 | 2.9 | 1 call / 1.2 ms |
| tap on an object | 1 | 4.0 | 4.0 | 4.0 | 1 / 0.9 ms |
| pan, 10 frames | 10 | 3.3 | 11.0 | 40.1 | 21 / **12.4 ms** |
| zoom, 3 frames | 3 | 3.7 | 7.4 | 14.2 | 3 / 8.1 ms |
| redraw, nothing changed | 1 | 8.4 | 8.4 | 8.4 | 1 / 6.2 ms |
| touch drag, 24 moves | 41 | 3.7 | 60.5 | 215.1 | 47 / **85.2 ms** |

Inside a drag frame: `getBoundingClientRect` **85.2 ms of 215 ms (40%)**, `drawImage` 8.9 ms, `clearRect` 5.2 ms,
`stroke` 2.7 ms. The box was read on every frame — once in `draw()`, once in `drawBaseScene()`, and `drawBaseScene()`
runs once per band, so a band frame read it twice. Each read forces a layout of the whole page.

### The fix

The canvas box only changes when the canvas changes size, so it is read once and cached (`cvRect()`), dropped by a
`ResizeObserver` on the canvas plus `resize` / `orientationchange` / `visualViewport` resize. `canvasStale()` still
reads the live box on purpose: its job is to notice a box that changed without an event. Five call sites moved from
`cv.getBoundingClientRect()` to `cvRect()`: the clear in `draw()`, the two in `drawBaseScene()`, and `drawLoupe()`.

Nothing else changed: no drawing code, no font, no geometry, no golden.

### After (0.31.253 code), same drawing, same method

| interaction | draw() calls | frame ms median | frame ms max | total ms | getBoundingClientRect |
|---|---|---|---|---|---|
| tap on empty area | 1 | 1.2 | 1.2 | 1.2 | 0 |
| tap on an object | 1 | 1.6 | 1.6 | 1.6 | 0 |
| pan, 10 frames | 10 | 2.0 | 10.0 | 27.1 | 1 / 0.0 ms |
| zoom, 3 frames | 3 | 2.6 | 6.6 | 10.5 | 0 |
| redraw, nothing changed | 1 | 4.7 | 4.7 | 4.7 | 0 |
| touch drag, 24 moves | 41 | 1.8 | 72.3 | 143.7 | 5 / 4.8 ms |

| | before | after | |
|---|---|---|---|
| drag frame, median | 3.7 ms | 1.8 ms | −51% |
| drag total, 24 moves | 215.1 ms | 143.7 ms | −33% |
| pan total, 10 frames | 40.1 ms | 27.1 ms | −32% |
| tap frame | 2.9 ms | 1.2 ms | −59% |
| getBoundingClientRect in a drag | 85.2 ms | 4.8 ms | −94% |

### Pixels

`cad/perf_pixels.js` builds one deterministic drawing and hashes the canvas after six draw paths (full redraw, same-view
blit, two band frames, a zoom step, a second full redraw). Hashes before and after the change are identical, and the two
full redraws hash the same as each other (the drawing code is deterministic):

```
full redraw (fit)    155010:6a99387446af208
same-view blit       155294:1bc0d2808ad945e4
pan band frame       156038:d74280a8df1bc47a
pan band frame 2     146474:328d6f6f482e910
zoom step            250562:9499c972f5a2c3b
full redraw again    155010:6a99387446af208
```

## Fonts and text measuring (the second reading)

No font is loaded and no text is measured per redraw: `measureText` count is **0** in every interaction above, and the
page has no `FontFace` / `document.fonts` call (`arfont.js` is the PDF font, not the canvas). The `measureText` calls in
the page belong to label and table layout and run when a sheet opens, not per frame.

## What is left

One frame in a 24-move drag is still a full redraw (`drawBaseScene()` with no clip), 72.3 ms at 6× throttle: the
deliberate fresh capture after a pan ends (`_sceneCache.force = true` on finger lift), which keeps the drawing sharp
after the shifted-bitmap blits. It was left alone: removing it would change how the drawing looks, and the rule is that
speed must not cost quality. If it turns out to be what he feels on the phone, the next step is to run that capture one
frame later instead of inside the finger-lift frame, not to drop it.

## His own drawing, not a synthetic one

`cad/probe_perf_real.js` reads a saved `.osacad` (a zip with `manifest.json` + `drawing.json`), hands `drawing.json` to
the page's own loader (`osaLoadState`), and measures the same interactions with the same instrumentation. Fixture used:
`Basement_-_Plumbing_Shopdrawing_-_كل_الشغل-1-4581b625.osacad` — **8,255 entities, 90 layers**. The fixture is written
to `/tmp` from that file and is not committed (it is his drawing).

Same method (headless Chrome 412×915 @2x, CPU 6×). Before = commit 21725d6, after = 0.31.253.

| interaction | before, total ms | after, total ms | before, median frame | after, median frame | getBoundingClientRect before | after |
|---|---|---|---|---|---|---|
| tap on empty area | 5.2 | 4.3 | 5.2 | 4.3 | 1 / 1.9 ms | 0 |
| pan, 10 frames | 138.0 | 134.1 | 13.9 | 11.7 | 30 / 13.8 ms | 0 |
| zoom, 3 frames | 8.0 | 3.9 | 2.6 | 0.8 | 3 / 4.6 ms | 0 |
| redraw, nothing changed | 2.1 | 1.9 | 2.1 | 1.9 | 1 / 0.0 ms | 0 |
| touch drag, 24 moves | 416.4 | 349.4 | 3.1 | 1.6 | 48 / 58.4 ms | 5 / 4.4 ms |
| pinch, 15 moves | 278.4 | 225.3 | 3.8 | 1.7 | 36 / 47.1 ms | 6 / 3.2 ms |

The rect cache still pays on his drawing (58.4 ms of a 416 ms drag, 47.1 ms of a 278 ms pinch), but his drawing shows a
bigger problem the synthetic one did not: **a two-finger pinch abandons the band path entirely — 28 draws, 28 full
redraws** (`branch: full:28`), each 178–215 ms at 6× throttle, because `sceneCanReuse()` refuses a scale change. Every
pinch frame re-renders all 8,255 entities and the bitmap cache is thrown away. That is the shape of «مايترسمش كل مرة»:
the picture is only re-rendered when a whole frame's work fits in the frame.

Also on his drawing: one frame in a 24-move drag is 281–301 ms — the deliberate fresh capture on finger lift.

Next step (not started, waiting for the parent): let the pinch keep the shifted/scaled bitmap and repaint only the bands,
then capture once when the fingers lift, the same trade the pan path already makes. Expected effect: pinch frames from
178–215 ms to the band cost. It changes nothing about the final picture because the capture at the end re-renders it at
full quality — but it has to be proved with canvas hashes before and after, and it must not drop the capture.

## 0.31.254 — the capture moves out of the finger-lift frame

The corrected finding (my first classifier was wrong and said a pinch was 28 full redraws; a band frame with zero
bands leaves the previous `drawStat` in place, so the probe read stale values). With the cache state logged per frame,
the truth on his drawing is: pan and pinch frames already take the band path (1.7–11.7 ms median), and the one
expensive frame is the fresh capture at the end of a gesture — 205–226 ms at 6× throttle, once per gesture.

What changed: on finger lift the page used to run the capture synchronously inside the release event
(`_sceneCache.force = true; draw()`), so the dropped frames landed exactly when the finger left the glass. Now it
schedules `captureSoon()` (one `requestAnimationFrame`, only when no pointer is down), and a new gesture cancels it and
lets the band path work again. The capture itself is untouched: same call, same quality, same final picture.

`cad/perf_gesture.js` — one drag and one pinch on his drawing, every frame recorded, then the canvas hashed once
everything has settled:

| | before (21725d6) | after (0.31.254) |
|---|---|---|
| drag: the frame the finger lifts | **226.2 ms** | **16.9 ms** |
| pinch: the frame the fingers lift | **205.1 ms** | **1.0 ms** |
| the capture itself, now its own frame | 118.7 ms | 114–121 ms |
| drag, 41 frames: median / max / total | 21.7 / 226.2 / 1159.6 ms | 19.9 / 215.0 / 1070.3 ms |
| pinch, 28 frames: median / max / total | 3.9 / 205.1 / 295.0 ms | 1.8 / 201.2 / 251.7 ms |
| canvas hash after the drag | `248206:1ab49fec7f55afe9` | same |
| canvas hash after the pinch | `275046:a07c081d391c98e` | same |
| canvas hash at a fixed view | `211894:7a855cfdd19965b0` | same |

The capture's own cost is unchanged, as intended — it is the same full redraw plus the copy into the cache canvas
(measured: 114–121 ms of the 201–215 ms capture frame is `drawImage` of the screen into the cache, the rest is the full
redraw it copies). Making that cheaper means making the full redraw cheaper, which is a different piece of work; it was
not attempted here because it cannot be done without either changing what is drawn or splitting the render across
frames, and splitting it would show the drawing sharpening in strips.
