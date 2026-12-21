# Changes

## 0.31.590 (versionCode 619) - 2026-12-21
- **One normalisation before the save comparison.** `l`/`layer`, `p`/`x`/`y`, an all-zero bulge, the default extrusion
  and a handle are folded to one shape in `cdCanon`, and the comparison only ever sees that shape. A synonym added later
  goes in one place instead of coming back as a false difference. Measured on the tester's 2,739-entity villa: save,
  open, save, open - 2,739 in and 2,739 out on both cycles, zero missing, zero extra, same type counts.
- **A TEXT carrying `x`/`y` instead of `p` used to throw** and the file would not open at all. The point is normalised to
  `p` on the way in (`add`) and again on the way out (`toDXF`), for a drawing that reached the document without passing
  through `add`. Measured: such a text opens, saves and comes back at the same point.
- **Unit conversion on open, never silent.** A file declaring anything other than millimetres is converted, and the
  opened line carries the note with the unit and the factor - not a separate message the next line would wipe. Measured
  on test-plan.dxf with its header changed to metres: 10.679748 -> 10679.748, `doc.insunits` 4, and the line reads
  «الملف معلن m — اتحول للملّيمتر (×1000)». `$INSUNITS` is 4 on the import path, the save path and the share path.
- Regression: 19 checks, all green on this page (save_cycles, gate_synonyms, text_xy, unit_convert are new).
- Deferred: the stamp as a drawn entity on S-STAMP with XDATA, net clear height R15, column protrusion as a warning,
  blocker-versus-warning in the generator messages, generator room areas by room type, a second DXF reader, structure
  checks (AC1015, file size, write to a temp file then rename).

## 0.31.589 (versionCode 618) - 2026-12-21
- Built and superseded before delivery: it carried the `x`/`y` text fix and was replaced by 0.31.590, which adds the
  field-synonym normalisation on top. Nothing was handed out from this version.

## 0.31.588 (versionCode 617) - 2026-12-21
- **The villa project could not be saved.** The comparison leaned on the handle, which the writer renumbers on every
  save (1000 in the drawing, 1157 in the file), so every handled entity counted as missing and extra at once - 928 and
  928. TEXT carries its point twice, as `p` and as `x`/`y`, and a polyline's all-zero bulge array and a circle's default
  extrusion are written as nothing because they are the defaults. Handles are ignored, `x`/`y` are dropped when `p` is
  there, and those two defaults are treated as absent. Measured: 1,879-entity villa, two cycles, zero missing, zero
  extra, max delta 0.000e+0.
- The share path now writes `$INSUNITS` 4 like the save path; it was writing 0 (unitless) for a drawing made in the app.
- Deferred: converting on read when an imported file declares another unit, and telling the user.

## 0.31.587 (versionCode 616) - 2026-12-21
- **0.31.586 blocked the save of every drawing made inside the app.** The gate compared the field sets both ways, and
  the read-back carries a handle the in-memory entity never had, so an app-drawn line never matched itself ("missing 42,
  extra 42"). The comparison now walks only the fields the drawing itself carries. The two real files never showed it
  because they come in from a DXF and already carry handles.
- Max delta is recorded with `toExponential` instead of three decimals: the real round-trip error on the two files is
  0.000e+0, and a synthetic file at 1e6 m with 13 decimals moves 4.657e-10 - exactly what `toFixed(9)` can introduce,
  which three decimals had hidden.
- The 2,032-entity file is measured outside the normal save path (write with `allowLoss`, read back, compare): 2,032 in,
  2,032 out, zero delta over 7,056 compared values. The loss guard still blocks its ordinary save over MTEXT kept
  verbatim, and that is stated in the build report rather than hidden.

## 0.31.586 (versionCode 615) - 2026-12-21
- **Recent row on the start screen** (his spec): each row carries a real picture of the drawing, when it was opened and
  how big the stored copy is. The picture is taken from the drawing's own ink box on the painted canvas and scaled to
  fill the card; it used to keep the phone screen's shape and came out as a 59-pixel column at 0.2% ink. Measured after
  the change: 5.6% on test-plan.dxf, 13.2% on the villa file.
- **Save verification gate**: the DXF is written, read back and compared with the drawing that produced it, and the save
  is refused when an element is missing, an element was added, or a number is non-finite.
- Regression: dxf_open_ink and save_gate added to the every-build set.
- `CHANGES.md` resumes here: it had been left at 0.31.267 (versionCode 328).

## 0.31.267 (versionCode 328) - not built yet
- **The parent's four decisions on the stick, all in** (2026-12-16): (1) it takes the finger only in a command that
  wants a point (`joyToolActive`, `JOY_DIST_TOOLS`), so one finger pans the drawing as always in every other command;
  two fingers keep zooming and panning everywhere. (2) The crosshair is drawn only while the finger is down, or while a
  point is waiting for the tick; it is gone when he is not touching, not faint. (3) The old green aim-angle HUD is not
  drawn while the stick is active, so the panel's angle is the only one on screen. (4) The stick is **on by default**
  (`bldgen_joy !== "0"`); the chip, the quick row and Settings still switch it off.
- **Signing key rotated** (the host side owns the private half): the embedded public key is now
  `2KjbfD1E3VRiq1KKwDa9K7sL0Ue6Lg1iLK5FzScchgs` in place of the retired `6-BGkh...oc`, and `docs/code-format.md` records
  the new key and that the old one is not accepted. No code was signed with the old key after the rotation notice.
- `docs/licence-revocation.md`: the app-side design only (optional check on a request the app already makes, never
  blocking, fail-open, verified list, creator codes only, applied between commands). Nothing built.

- **العصاية رجعت** (his request through the parent, 2026-12-16): the drawing stick that last shipped in 0.31.139. It was
  removed in 0.31.141 (`1e3d561`, the recovered tree) together with its four browser tests. The implementation was taken
  from `2f58b2e` (`0.31.139`) rather than rewritten: a finger touch anywhere on the drawing moves a crosshair by the
  finger's own delta from the first touch, the angle turns while he drags, a short touch still places the point under the
  finger, and the panel shows the direction, the length he types and the live angle with -1°/+1° and a confirm tick.
  Hooks back in: the snap-bar chip (13th), the quick-row entry, the confirm mode row in Settings, `sn_joy`/`joy` icons, the
  seven Arabic/English/French strings, `joyPend` reset in `setTool` and on the command box, `joyDown/joyMove/joyUp/joyEnd`
  in the four pointer handlers, and `drawJoy` wrapped after `draw`.
- **A real defect fixed on the way**: the panel said `5` and `32.9°` while the placed line came out `4.911` at `36.9°`,
  because the confirm went through `pick()` and object snap bent the point. `joyPolarW()` now builds base + L at the shown
  angle in drawing units and places it through `typedPoint()`, so snap cannot shorten or bend the number he typed.
  Measured after the fix: exactly `5.000` at `32.9°`, the same numbers the panel showed.
- The canvas no longer draws a second copy of the pending numbers and the tick on top of the real panel, and the dead
  `0 px/s` readout of the old base circle is gone.
- `browser_joy_test.js` is new (13 assertions, all green). `browser_direct_touch_test` asserted the stick was gone
  (`APP.ACT.joy` undefined, no `joyp`, no chip) and now asserts it is back, with the stick off so its plain-touch
  assertions stay about fingers; `browser_loupe_test` snap-bar count 12 -> 13.

## 0.31.252 (versionCode 313) - not built yet

- **About screen, Arabic:** the last line of the terms read «بتلغي الترخيص ووقف الاستخدام», which is not a sentence. It is
  «وبتوقف الاستخدام» now. `browser_about_test` was already corrected to expect the fixed wording in 0.31.196 and has been
  failing since, because the app text was never changed: the test found a real defect in the app, not a stale expectation.
  It is 9/0 now.
- **The licence call leaves the WebView** (the parent's decision, 2026-12-16). The two file-URL flags stay `false`:
  a `file://` page sends a null `Origin` and the licence hosts refuse a null origin in CORS, so opening them would have
  widened the WebView and still come back refused. `MainActivity.licenceFetch` now makes the request itself
  (`HttpURLConnection`, 9 s timeouts, only the two licence hosts, anything else answers status 0) and hands the answer to
  the page through `window.__licNative`; the page uses that whenever the bridge exists and keeps the plain `fetch` for a
  browser. No key is involved: both `/health` endpoints answered 200 with no credentials.
  `test_rc67_security_static.js` now holds both halves (no file-URL access, a native licence path), and
  `browser_lic_native_test.js` proves the seam with a stubbed bridge (4/0: a good answer, a 401, and a transport failure).
  **Not proved yet: the real call from the app on a device.** That is the next thing to check, and it is not claimed.
- **DIMALL, two wrong numbers and a lost option.** (1) `*DEDUPE*` shipped as ON, so a side drawn twice was dimensioned
  once - a takeoff that is short by one side. It is OFF now, which is what the option was written to be, and the summary
  line says how many duplicates were skipped only when it is on. (2) `*DIMOVL*` could never move the second text: the
  text box was worked out inside the "there are texts" branch, so the first dimension of a run had no box and never
  entered the grid, and the second one landed on top of it. The box is worked out for every candidate now, and this run's
  own texts go into the grid only when `*DIMOVL*` is on - which keeps the default exactly as it was.
  `test_rc72c_dimall_opts.js` 6/6, including the 3300-segment run (300 reversed duplicates, both options, 4.5 s).
- **The licence screen says whether the server answered.** Under the state line it now shows «الخادم: متصل، إصدار 3
  (netlify)» in green, or «الخادم: غير متصل» in amber, and it re-checks when the screen opens and after a verify. It is a
  plain `GET /health` through the same transport the licence uses (native on the phone, `fetch` in a browser), so what he
  sees on his phone is the answer to the real call and he does not have to ask anyone. `browser_lic_srv_test.js` 3/3:
  connected with the version, not connected, and a bridge that throws (still "not connected", never a broken screen).
- **The licence screen's buttons were the browser's own white.** RC179b gave the dialogs the app's look but its selector
  list did not include `#licp`, so «تحقق», «اطلب تجربة شهر», «اشتر كود», «افتح بوت التراخيص» and «إغلاق» were drawn with
  ButtonFace and an outset border - the same defect the notes textarea had. `#licp` (and `#pnv`, the note viewer) are in
  that list now, the verify button carries `.pri` and is mint like the app's other primary buttons, and the screen reads
  as title / labelled state / server line. A sweep (`browser_btn_sweep.js`) walks 33 screens and reports any button still
  drawn with the browser default: 1 screen had it before (the licence screen, 5 buttons), 0 after. Five openers need an
  entity and could not be walked (DWG open, import details, the note viewer, OSA, commit): none of them builds a button
  except the note viewer, whose `#pnv` is covered by the same rule.

## 0.31.250 (versionCode 311)

TRIM works on a polyline itself. Until now the engine refused the target («قص البولي لاين غير مدعوم»); it now cuts it.

- The piece under the pick point is removed and the rest is kept as at most two polylines. The cutting edge can be a LINE,
  an ARC, a CIRCLE or another polyline, straight or bulged - the same kinds a line target accepts.
- **Nothing is re-shaped.** Untouched sides keep their own points and their own bulge numbers. A cut that falls inside a
  bulged side splits that arc in proportion (same centre, same radius, a shorter sweep), and a cut end never gains a bulge.
  A closed polyline cut twice becomes one open piece that runs past the start vertex.
- **One undo** puts the polyline back with the same points and the same bulges: the whole trim is one snapshot.
- **It refuses instead of guessing**, in Arabic, and leaves the drawing untouched when it does: a pick sitting on the cut
  boundary, a cutter that does not cross the polyline, and a closed polyline cut only once (that would delete the outline).
- A polyline that an associative dimension is anchored to is refused as well: the trim renumbers the vertices, so the
  dimension would go on measuring a different point without saying so. The sentence tells him to detach or delete the
  dimension first (Arabic, English and French), and `test_trim.js` holds both halves of that.
- The user-facing refusal «قص البولي لاين غير مدعوم» is gone from the engine, from the wording table and from the English
  and French map. Two stale hint lines said trim and extend work on lines only; they now name the arcs and polylines they
  have supported for a long time.

`browser_pline_trim_test` (was the red spec `browser_pline_trim_spec`) runs 10/0 in Chrome: a line cutter, an arc cutter,
two cutters at once, a bulged side that keeps its bulge, one undo, a closed outline opened, a cut that is not a round
fraction of a side landing on the exact intersection point, and the three refusal cases. Three of its cases were
rewritten before the patch because as first drafted they could not pass for a geometric reason - an arc that never reached
the polyline, a cutter that never reached a side at y=10, and a check that only asked whether a field existed. The reason is
written at the top of the file. `test_geomod_merge.js` proved the old refusal; it now proves the cut and one undo, and keeps
a refusal check. `test_geomsg.js` required English and French wording for the four new sentences.

## 0.31.249 (versionCode 310)

Performance, part two, in one build: picking, redrawing, and the quantity table's own cost.

| operation | before | after |
| --- | --- | --- |
| one tap on an object (`hit`) | 8.0–9.6 ms | 1.0–2.6 ms |
| redrawing a screen that did not change | 32 ms | 8.4–11.7 ms |
| the quantity table after an edit | 29.5–41.7 ms | 3.3 ms |
| the quantity table when nothing changed (0.31.247) | 41.7 ms | 0 ms |

- **Picking** uses a uniform grid over each entity's bounding box. Anything whose box cannot be computed, or would cover more
  than 2,048 cells, is always scanned, so a pick cannot be missed because of the index.
- **Redrawing**: with the view and the drawing both unchanged the cached bitmap is blitted instead of re-rendering and
  re-capturing the whole scene.
- **The quantity table**: `doc.boq()` no longer builds a one-element array per entity, and the CSV and the PDF — the expensive
  part, about 28 of the 33 ms — are built when they are read rather than on every compute.

**The numbers are identical, and that is checked, not claimed**: `browser_boq_equiv_test` builds a drawing with every entity
type the table counts (lines, closed and open polylines, a bulged polyline, circle, arc, text, ellipse, hatch, a block insert,
a hidden layer), then compares every row, quantity, total, note, the whole CSV and a checksum of the PDF against
`docs/boq-golden.json` captured from the build *before* this change. It passes exactly.

Four selection suites were corrected to the current entry point (they still called `toggleBox` / `__boxArmedState` from the
«تحديد» mode removed in 0.31.211): boxselect 6/0, selectmode 10/0, dimtouch 7/0, doubletap 8/0.


## 0.31.248 (versionCode 309)

Performance, part two, second piece: a tap no longer walks the whole drawing.

- Picking scanned every entity to find what the finger touched. A uniform grid over each entity's own bounding box now limits
  the candidates to the cells the finger's tolerance touches. Measured on his kind of drawing (6,944 entities, CPU throttled
  6×): 8.0–9.6 ms per tap → 2.0 ms.
- Nothing can be missed because of the index: an entity whose bounding box cannot be computed, or whose box would cover more
  than 2,048 cells, goes in a list that is always scanned. The grid is rebuilt when the drawing's version, its entity count or
  its entity array changes.
- Checked: browser_cad_test 66 pass, browser_rc64_test 16 pass. browser_boxselect_test, browser_doubletap_test,
  browser_selectmode_test and browser_dimtouch_test fail exactly as they did before this change — verified by stashing it and
  running them on the previous build — so those failures are older than this work and stay on the list.


## 0.31.247 (versionCode 308)

Performance, part two, first piece: the quantity table no longer recomputes when nothing changed.

- The table is computed over every entity, so reopening the screen or going back to a unit you already looked at paid the whole
  cost again. Measured on his kind of drawing (6,944 entities, CPU throttled 6×): 41.7 ms per compute → 0 ms when the result
  is still valid, 28.3 ms when the drawing changed and it must recompute.
- The cache is keyed on the drawing's version, its entity count, which layers are visible (hidden layers are part of the
  result, marked *), the unit and the title — so any edit, any layer shown or hidden, or any unit change recomputes it.
  Verified: hiding the WALL layer turns its row into «WALL*» instead of serving the old result.
- The compute itself is unchanged; making the per-entity pass cheaper is the next piece, with the spatial index for picking.


## 0.31.246 (versionCode 307) — the complete build, with the test suite corrected

The app is the same as 0.31.244/0.31.245. This build carries the corrected tests in its source.

- `browser_lispvis_test`: the menu button opens the approved sections sheet since 0.31.230, and the More sheet has its own
  entry. The test now checks the sections sheet from the menu button and the More sheet from its entry. 20 pass, 0 fail.
- `browser_about_test`: the About button is reached through the More sheet's all-tools row now. That part passes. Its
  Arabic text check still fails and the About text was not touched tonight — recorded here rather than hidden.
- `browser_areapts_test` and `browser_qtyunit_test`: the two stale expectations are fixed. 0 fail.


## 0.31.245 (versionCode 306) — the complete build, with the test suite corrected

The app is the same as 0.31.244. This build carries the corrected tests in its source, so the delivered tree and its suites
agree:

- `browser_lispvis_test`: since 0.31.230 the menu button opens the approved sections sheet and the More sheet has its own
  entry. The test now checks the sections sheet from the menu button (six sections, «المزيد», the tool buttons) and then the
  More sheet by its own entry. 20 pass, 0 fail.
- `browser_areapts_test` and `browser_qtyunit_test`: the two stale expectations from 0.31.244 are fixed in the tree. 0 fail.


## 0.31.244 (versionCode 305) — the complete build

Everything from priority 4 is in this build: items 42, 43, 45, 46, 47, 48, 49, 50, 51 and 52, plus the work he asked for
after them: the More sheet rebuilt as a real screen, the launch intro, the option cards, the measurement picture caption,
the dark textarea, and the option taps that repaint only what changed (measured: a settings tap 48.8 ms → 3.3 ms, the snap
chip 22.8 ms → 5.5 ms at 6× CPU throttle on a 6,944-entity drawing).

Two test expectations were corrected here, with the reason written in the test files:

- `browser_areapts_test`: the tool is called «مساحة بنقاط» since the Arabic naming pass, not «مساحة».
- `browser_qtyunit_test`: the unit field is the shared three-button control since 0.31.215, so the checks read the three unit
  cards instead of a placeholder and a select.


## 0.31.243 (versionCode 304)

Priority 4 item 51: a dialog's explanation never sits between the action and its result.

- Every sheet now shows the first line of its note and puts the rest behind «التفاصيل» / «إخفاء التفاصيل», so the long
  paragraph that used to run between the form and the buttons is two lines at most.
- It is done once, centrally, for every sheet: the note block is collapsed as the sheet is put on the page, so a dialog added
  later inherits the behaviour without repeating the code. Notes shorter than 140 characters are left exactly as they are.
- An Arabic note often has no sentence break, so the first line ends on a word boundary with an ellipsis instead of showing
  the whole paragraph.


## 0.31.242 (versionCode 303)

His report on the receipt: «خانتين … طالعين أبيض سادة على الوضع الغامق».

- A `textarea` kept the browser's own white background, so the two long fields in the receipt broke the dark screen and the
  text written in them would have been unreadable. One rule now covers every textarea in the app — the same dark surface,
  the same grey border and radius as the other fields, the mint border on focus, and a readable placeholder — because it is
  the same component wherever it appears, not only in the receipt.


## 0.31.241 (versionCode 302)

Priority 4 item 48, the work-receipt form, and the mint on the chosen option everywhere.

- **Item 48**: the form was one long column where the result sat in the middle and the signatures at the far end, and «حفظ
  المحضر» was only reachable after scrolling past everything. It is three sections now — بيانات العمل · النتيجة · التواقيع —
  with visible headers, and «حفظ المحضر» and «إغلاق» sit in a bar fixed to the bottom of the screen, on screen without
  scrolling (measured: bar top 769 px of an 844 px screen).
- The chosen option's mint is now applied by an explicit rule for every sheet that hosts it (`#hop`, `#qtp`, `#wqp`,
  `#structp`, `#setp`, `#wiz`), so a host's own button rule cannot darken it.


## 0.31.240 (versionCode 301)

Three things: priority 4 item 49, the option cards made real, and the shared measurement picture.

- **Item 49, structural inputs**: the 30 fields were one wall with «رجّع الافتراضي» squeezed between «حفظ» and the cancel in
  the bottom bar. They are five groups now — المواد · معاملات الأمان · الأحمال · التربة والأساسات · المقاسات والأغلفة — each
  folding away and remembering whether it was open, the reset is a small link under the note, and the bottom bar carries
  «حفظ» and «إغلاق».
- **The option controls** (his «اديهم شكل ايقونات كذا واللون»): 54 px cards with the icon-card border and radius, a glyph
  where one means something (theme colour swatch, contrast sun, loupe target, the real snap glyphs), the chosen one mint
  with a dark tick, and the unit control (م · سم · مم) as a 60 px text card with the unit at 22 px bold.
- **The measurement picture** (his «بيانات المساحة مش بتكون في المشاركة ليه»): the caption was one line pinned to the bottom
  edge, cut by the phone's navigation bar. It has its own band now — a hairline joining it to the drawing, a real side
  margin, wrapped over as many lines as it needs, and a bottom safe area — so it stays whole at 390 px and on a tall screen.


## 0.31.239 (versionCode 300)

His clarification: «اديهم شكل ايقونات كذا واللون» — «الخيارات», the option controls.

- One card family for every option control, the same one the icon cards use: the same border, radius, height (48 px) and
  grey, with the mint accent on the chosen one. Applied to the unit buttons (م · سم · مم), the settings rows (theme,
  contrast, menu direction, language, snap on/off, angle, snap types, loupe, box mode) and every other segmented choice
  that shares those rows.
- Text stays text. No icon was added where it would only be decoration; the ✓ on the chosen option stays, and it turns dark
  on the mint so it still reads.
- The unit picker now carries its selected state as a class instead of two inline colours, so the card look and the state
  cannot drift apart.


## 0.31.238 (versionCode 299)

The animated intro he asked for: «المقدمة أول ما أفتح التطبيق خلي شوية حركات» and «مبهرة تكون».

- One beat, about 1.3 s: the logo lands with a soft mint ring, the name OSACAD assembles letter by letter out of the dark,
  a light band crosses the screen, the word settles on an accent underline with the tagline «رسم هندسي في جيبك».
- It never stands between him and the drawing. The app loads behind it, the overlay does not take the tap, and the first
  tap anywhere ends it at once — that same tap still reaches the app underneath, so nothing he did is swallowed.
- It ends by itself after 1.3 s whatever happens, and a reduced-motion setting cuts it to 0.3 s.
- The grey palette and the app's own type are used; nothing new was added to the drawing screen.
- Automated browser runs skip it (and `#nointro` / `data-nointro` skip it by hand), so no test or screenshot waits for it.


## 0.31.237 (versionCode 298)

His words: «السلاسة وبطء الخيارات عشان بيترسمو كل اختيار صح» — and his own fix: «في حل إنهم يبقوا موجودين على طول مش لازم
يترسمو ويحملو على المعالج». Measured on his kind of drawing (6,944 entities), CPU throttled 6× to stand in for the phone,
median of three runs:

| action | before | after |
| --- | --- | --- |
| tap the snap chip in the status bar | 22.8 ms | 5.5 ms |
| tap an option in the settings screen | 48.8 ms | 3.3 ms |
| open the More sheet again | 18.4 ms | 9.7 ms (first build 15.5 ms) |
| reopen the settings screen | 4.6 ms | 2.8 ms |
| pan frame (full redraw of 6,944 entities) | 8.1 ms | 7.6 ms (unchanged) |
| tap a unit in the quantity sheet | 58.7 ms | 52.8 ms (engine compute, unchanged) |

- **Settings**: every option button called `openSettings()` again, so each tap tore the whole screen down and rebuilt about
  sixty buttons. A row now carries a factory and a tap repaints only that row.
- **The snap chip**: it rebuilt the entire top bar on every tap. It repaints itself now, and so does the snap-type row that
  calls it.
- **The More sheet** is built once and kept; opening it again is a show, closing it is a hide.
- What did not change: the drawing itself still redraws whole on a pan (8 ms here, and the command-level spatial index is
  the back half of this workstream), and the quantity table is still computed over every entity when the unit changes.


## 0.31.236 (versionCode 297)

The More sheet (About / help) is a real screen now, at his request: «خلى شكلها محترم كدا واديها روح من التطبيق».

- **Its own header**: the app logo, the name and the version, instead of starting mid-list. On the phone the version comes
  from the app itself; outside the app the page carries its own copy.
- **One row, one card**: every row is a single card with the tool's own icon from the app's icon set, the name, and the one
  line under it inside the same card. Before, the name was a card and the line floated under it, which read as a list of
  headings and stray text.
- **Four rows had no glyph**: the error log, an idea, SCAF and the full tool list got theirs drawn in the same set, so no row
  is left with a circle.
- **Row height** is 56 px and up (65 with a two-line note), and the whole card is the tap target.
- The three section headers, the card style, the spacing scale and the grey palette are unchanged.


## 0.31.235 (versionCode 296)

Priority 4: item 45 corrected as you asked, and item 52.

- **Item 45, empty drawing**: the screen showed a heading and nothing under it. It now says
  «لا توجد عناصر في الرسم — ارسم أو افتح ملفًا أولًا.» as soon as it opens.
- **Item 45, the unit line**: it read «وحدة الرسم (م، سم، مم) - لازم تكتبها» over a three-button unit. It says «وحدة الرسم» now.
- **Item 45, a real bug found while testing**: the unit buttons wrote the value but the table only rebuilt on typing, so
  picking «م» left the table empty until you touched the title. The unit picker now tells every screen that listens on input.
  This fixes the wall quantity panel too.
- **Item 45, the note under the table**: the engine's English note («Lengths in m, areas in m2…») was printed under an Arabic
  table. It stays in the CSV and the PDF; the screen already says the same in Arabic above.
- **Item 52**: the message card, the floating button and the status toggle are hidden while a dialog is open, so they no
  longer sit on top of the dialog's buttons.

## 0.31.234 (versionCode 295)

Priority 4, item 45: the quantity screen keeps the action next to its result.

- The long explanation sat between the table and the save buttons, so the buttons were pushed away from the numbers they
  save. It now sits under the title as two lines, with the rest behind «التفاصيل» / «إخفاء التفاصيل».
- Order on the screen: title, the short note and its details button, the unit, the table title, the table, then
  «حفظ CSV», «حفظ PDF» and «إغلاق» together at the end.

## 0.31.233 (versionCode 294)

Priority 4 item 50, and a correction on priority 1 item 9.

- **Item 50, the project wizard**: three buttons (the design options, an empty project, the structural inputs) sat above the
  form, before the first field, and read as steps of the wizard. They are other paths, so they now sit under the form as
  small links, and the fields come first. The main «رسم المشروع» and «إلغاء» stay at the bottom.
- **Correction on item 9 (room names)**: I reported this one as "already present, nothing to fix". That was wrong. The
  dictionary does hold the Arabic names, but the wizard showed the generator's English default in the empty room boxes -
  the screenshot of the wizard proves it. The boxes now show «المعيشة، المطبخ، السفرة، غرفة ضيوف، الحمام، المكتب» as their
  placeholder, taken from the same dictionary the rest of the app uses.

## 0.31.232 (versionCode 293)

One word for closing a dialog, everywhere.

- The standing decision is that a dialog closes with «إغلاق» and «رجوع» is only a step backwards inside a flow. Nineteen
  dialogs still said «رجوع» on their close button (line diff, dimension style, select layer, edit dimension text, settings,
  quantity table, wall quantities, stakeout, explain, handover, report, takeoff, materials, zones, photos, photo notes,
  volumes, edition, and the new text editor), and the side menu said it too. They all say «إغلاق» now.
- The four tests that clicked that button by its old word now accept the close word in any language
  (`^(Back|Close|رجوع|إغلاق|Retour|Fermer)$`), with the reason written where the pattern is.

## 0.31.231 (versionCode 292)

Text on the drawing can be edited: size, angle, position and wording.

- His words: «النص بعد الكتابة ويبقا على الرسم لازم أتحكم في حجمه ومكانه». What was there: the properties panel carried only
  layer, colour, linetype and lineweight, and `dimtext` edits dimension text only - a plain TEXT could not be resized,
  turned, moved or reworded after it was placed.
- A text selection now shows «تعديل النص (الحجم والمكان)» in the properties panel, opening a sheet with: the wording, the
  size, the angle, X and Y, and «إغلاق».
- Each change is one undo step (`doc.push()` inside `act()`), so undo takes back one edit, not the whole text.
- Values apply when a field is left, so a half-typed number never lands on the drawing; a bad number says so and changes
  nothing.
- Moving with a finger is the selection grab that already exists - select the text, tap it again, drag - and the sheet says
  so in one line.
- `browser_textedit_test.js` (8 checks): the door appears for a text and not for a line, all four fields land on the entity,
  undo steps back one change.

## 0.31.230 (versionCode 291)

Priority 4, item 42: the menu is the approved sections, six at a time.

- The ☰ menu opened a flat «المزيد» sheet. It now opens the icon-sheet sections in their approved order: رسم، تعديل،
  قياس وأبعاد، التقاط، مشروع، كميات وحصر, with «المزيد» opening the rest (ملفات ومشاركة، شاشات وأدوات، أخرى) unchanged and
  in the same order. «المزيد» is a page break, not a regrouping; the membership is the list in `cad/icon-sections.json`.
- Every entry runs through `dockRun`, so a tool or a screen behaves exactly as it does from the dock: the menu is a second
  door to the same rooms.
- «أخرى» collects whatever icon is not named in a section, so a new tool can never be appended to a section it does not
  belong to.
- The group popover (draw/modify/annotate/select) is unchanged and still opens from the dock chip; the coach that watches
  for the menu now recognises the sections sheet.
- `browser_ui_test` follows the new path and also checks the popover still lists the draw tools (39 assertions).

## 0.31.229 (versionCode 290)

Priority 4, item 43: the measure tray is grouped.

- The measure tray held sixteen tools from three different jobs in one run. It now shows them in three named runs -
  «أبعاد» (بُعد حر، قياس الكل، شكل الأبعاد), «قياس» (مسافة، قياس نصف القطر، قياس القطر، مساحة بنقاط، قياس عنصر، فرق
  المناسيب، مساح) and «كميات» (حساب الحجوم، كميات الحوائط، حصر كميات، جدول الكميات، حصر كميات بالصورة، تصدير نقاط) - with a
  vertical label before each run.
- The tool buttons, their ids and their actions are untouched: only a label element is inserted between the runs, so every
  existing test and every saved tool order still reads the same ids in the same places.
- Tools added to the measure category later fall after the three runs instead of being pushed into one of them.

## 0.31.228 (versionCode 289)

Priority 5, items 53 and 54.

- **Item 53, an empty stakeout export**: with no polyline vertices or block insertion points the screen said «0 نقطة» and the
  «احفظ / شارك CSV» button was still live, so a tap wrote an empty file without saying anything. The button is disabled now
  and the screen says «لا توجد رؤوس بولي لاين ولا نقاط إدراج بلوكات في الرسم، فلا يوجد ما يُصدَّر.». It comes back to life as
  soon as the drawing has points. `browser_stake_empty_test.js` covers both states.
- **Item 54, the saved-files notice**: «القايمة دي بتشتغل جوه تطبيق الموبايل بس» became «هذه القائمة تعمل داخل تطبيق
  الموبايل فقط.» (simplified MSA, as the wording decision asks).

## 0.31.227 (versionCode 288)

Priority 4, item 46: the settings screen is grouped.

- The list was one long run of rows. It is now five groups with their own headers: «المظهر» (theme, contrast, menu
  direction, loupe), «اللغة», «الاستخدام» (object snap, angle lock, dimension style, snap types, box mode, coach), «النسخة»
  and «عن التطبيق» (the guide and the licence line).
- Nothing about a row changed: the same rows, the same ids, the same order inside a group. The rows are created as before
  and laid out in groups afterwards, so no behaviour moved with the layout.
- The language row now reads «لغة الواجهة», because its group header already says «اللغة».

## 0.31.226 (versionCode 287)

The icon pass (Fakhri's notes on the sheet) and the label consistency that came with it.

- **Confusable icons separated**: the measure commands carry a small ruler corner so they no longer read as their dimension
  twins (MEASDIA/MEASRAD vs DIMDIA/DIMRAD); sign is a signature stroke (it had no glyph at all and drew a circle); trades is
  a hard hat and trade a wrench (both were the pencil); MATCHPROP is a brush; defproj is a house with a flag; eng is a gear
  (three houses became one house, one flagged house and a gear); report is a page with bars, qtytable a table with a sum,
  sheets stacked sheets, explain a page with «؟», handover a page with a tick (five identical pages); ortho keeps the right
  angle with an arc while sn_ortho marks it with a snap square; snap is a target while sn_snap is a marker; tasks is a
  checklist instead of a location pin; savedwg is a floppy with a sheet inside instead of a copy of save.
- **No icon and no name is shared**: a check now reports zero icons with the same glyph and zero with the same Arabic label.
- **Labels shortened, never cut**: dock and tray labels may take two lines at a smaller size instead of ending in «…».
- **Labels match the screens they open**: profile is «بياناتي» (it said «من عمل الآن»), trades «أدوات المهنة», trade «أداة
  المهنة», sign «توقيع الرسم», guide «دليل الاستخدام». The tools module (trades_ui.js) was overwriting profile and trade
  with its own names after the page loaded - fixed at the source.
- **The message card no longer eats taps**: it sits over the drawing, so a visible message swallowed a tap aimed at the
  canvas underneath. That was the intermittent COPY failure in the CAD test; it is pointer-events:none now.
- **A typed command keeps its arguments**: emptying the command bar on a tool change was deleting the numbers in «L 0,0 10,0»
  before the command could read them.
- **browser_ui_test starts from an empty document**: on a fresh profile the app opens with its 124-entity sample, and those
  assertions count entities; the test now empties the document first and says why.

## 0.31.225 (versionCode 286)

Direct distance entry with a live angle, and an Arabic name for every icon.

- **Direct distance entry** (his request: «اقدر احدد المسافة مش اعرفها لو كاتب في شريط الاوامر»): the number typed in the
  command bar is the LENGTH of the element being drawn. Tap the base point, aim with the finger, tap again: the element is
  created at exactly that length. An empty box draws to the finger, as before. Applies to LINE, PLINE, RECTANG, WALL,
  CIRCLE, ARC, ELLIPSE, HATCH, MOVE, COPY, DIST, AREAPTS, DIM, DIMLIN, DIMFREE.
- **Live angle** (his request: «تظهر الزاوية عشان اعرف انا على الزاوية الصح»): the preview now shows an arc from the base
  point and the angle in degrees next to the finger, and the direction snaps to 15° steps when the finger is within 3° of
  one, so 45 and 90 are easy to land on. The element is drawn at the angle the badge showed.
- **The prompt**: a length tool says «اكتب الطول في شريط الأوامر» when it starts, and the box itself says
  «اتركه فارغًا للرسم الحر». The message stays one line: a two-line card covered the point he was aiming at.
- **The command bar empties on every change of tool** (his words: «ودايما شريط الاوامر بحذف الى فيه مع تغيير الامر»), so a
  stale «100» never carries into the next command.
- **Arabic names**: 19 icons and tools had no Arabic name and showed only their Latin key (about, cAnn, cDraw, cMod, cView,
  chev, eng, guide, more, proj, sign, trades and the sn_* snap family). Each has one now, in the words the app already
  uses. «تعديل نص البُعد» was showing a French subtitle because a late patch took the label from the French table; fixed.
- **A guard against it coming back**: `test_ar_latin.js` now fails the build when an icon's Arabic name is missing, empty,
  equal to its key, or has no Arabic letters (LISP stays Latin: it is a command name).

## 0.31.224 (versionCode 285)

Icons: the wall tool no longer shows a circle (his words: «والحيطة على رمزها حائط مش دايرة»).

- Every tool icon comes from one table, and a tool missing from it was drawn as a plain circle. Two tools were missing:
  `WALL` and `pdfimport`. The wall now has a brick wall glyph, PDF import a page with an arrow coming in, both in the
  same stroke style as the rest (1.8 px, 24 px box, no fill).
- Scanned all 87 tool ids used by the dock and the groups: those two were the only ones falling back to a circle.

## 0.31.223 (versionCode 284)

Double tap, slower (his words: «اللمستين خليهم ابطئ شوية»).

- The gap between the two taps went 350 -> 500 ms, each tap may now last up to 400 ms (was 300), and the two taps may be
  up to 50 px apart (was 40).
- A drag still fails the tap-length test, and two deliberate taps more than 500 ms apart still pan the drawing.
- `browser_doubletap_test.js` now tests the new boundaries (600 ms apart, 70 px apart) instead of the old ones, with the
  reason for the change written in the test file.

## 0.31.222 (versionCode 283)

The wording fix that makes the earlier wording fixes real, plus priority 4 item 47.

- **The dictionary rebuild no longer throws corrections away.** The late block that rebuilds I18N from the AR/EN/FR
  literals used to overwrite every `Object.assign(I18N.xx, …)` correction made earlier in the page, so wording shipped
  in 0.31.214-0.31.220 never appeared on the phone. Measured on the 0.31.219 build: `t('tbl_fit')` was «ملء»,
  `t('licStateFree')` «مش مفعّلة (نسخة مجانية)», `t('dimstyle')` «شكل القياس», `t('fw_unit')` «وحدة الرسم (إجباري قبل
  السحب)». The dictionary built so far is now merged last, so a correction beats the older literal. Verified in all
  three languages after the fix.
- **A removed line leaves no empty key**: the developer line in «عن التطبيق» (removed by decision) no longer leaves an
  empty `aboutDev` entry behind; the About body skips it.
- **The toolbar keeps the short word**: the bar button says «المحفوظة» / "Saved" / "Fichiers", the menu and the screen
  keep «الملفات المحفوظة».
- **(priority 4, item 47) Signature screen order**: «امسح التوقيع» is a small link beside the pad label instead of a
  full-width button above the main action, then «احفظ» as the main button, then «لاحقًا» (was «بعدين»).

## 0.31.221 (versionCode 282)

Fakhri pack 2, priority 3, item 6 - one drawing-unit control for the whole app.

- «وحدة الرسم» (م · سم · مم) is now built in one place and used by the formwork screen, the quantity table and the
  takeoff screen. Before, three screens drew their own copy of the same three buttons.
- The unit chosen in any of them is remembered on the device and preselects the next time, so the user picks it once
  instead of once per screen. A formwork project that already has a unit keeps its own value.
- No wording, layout or colour change: the buttons, their ids and the screen flows are the same, and the existing
  screen tests give the same results before and after (the 10 failures in fw / qtyunit / rc67 / takeoff_ar are
  pre-existing on the previous commit, verified by stashing this change and re-running them).

## 0.31.220 (versionCode 281)

Fakhri pack 2, priority 3 - terminology (items 1, 2, 3, 4, 5, 7; item 6, the unit component on the remaining screens,
comes next).

- (1) One word for closing a dialog: the signature screen said «رجوع» where every other dialog says «إغلاق»; «رجوع» now only
  appears where it is a step back inside a flow.
- (2) The edition levels read «بسيطة · مهنية · كاملة» in both screens (the short chips said «بسيط/متوسط/كامل»), and «مهنتي»
  stays for the trades section only.
- (3) Dimensions are «بُعد» and measuring is «قياس»: «بُعد محاذٍ», «بُعد أفقي/رأسي», «بُعد حر», «تعديل نص البُعد».
- (4) «الملفات المحفوظة» in the rail, the menu and the screen title (it was «التصديرات» in three of them).
- (5) One verb for signing: «توقيع الرسم», and the profile screen is «بياناتي».
- (7) Project wizard wording: «معالج المشروع» for the form, «رسم المشروع» for drawing it, «مشروع فارغ» for a blank start.

## 0.31.219 (versionCode 280)

The pre-save DXF check now does what he decided on Dec 15 19:54: three buttons, a real repair, a re-check, and a report.

- «صلّح اللي ينفع» repairs only the faults with a safe, lossless fix: it removes zero-length entities, duplicates and empty
  texts, and creates the layers the drawing refers to but does not define. Coordinates that are not finite, unsupported
  types and missing blocks are reported and left alone, because guessing them would change his drawing.
- After the repair the normal save path runs again: the DXF text is rebuilt from the repaired drawing and the check re-runs,
  so the sheet that comes back shows the drawing as it is now, and the status line says «اتصلح N حاجة: ...».
- «احفظ برضه» and a separate «إلغاء» sit beside it; before this build «أصلح الأول» only closed the sheet and said the save
  was cancelled, and there was no cancel button.
- New test `cad/browser_dxfchk_fix_test.js` (7 checks): a drawing with a zero-length line, a duplicate, an empty text, an
  undefined layer and a good line goes from error 1 / warn 2 / info 1 to 0/0/0 after the repair, the missing layer exists,
  and the sheet shows the three agreed buttons.

## 0.31.218 (versionCode 279)

Fakhri pack 2, item 4 - the last item of priority 1: the trays.

- Every tray opens as a bottom sheet with a heading that names the group, a two-column grid and its own scrolling, so all
  of the measurement tray's 16 tools and the file tray's 18 are reachable instead of running off the bottom of the screen.
  Each cell is a full-width row (icon + label, 52 px tall) instead of a 64 px column.
- Four overrides were needed and are commented in the CSS: the status-ribbon mode fixes the tray to the whole screen with a
  higher specificity, absolutely positions every tool (the fan), and draws a blurred plate (#fanbk) over it; the sheet also
  has to move to <body> because the bottom stack carries a transform. In sheet mode the fan layout is skipped entirely.
- Grey surfaces untouched (his standing instruction).

## 0.31.217 (versionCode 278)

Fakhri pack 2, priority 2 finished (items 9, 12, 19 - the last three). Priority 2 is complete in this build.

- (19) The status line is separate chips (elements, selected, tool, level) instead of one run-on sentence, and «التقاط» is a
  switch the finger can hit. Colours come from the existing grey tokens - the palette is his and untouched.
- (9) The furniture library header is a grid that lines up with the two input columns, and every «إدراج» button is at least
  44 px tall.
- (12) Plan chat: «بدء من جديد» and «إغلاق» instead of the two bare symbols, the send arrow points with the reading
  direction (⬅ in Arabic), the unit is one tap (م · سم · مم), and the opening question is in simplified MSA.

## 0.31.216 (versionCode 277)

Fakhri pack 2, priority 2 - third part (items 7, 13, 15).

- (7) Work-receipt screen: the three result buttons sit under a heading «النتيجة», and the chosen one is filled with the
  accent colour and marked `aria-pressed`, so the choice is visible (the grey surfaces are untouched).
- (13) Dimension text with nothing selected: a whole dialog used to open for one line; the line goes to the status card and
  no dialog opens.
- (15) «شرح أمر»: the result is a plain selectable text block, no button-like plate.

## 0.31.215 (versionCode 276)

Fakhri pack 2, priority 2 - second part: the shared unit component and two component items.

- (2), (3) and his decision 41: one «وحدة الرسم» component now serves the formwork screen and the quantity table - three
  buttons م · سم · مم, no preselection, the choice remembered on the device (`osacad_unit`) and reused by the next screen.
  The typed field and its placeholder are gone. Grey surfaces are untouched (his standing instruction).
- (16) Measure-all: the unit field starts empty when the drawing does not state a unit, instead of 1000, and the suggested
  minimum still follows the field's unit (2% of the longest dimension).
- (8) Level difference: the ± button is named «تبديل الإشارة», and the live line now starts with «الفرق =».

## 0.31.214 (versionCode 275)

Fakhri pack 2, priority 2 - first part (9 of 19 items; the rest are the component items, listed at the end).

- (1) The structural-inputs screen printed the key `stNote_struct` instead of a sentence; the note now explains that each
  value is documented or an assumption and that a structural engineer must review the result.
- (4) Formwork unit label: «وحدة الرسم (مطلوبة قبل سحب المساحات)».
- (5) Dimension style: «إظهار الوحدة مع الرقم» instead of «اكتب الوحدة مع الرقم».
- (6) «شكل الأبعاد» instead of «شكل القياس» everywhere the label appears.
- (10) The ready-script button reads «إضافة إلى برامجي» instead of «أضفه».
- (11) Licence wording «غير مفعّلة (نسخة مجانية)» / «غير مفعّلة».
- (14) The select-by-layer rows read «تحديد بالطبقة: 0 — 7 عناصر» instead of «0 (7)».
- (17) About: the developer line is gone (his instruction: name the organisation or drop the line).
- (18) Top bar: «عرض الكل» / «حذف المكرر» / «صور» instead of «ملء» / «تنظيف» / «ملاحظات».

Still open in priority 2: (2), (3), (16) the one shared «وحدة الرسم» component with م · سم · مم and the 2% suggestion; (7)
the receipt result heading and the selected choice; (8) the level-difference labels and the live result line; (9) the
library column header and touch-size buttons; (12) the plan-chat buttons, send arrow and quick unit buttons; (13) the
dimension-text message as a status card; (15) the command-explanation result as a plain line; (19) the status bar chips.

## 0.31.213 (versionCode 274)

His report from the real phone: «اللمس مرتين مش شغال». The double tap was broken in three ways, all found by driving the
exact touch sequence Android sends instead of pointer events:

- The detector was registered AFTER the canvas gesture handlers, so by the time it ran the second press had already been
  turned into a pan. It is now registered first.
- It fired on the second RELEASE, so the finger that made the double tap could not be the finger that draws the rectangle;
  a third touch was needed. It now fires on the second PRESS, so the same finger drags the box out immediately.
- Its window (300 ms between releases, 30 px) was tighter than a real thumb. It now uses Android's own double-tap timing:
  the second press within 350 ms of the first release, each tap shorter than 300 ms, taps less than 40 px apart.

Also: the same press can arrive twice (our replayed pointer event plus the one the WebView makes itself), which toggled the
rectangle open and shut again in the same gesture. The detector now takes ONE source per gesture - the touch stream when
the device sends touch events, pointer events only when it does not - and a press at the same spot within 90 ms counts
once.

New test `cad/browser_doubletap_test.js` (10 checks) drives touch events only, with real timings: two taps 140 ms apart
open the rectangle on the second press, the same finger drags it and the release selects; 400 ms apart does not; a 520 ms
press does not; 45 px apart does not; a second double tap closes it; a duplicated press does not toggle twice.
`browser_touchseq_test.js` (11), `browser_msgbar_test.js` (6) and `browser_errlog_test.js` (10) stay green.

## 0.31.212 (versionCode 273)

Fakhri's screen review pack 2, priority 1 (15 items). Delivered as one batch, as he asked.

- (1) Every dialog clears the top rail: the shared shells get the rail height as top padding, so no title sits under it.
- (2) The bottom tool strip scrolls horizontally with a soft edge instead of cutting «تكعيب» at the edge.
- (3) The side rail hides while «المزيد» is open, so it no longer covers the right column of that sheet.
- (5) File tray: «فتح ملف» and the formats move inside the dialog, instead of «فتح DWG / DXF».
- (6) Rebar bar: five cramped buttons became «احسب» (wide), «تصدير» and «إغلاق»; the two CSVs and «رسم الجدول» live in the
  sheet «تصدير» opens.
- (7) Formwork: «سحب الأسقف» instead of «سحب مساحات الأسقف من الرسم».
- (8) LISP: «تحميل ملف LSP», without the bidi-isolated extension that put the dot at the wrong end.
- (11) The photo dialog's native file control (device language: «Choose File / No file chosen») is hidden behind a button
  «اختيار صورة» that shows the chosen file name.
- (12) «إغلاق» instead of «OK» in the About dialog.
- (13) The self-test and performance screens are developer screens now: hidden unless seven taps on the version line in
  «عن التطبيق» switch them on for that device.
- (9), (10), (14): checked on 0.31.211 before changing anything - the room names are already Arabic (المعيشة/المطبخ/السفرة/
  غرفة ضيوف), the formwork fields read «عرض اللوح (مم)»/«ارتفاع اللوح (مم)», and the «إيه اللي في Pro» screen renders its
  rows. Nothing to fix; the screenshots in the pack are from an older build.
- (15) DXF details: the sheet is built from the import report and is only empty when the file carried no raw entities.
- (4) The trays are the one item not in this batch: turning the arc fan into a scrolling two-column bottom sheet touches
  every tool group (about 18 tools in the measure tray alone) and needs its own build with before/after shots, as he asked
  per batch. It is first in the next batch.

## 0.31.211 (versionCode 272)

- «تحديد» is gone from the screen - not hidden, removed: the function, its styles, its armed mode, its dock entry and the
  tests that tapped it. His instruction: «شيل زر تحديد خالص... مفيش زر ومفيش وضع».
- The box is a gesture now: two taps within 300 ms and less than 30 px apart open the rectangle, the next drag draws it, the
  release selects and the rectangle closes itself; a second double tap cancels it. One finger always pans, two fingers pan
  and zoom, and the status bar says «لمستين ورا بعض لتحديد بالمربع» once in the session. New test
  `cad/browser_touchseq_test.js` drives touch events only (10 checks: no button, one finger pans, double tap opens, drag
  draws, release selects, second double tap cancels, slow taps do not count, two fingers pan with it open).
- Running a LISP program that creates its own layer was refused with «خطأ: A-AREA is not chosen for this run» (OSAPLAN):
  the layer gate allowed a layer only while it did not exist yet, so a program that makes A-AREA first and then draws on it
  blocked itself. The gate now compares against the layers that existed when the picker was answered, so anything the run
  creates is allowed and anything that existed and was unticked stays blocked. The refusal is Arabic now («الطبقة «X» مش
  مختارة للتشغيل ده...») instead of the engine's English line. New test `cad/browser_lisp_layerrun_test.js` (6 checks).
- The status bar follows his spec: 3 s after the last message, 5 s for an error, a new message restarts the count, tapping
  it keeps it up (and cancels the hide already scheduled), and the plate is 72% opaque with a blur instead of a solid block.
  New test `cad/browser_msgbar_test.js` (6 checks).
- The app was closing and restarting by itself. Nothing in the page or the activity reloads it, so the process is dying;
  to find out why, the page now keeps the last 20 errors (page errors, unhandled rejections and touch-path exceptions) with
  the time, the active tool and the entity count, and «سجل الأخطاء» in the menu shows them in Arabic. The touch path is
  wrapped so an exception shows an Arabic line instead of taking the page down. New test `cad/browser_errlog_test.js`
  (10 checks). `android:configChanges` was missing smallestScreenSize, keyboard, navigation, uiMode, density, fontScale,
  layoutDirection, locale and touchscreen, so a few system events could recreate the activity; the full set is declared.

## 0.31.210 (versionCode 271)

- Arabic interface purity is now a real gate (his decision: technical names stay English as a documented exception, any
  other English word in an Arabic string is a failure). `cad/test_ar_latin.js` scans 1420 Arabic strings and carries five
  documented categories - file formats and products, DXF record names, layer names, CAD command names, DXF variables,
  axis letters and keys, units, and the AutoLISP built-ins the panel advertises - and prints the exact offending token.
- Nine strings still mixed English prose into Arabic; all fixed: «بُعد إحداثي (ordinate)» and «قيمة خاصية (attribute)»
  lost their English glosses, the PAN prompt reads «اكتب PAN ثم الإزاحة س,ص», the ALIGN hint says «اكتب تحجيم في الشريط»,
  and the project room messages use «س» و«ص» instead of x/y. The check now reports 0.
- The check also stopped counting the letter n out of a literal \n escape as an English word.

## 0.31.209 (versionCode 270)

- «تحديد» is above the status bar again (his instruction: it had slipped below it). It sits in the bottom stack directly
  before the prompt card, in its old floating shape: 40 px high, 20 px radius, `var(--sf2)`/`var(--ac2)`, 600/14 px, right
  aligned. Measured at 360dp and 411dp: fab bottom 546 vs prompt top 554, and 721 vs 729 - an 8 px gap, zero overlap, and
  the dock ends at 500/675 above both.
- The old look had never actually applied: the inline `font:600 14px/1 inherit` shorthand is invalid (a font family cannot
  be `inherit` inside the shorthand), so the button rendered at the browser default 400/13.3 px. It is now written as
  explicit `font-weight`/`font-size`/`line-height`, and the computed style reads 600 14px.
- The box select was dead on his phone while every pointer-driven test passed, so the canvas now also accepts the touch
  stream Android sends: `touchstart`/`touchmove`/`touchend`/`touchcancel` are replayed as pointer events, but only when no
  real pointer event arrived in the last 60 ms, and the replay's own synthetic events are excluded from that check (they
  would otherwise silence the next touchmove). New test `cad/browser_touchseq_test.js` (5 checks) dispatches touch events
  only and proves the box starts, follows the finger, selects on release, that two fingers pan, and that one finger pans
  when the mode is off; `browser_selectmode_test.js` (pointer path) and `browser_cad_test.js` stay green.

## 0.31.208 (versionCode 269)

- LISP chips light only for the program that is running right now (his instruction after seeing two lit chips): a chip is
  blue while its command is the one executing and grey otherwise, and the LISP chip itself is lit only while a run is in
  progress. Verified by driving the state and re-rendering: with FOO and BAR both loaded, running FOO gives
  `LISP lit, FOO lit, BAR grey`, running BAR gives `FOO grey, BAR lit`, and with nothing running all three are grey.

## 0.31.207 (versionCode 268)

- «تحديد» is a chip now, not a floating button: directly above the LISP chip, same left edge, and the same geometry as the
  LISP chip (34 px high, 16 px radius, 0 12 px padding, 13 px/700). Measured at 360dp and 411dp: fab [6,621,97,655] and the
  LISP chip [6,661,61,695], so a 6 px gap and the same left edge, with no overlap in the bottom stack in either state.
- The chip shows the select mode, not the SELECT tool: blue when the mode is off, green when it is on. It used to key off
  the tool, which is SELECT most of the time, so it stayed lit while the mode was off. It is restyled on every toggle.
- The LISP chip lights up only when a program is actually loaded (blue with its name chips) and stays grey when the row is
  empty; the built-in SCAF program does not count, because it ships with the app and lives in «المزيد».
- On the pin question: the LISP chip has no pin. Its builder only sets a label, a tooltip and the click that opens the LISP
  panel - no long press, no stored flag, and nothing that changes how the tool behaves. The pins in the app are the site
  photo notes pinned to the drawing (`pinsKey`/`pinsSave`/`drawPins`), which have nothing to do with LISP, so there was
  nothing to move into the LISP options.

## 0.31.206 (versionCode 267)

- «تحديد» goes back exactly where it was before 0.31.201: its own row directly above the status bar, right aligned
  (his instruction: «نقلت تحديد في مكان أصلاً متفقناش عليه»). The 0.31.201 move above the LISP chips is undone. Checked at
  360dp and 411dp with the button in both states: no element in the bottom stack overlaps another, and the status bar that
  appears while the mode is on stays above the LISP chips and the tool row.
- New `cad/browser_selectmode_test.js` proves the touch contract by driving real pointer events and printing the state
  (mode, gesture, view, selection) before and after every gesture: one finger pans in the normal mode, one finger draws
  the box in the select mode with the view still, releasing the box selects and clears the mode, two fingers pan inside the
  select mode, pinch zooms in both modes, and switching the mode off returns one finger to pan. 10 checks green.

## 0.31.205 (versionCode 266)

- `browser_vol_test.js` is green again (52 checks) against the module-driven table: the registration message, the item cell
  that now carries the area, the incomplete marker instead of a bare dash, the negative actual with its warning, the CSV
  columns with the deducted column written as 0, and a fresh polygon for the deduction-mode check. Every changed
  expectation carries the reason in the file.
- A height that overflows (1e308) now marks the row incomplete instead of printing an empty cell and poisoning the total
  with NaN. A synthetic row (an area without points, which the share image and the older callers pass) is computed on the
  screen side so `volOf` keeps its contract.

## 0.31.204 (versionCode 265)

- Numbers in the volume table are printed the way he asked: Latin digits, no thousands separator (so 600 is never read as
  600 thousand), at most three decimals and trailing zeros dropped (600, 12, 588.5). Applied to the volume, the deducted
  figure, the count, the actual figure, the total line and the CSV.
- The CSV guard that protects a cell from being read as a formula no longer prefixes plain negative numbers, so a deduct
  row's actual figure stays a number in the sheet (-11.6) instead of becoming text.

## 0.31.203 (versionCode 264)

- The volume table now runs on the delivered `cad/volcalc.js` module: the module owns the maths, the screen owns the
  storage. Rows show البند | الحجم | خصم داخلي (للواحد) | العدد | الفعلي, with the type on the item cell («خصم») and the
  total line carrying إجمالي الحجوم · إجمالي المخصوم · الحجم الفعلي.
- Three defects found in the module during review are covered on our side: the old record shape keeps its heights (the
  maps are read directly, so a drawing saved before this version opens with its numbers intact), a polygon that is already
  registered is matched by coordinates (`volPtsEq`) and never added twice, and clearing a height is allowed (the row is
  marked غير مكتمل and kept out of the total).
- Registration asks before it changes anything: tapping a polygon that is registered under the other type shows «العنصر ده
  متسجل حجوم. أحوّله لخصم؟» with نعم / لأ. The mode goes back to «حجوم» every time the tool opens, and every registration
  says «تم تسجيل #%1 كخصم/كإضافة». A new row copies the height of the row above it.
- A deduct row is subtracted in full (its own net volume, inner deduction included), so the three columns add up exactly in
  the total with no special cases. Nothing is clamped: a deduction larger than its volume and a negative final total are
  marked with a warning, never cut to zero.
- Numbers accept Arabic-Indic digits and the Arabic decimal separator; the count takes whole numbers only (1..9999) and the
  field falls back to the stored value with a message when it is not one.
- A row keeps the coordinates it was registered with, so editing the polygon afterwards does not silently change a counted
  quantity (the screen used to read the live polyline).
- `cad/test_volcalc.js` is the delivered module test (14 checks, green). `cad/browser_vol_test.js` drives the real screen.

## 0.31.202 (versionCode 263)

- The volume table («حساب الحجوم» > «الجدول», the VOL tool) now works the way he asked. Every region carries a count
  (default 1, typed or stepped with -/+ buttons) and a type chosen in the tool bar before the pick: «حجوم» or «خصومات».
  Columns: البند | الحجم | خصم (فتحات/أعمدة) | العدد | الفعلي. Actual = (area x height - deducted) x count, and a row
  marked «خصومات» is subtracted whole. The total line carries the same three numbers: إجمالي الحجوم · إجمالي المخصوم ·
  الحجم الفعلي, and one Arabic line under the table states the formula in words.
- CSV export follows the same columns: item, area, height, volume, deducted, count, type, actual, plus a total row.
  Counts and types are saved with the drawing in the same volume record as the heights.
- Narrow phones: the table is fixed-layout with per-column widths at 13px, so all five columns fit at 360dp; the totals
  cell wraps instead of being cut. The Arabic unit line no longer ends with the Latin word "ASSUMED".
- Checked at 360dp and 411dp with the real screen: one add row (area 50, height 3, count 4 = 600), one deduct row
  (area 4, height 3 = -12), total 600 - 12 = 588, and the CSV rows match.

## 0.31.201 (versionCode 262)

- TIN engine replaced (his decision: «استبدل الوحدة القائمة»). `cad/tin.js` is the delivered faster module; the old module
  stays in the repository as `cad/tin_old.js` until the swap passed, and is deleted in its own commit. Same visible
  behaviour: «ارسم TIN» and «ارسم كنتور» in the same place with the same «غير مقاس/غير مدعوم» report. It runs in a Web
  Worker with a progress bar and a cancel button; the point cap is 50,000 with the expected time in an Arabic message, and
  the contour-level cap stays 40. Regression `cad/test_tin_swap_regression.js`: the two engines agree on 40/144/400 points
  (69/69, 276/276, 780/780 triangles; 28/28, 93/93, 291/291 contour lines) and the degenerate grid, where they deliberately
  count differently, is frozen at 242 triangles and 243 polylines. `cad/browser_tin_test.js` drives the real buttons: TIN,
  contours with labels, cancel, and the cap refusal.
- Numbers on 5,000 / 20,000 / 50,000 points (Chromium, engine call, old -> new): build 110->91 / 791->498 / 1351->1477 ms,
  contours 324->83 / 3581->305 / 16187->1337 ms. The module the app shipped before needed 33,144 ms for 20,000 points and
  did not finish 50,000 in 120 s.
- Touch (his instruction): a one-finger drag pans the drawing again. Box select starts only after «تحديد»; before this any
  one-finger drag on empty space started a box, which is why the drawing would not move. Inside the box mode two fingers pan
  and pinch together; outside it two fingers only zoom, as agreed in RC89. The mode is off when the app opens, clears
  itself after a selection, and the button shows its state.
- Layout: «تحديد» sits on its own row directly above the LISP chips with a fixed 8px gap and 12px from the status bar
  above it, so nothing can land on it. Checked at 360dp and 411dp with a pairwise overlap test plus screenshots.
- `cad/browser_boxselect_test.js` arms the mode before every box; the reason is written in the test file.

## 0.31.200 (versionCode 261)

- TRIM no longer guesses when the pick lands exactly on a cut boundary. A LINE pick on an interior intersection and an
  ARC pick on an interior angular boundary are refused with «نقطة الاختيار تقع على حد فاصل بين جزأين؛ اختر نقطة داخل
  الجزء المطلوب قصه.» instead of silently trimming the neighbouring piece (`cad/geomod.js`, the two guards before the
  interval search). EXTEND is unchanged: multi-cutter order independence and the zero-distance boundary case already held.
- Integration fix the patch did not carry: the new refusal had no English or French line, and `test_geomsg.js` reads the
  engine source and fails on any refusal without one. The sentence is in `cad/geomsg.js` now (53 engine refusals, all
  three languages), and the test is back to 10 checks green.
- My own block-held case in `test_geomod_curved_pline_regression.js` picked the intersection point itself ([4,3]); with the
  new rule that is refused, so the case picks [0,5] inside a piece and expects two pieces. The reason is written in the
  test file.
- New test `cad/test_geomod_multi_cutter_boundary.js`: three-cutter LINE TRIM in both cutter orders, the exact LINE and
  ARC intersection picks refused, multi-cutter EXTEND choosing the nearest forward hit, and EXTEND skipping a cutter that
  sits on the current endpoint.
- Suites: node 121 files, 114 pass; the same 7 older failures as in 0.31.199, with identical messages. Browser: cad 66,
  ui 36, dictaudit 5, i18n 8, i18nnames 18, takeoff_ar 15, qtyunit 12.

## 0.31.199 (versionCode 260)

- Geometry: the intersections that TRIM and EXTEND use now read a PLINE's bulge instead of its chord. `entitySegments`
  is untouched, so the straight path is byte-for-byte the old one (verified on 48 cases: four polylines with bulge 0,
  four targets, trim/extend/intersections). Two helpers were added in `cad/geomod.js`: `bulgeArcContains` and
  `bulgeSegmentIntersections`, used at the ARC-cut path, the EXTEND boundary scan and the line-versus-PLINE
  intersection. The reported case now works: an ARC r=5 (0°-180°) cut by a PLINE (-5,6)-(5,6) with bulge 1 gives two
  pieces instead of «لم يتم العثور على تقاطع».
- Dimensions: the DXF reader (`assocDimMetadata`, `cad/cadcore.js:7`) accepts the three anchor kinds the creator already
  wrote — `arc-mid`, `arc-quadrant`, `circle-quadrant` — and carries the `quadrant` field with the reference. Before this,
  such a dimension came back as a raw DIMENSION record and lost its association. An out-of-range quadrant is still
  refused, so a broken anchor never loads as a false associative dimension.
- New tests: `cad/test_geomod_curved_pline_regression.js` (ARC and LINE against a curved PLINE for TRIM and EXTEND, a
  block-held curved PLINE, and a bulge=0 equality check) and
  `cad/test_associative_dimension_arc_anchors_roundtrip.js` (the three anchor kinds save and reopen as DIM, an invalid
  quadrant stays raw). Both fail on 0.31.198 and pass here.
- Node suite: 120 files, 113 pass. The 7 that fail (`test_header_vars`, `test_lisp`, `test_lisp_corpus`,
  `test_lisp_dimvars_layer`, `test_rc65_engine`, `test_rc67_security_static`, `test_rc72c_dimall_opts`) fail with the same
  messages on the 0.31.198 tree without this patch, so they are older than this change. Browser suite: cad 66, ui 36,
  dictaudit 5, i18n 8, i18nnames 18, takeoff_ar 15, qtyunit 12, about 9, rebar_lang 15, dxfver 35, survpdf_ar 9,
  reason_lang 2; the three known reds keep their counts (dwgsave 3, sketch 1, direct_touch 4).

## 0.31.198 (versionCode 259)

- The DWG-open wording said saving was DXF only, while the app writes a new DWG (R2000) through `dwgSvTitle`. `ready`,
  `limTxt`, `impDxfOnly`, `dwgOpened` and `dwgOpenedS` now say «DXF أو DWG جديد (R2000)», and «تجريبي/تجريبية» became
  «اختباري/اختبارية» so the word no longer collides with the trial.
- `dwgOpened` and `dwgOpenedS` disagreed about `%5`. The live import message (`impLine`) counts the records kept for
  viewing inside the carried count, so both sentences use that shape now («منها %5 محفوظة كسجل للمشاهدة فقط»). Both keys
  are still not called anywhere in the code.
- The rebar cutting table's offcut columns read «العُقَد» (knots); they read «البقايا (م)» and «بقايا غير صالحة (م)».
  `browser_rebar_lang_test.js` follows the new headers, with the reason written in the file.
- `hint_WALL`: the cancel button ends the wall chain and keeps what was drawn (each tap is one `doc.push`,
  `cad/index.src.html:758`), so the hint says that instead of only «ينهي السلسلة».
- `pl_winset` named a screen that does not exist («طباعة PDF بمقياس»); it points at `pl_title`, «طباعة بمقياس (PDF)».
- `ldErrNum` and `dtBad` asked for «صحيحين/صحيحة», which the dictionary uses for integers, while levels and offsets are
  decimal: they read «صالحين/صالحة».
- `demoNote` named «رسم مشروع جديد»; the button is «صمم المشروع».
- `openNote` read like a command («غير الوحدات»); it now says what is carried on save.
- `chkFixNote` said nothing is saved before the result is seen, but the fix saves as soon as the check is clean
  (`chkFixDone` says «جاري الحفظ»): the note says that now.
- Latin inside Arabic: `distRes` «dx/dy» → «فرق س/فرق ص», `lispDallDesc` «aligned» → «محاذية», `dg_gen`
  «(أولي PRELIMINARY)» → «(أولي)», `pl_win`/`pl_win1`/`plotwin` «Window» → «نافذة», `lispTypeHint` «ثم Enter» → «ثم ↵»,
  and `hint_AREAPTS` no longer starts with the Latin tool id.
- The LISP allowance is two counters: per script (`LISP_CAP`, `lispCap`/`lispCapLeft`) and per edition
  (`LISP_TRIAL_RUNS`, `lispRunsLeft`/`lispRunsOut`, `cad/index.src.html:4358`). Each sentence now says which one it means.
- `hint_WINDOW` states the AutoCAD default and that the OSACAD box mode reverses it (`setBox` at 2490).
- `licWrong` and `licLimit` said «توكن» where the rest of the screen says «كود»: «كود التفعيل».
- `guideTxt` claimed the dimension style affects measurement results; `distLines` formats its own decimals
  (`cad/index.src.html:628`), so the guide now says the style affects drawn dimensions only.
- `dimAssocNeedEnds`: «رأسي خط متعدد» → «رأس بولي لاين».

## 0.31.197 (versionCode 258)

- `endedTool` («تم إنهاء الأداة: %1») was shown by two different actions: the bottom button, which runs
  `cancelToolAction`, and the keyboard Enter, which runs `enterAction` (`cad/index.src.html:2348-2349`). The cancel path
  has its own sentence now, `cancelTool` («تم إلغاء الأداة: %1» / "Tool cancelled: %1" / "Outil annulé : %1"), and the
  Enter path keeps `endedTool`. The message after a placing operation that is dropped is still `tkCancel`
  («إلغاء التثبيت»), which was already distinct.
- `browser_cad_test.js` is 66 checks: two new ones read the message line after each path and prove the two sentences
  differ («تم إلغاء الأداة: خط» against «تم إنهاء الأداة: خط»).

## 0.31.196 (versionCode 257)

- `fit` read «ملء الشاشة» (fullscreen) but the action is `fit()`, which fits every visible element into the free band
  (`zoomExtents` at `cad/index.src.html:1608`, the ZOOM E/A command at 3863): it reads «ملاءمة الرسم» now.
- `guideTxt` described «صمم المشروع» twice and differently. The live flow is the picker — `dg_form` (open the project form
  first) or `dg_gen` (generate with the saved inputs), then `dg_pick` for the corner — so the sentence claiming the form
  opens straight away is gone.
- The bottom button labelled `endTool` runs `cancelToolAction` (`cad/index.src.html:2346`, 2348), so it cancels rather than
  ends: the label lost its ↵ and reads «إلغاء». The keyboard Enter still finishes through `enterAction` (2349), and
  `znPts` names that key with the app's own ↵ glyph instead of the Latin word Enter.
- `ed_note` said «مفيش أداة مقفولة». Paid tools are locked and marked: `window.__LK` adds the «محتاج تفعيل» badge to the
  icon's corner (`cad/index.src.html:1517`, 4377-4379). The note now says so and matches the guide.
- `znOk` read as "nothing was checked"; it now says «لا يوجد عنصر مفحوص داخل المناطق أو ملامس لها».
- `e_dxfdwg` said «استيراد فقط», which contradicted the DWG-save screen: it now states that the DWG version cannot be
  opened, that saving writes R2000 only, and that the drawing is unchanged.
- `edShort_trades` read «متوسط» for the «مهن» edition; it reads «مهن».
- `g_adv` read «متقدم (تجريبي)», where «تجريبي» also means the trial: it reads «متقدم (اختباري)».
- `guideTxt` carried «مسح (Erase)»; it reads «مسح». `znNote` carried «تهشير» and «بوليلاين»; the whole Arabic dictionary
  now uses «تظليل» and «بولي لاين» (9 occurrences of each old spelling replaced, 0 left).
- `dwgSvOk` carried the same «ماتجرّبش» that read as a prohibition: «ما اتجرّبش». Every other `dwgSv*` key was checked and
  needed nothing.
- `browser_about_test.js` had been failing since 0.31.195 because it pinned the old ungrammatical terms line; its expected
  text follows the corrected sentence, with the reason written in the test file.

## 0.31.195 (versionCode 256)

- The two measuring tools that both read «مساحة» now read «مساحة عنصر» (`AREA`, the area of a picked closed object) and
  «مساحة بنقاط» (`AREAPTS`, the area of a polygon you draw). English «Object area» / «Area by points», French «Aire
  objet» / «Aire par points». The tool button label comes from `t(id)` at `cad/index.src.html:1515`, so the two tools
  were indistinguishable on screen.
- «علي» → «على» in `ds_center` («على الخط») and `ds_note` («ينطبق على القياسات…»).
- `aboutTxt`: «بتلغي الترخيص ووقف الاستخدام» → «بتلغي الترخيص وبتوقف الاستخدام».
- `demoNote`: the soil bearing capacity read «150 kPa»; it reads «150 كيلوباسكال» now, with no Latin unit in the Arabic
  sentence.
- `dwgSvLimit`: «ماتجرّبش» read as a prohibition; it reads «ما اتجرّبش» (not tested), which is what the sentence means.
- Reported and checked, not changed: `dwgOpened` and `dwgOpenedS` disagree about whether `%5` sits inside the `%2`
  count, but neither key is called anywhere in the code (only the three dictionary definitions exist), so no user sees
  either sentence; `alS1` does not exist and nothing asks for it, because `ALIGN` builds `alS2`-`alS4` from
  `pts.length + 1` at `cad/index.src.html:743`.

## 0.31.194 (versionCode 255)

- «جدول الكميات» no longer prints the Latin labels `L=` and `A=` on an Arabic screen: the output reads
  «طول=18 مساحة=20» and the total «الإجمالي: طول=… مساحة=…», while English and French keep `L=` / `A=`. The labels are
  dictionary keys (`qtL`, `qtA`) instead of text built inside the screen.
- The formwork unit select showed the Latin codes `m / cm / mm` on an Arabic screen; it now shows «م / سم / مم» and keeps
  the Latin codes as the option values, because the engine reads the value (`fw_u_m`, `fw_u_cm`, `fw_u_mm`).
- The formwork screen borrowed the rebar screen's count key (`rb_count`); it has its own `fw_count` now, so a future
  rebar wording change cannot reach the formwork table.
- The three Arabic formwork labels that still wrote «م2» now use «م²» (`fw_area`, `fw_conv`, `fw_total`).
- Nine French strings written after the designer's dictionary lost their accents and apostrophes («ete», «creee»,
  «Details», «n a pas ete repris»); they read «été», «créée», «Détails», «n'a pas été repris» now.
- `browser_qtyunit_test.js` is 12 checks: three new ones cover the Arabic labels, the English/French Latin labels, and the
  formwork unit select.
- Known gap, not fixed here (Yasser's lane): the quantity table's own engine note is still English inside an Arabic screen.

## 0.31.193 (versionCode 254)

- The drawing-unit field of «جدول الكميات» takes the Arabic names: the placeholder reads «م / سم / مم» on an Arabic screen
  (m / cm / mm otherwise), and «سم» is turned into `cm` before the engine. The conversion lives in one place,
  `FORMWORK.normUnit`, and `unitFactor`/`areaToM2` go through it, so the wall, electrical, volume and roof screens accept
  Arabic too. The engine, the CSV and the PDF stay Latin.
- An empty unit is refused with «اكتب وحدة الرسم أولًا.» and an unknown one with «وحدة غير معروفة: استخدم م أو سم أو مم.»
  (both in ar/en/fr); nothing is computed and no table appears. New test `browser_qtyunit_test.js` (9 checks).
- Known gap, not fixed here (Yasser's lane): the quantity table's own note is English inside an Arabic screen
  («Lengths in cm, areas in m2, exactly as drawn»).

## 0.31.192 (versionCode 253)

- The takeoff screen states the drawing unit the calculation actually used, in a line above the results («وحدة الرسم: سم»),
  so the lit button is not the only sign of it. No unit is preselected: with no choice the scan says «اختر وحدة الرسم أولًا.»
  (Fakhri read an old screenshot of mine where «م» looked lit - the capture script tapped it).
- Arabic units cover cm2 / cm3 / mm2 / mm3 (سم² · سم³ · مم² · مم³). They used to reach the Arabic screen as Latin text.
- The Arabic user guide says «تحتاج مراجعة» and «احفظ إكسل» instead of «محتاج مراجعة» and «احفظ Excel»; the same sentence was
  in the generated copy, both places fixed. A scan of the live Arabic dictionary finds no (m)/(cm)/(mm)/m2/m3/Excel left in an
  Arabic value.

## 0.31.191 (versionCode 252)

- The sketch fit keeps the snapped rectangle for a clean room instead of letting the polygon outline overwrite it. The grid
  test went from 97.8 m² to 108.0 m² and from 8 distinct vertical edges to 4, on both tilts. L-shaped rooms still use the
  polygon, because they are not clean rectangles.
- Dead files out of the tree: dwgdiag, dwgshots, scafdiag, scafdiag2, scafdiag3, v6shots, vershots, lisp_scaf_acceptance, the
  four joy/touchpad tests (neither word exists in the page any more) and .github/workflows/unpack.yml.

## 0.31.190 (versionCode 251)

- VOL is a paid tool (Osama's decision): its name is «حساب الحجوم», the lock message keeps «يلزم التفعيل» and adds the reason,
  and both the «إيه اللي في Pro» screen and About carry the sentence «القياسات الأساسية مجانية. حساب الحجوم وميزات 3D متاحة في
  النسخ المدفوعة.» in all three languages.
- trialIntegrity runs in every edition, not only trial and fast: a repackaged APK signed with another key no longer answers
  intact in full, trades, simple and lite. An edited page was already refused by the CADHASH check at startup.
- readIncoming reads a shared file on a worker thread instead of the UI thread, and accepts only content:// URIs; a file://
  URI from another app is refused with a translated sentence.

## 0.31.189 (versionCode 250)

- The geometry engine `geomod.js` is merged into the Doc (its own self-test passes 56/56, run from the repo with
  `node geomod.js --selftest`). `build.sh` puts it into the page before `cadcore.js`; the Doc keeps the entity
  model, ids, layers, properties and undo, and calls the engine for the geometry: TRIM and EXTEND now work on an
  ARC, TRIM cuts at an ARC boundary, FILLET works between a line and an arc and between two arcs, and OFFSET
  follows a polyline that carries arc segments.
- LINE-to-LINE FILLET and CHAMFER stay in cadcore.js: they take the pick points to choose the kept side, allow
  r = 0 (a sharp corner) and refuse a radius that would leave a zero-length line; the engine's line-line path has
  none of those three behaviours.
- The engine refuses in Arabic sentences (52 of them). New `cad/geomsg.js` carries the English and French wording
  and cleans the Arabic line for the Arabic screen: the app's own terms (الإزاحة، التقويس، الشطف) instead of the
  engine's, and no Latin word left (LINE, ARC and bulge are replaced). `trErr` asks it before the normal error map,
  so the same refusal reads right in all three languages.
- `test_geomsg.js` reads `geomod.js` itself and fails if a refusal has no wording, if an English or French line
  carries Arabic, or if a Latin word is left in the Arabic line. `test_geomod_merge.js` proves the new capability:
  a line trimmed at an arc, an arc trimmed at a line, a line extended to an arc, an arc extended to a line,
  line-arc fillet tangency, arc-polyline offset (the arc radius follows the offset), undo, and the one known gap.
- Known gap, in the queue: TRIM on a polyline itself is refused by the engine (قص البولي لاين غير مدعوم) - trim
  its sides as separate lines or arcs.
- A DWG MTEXT lost its original record on save whenever the text was 250 characters or fewer: the export wrote a
  plain TEXT and never wrote the record the entity carries in `_mt`. The export now writes that record back while
  the text still says what the record says, so the formatting codes survive; an edited text is written as TEXT,
  so the old words can never overwrite new ones.
- Tests updated, with the reason written in each file: `test_dwgimport.js` (MTEXT is drawn as TEXT with `_mt`, the
  owner's decision of 2026-12-12, and a POINT comes back from a DXF as an entity), `test_blkraw.js` (the raw
  records inside a block are SPLINE and POINT, and a block MTEXT is a drawn TEXT), `test_dimension.js` (a
  non-Standard dimension text style is carried and declared instead of refused, and the "no group 71 invented"
  check is scoped to the DIMENSION record because it was hitting the VPORT table), `test_trim.js` and
  `test_fillet.js` (the engine's Arabic refusals).
- This file was standing at 0.31.179 with the 0.31.179 and 0.31.129 entries written twice. It now runs from
  0.31.189 down through 0.31.180, and the repeated blocks are gone, together with a "not implemented" note about
  the LISP layer step that 0.31.182 built.
- Dead weight out of the archive: `cad/dwgwasm.js` (10.9 MB, never loaded by any page - `browser_dimension_test.js`
  copies the bundle from DWG_BUNDLE at run time), and the three old page copies `cad/cad_before.html`,
  `cad/cad_old.html` and `cad/cad_shipped.html`.
- `docs/dwg-engine-removal-plan.md` described an engine that is no longer in the app: no edition of the APK holds
  a `.so` (checked against the packed APK: 0 files). The plan is replaced by a short status note.
- README said "Works offline" and that the app "sends nothing out". The manifest asks for INTERNET in every
  flavour because the licence gate and its heartbeat need it. The README now says what the connection is for and
  that no drawing leaves the phone.

## 0.31.188 (versionCode 249)

- «حصر كميات» result lines: the label sits on its own line and the value with its unit on the next, with a
  non-breaking space between the number and the unit, so «م²» and «م³» can never drop onto a line of their own.
- The row statistics line keeps every count on the same line as its word (non-breaking spaces), and so does
  «قطعة» in the block line. Checked at 360 px and 412 px: no element overflows and every value line is one line.
- `browser_takeoff_ar_test` 15/15 (its checks accept the non-breaking space).

## 0.31.187 (versionCode 248)

- The takeoff results and the row statistics carry Arabic units (م / م² / م³) instead of m / m2 / m3 in the
  Arabic screen, and the unit in the statistics line is readable on its own.

## 0.31.186 (versionCode 247)

- Fakhri's text review on «حصر كميات»: «الشدة» instead of «شدة / فورم», «تحتاج مراجعة» instead of «محتاج مراجعة»,
  no (m / cm / mm) text and no «Excel (xlsx)», the drawing unit is three buttons (م · سم · مم) instead of a text
  field, and every colloquial sentence is simplified MSA.

## 0.31.185 (versionCode 246)

- The layer screen gets a search box for drawings with many layers; Select all and Clear all act on the rows you
  can see.

## 0.31.184 (versionCode 245)

- The survey PDFs print Arabic with the embedded font instead of refusing the export, and their table rows keep
  real columns so no cell mixes Arabic and Latin.

## 0.31.183 (versionCode 244)

- The layer screen follows the app's own shell: custom green ticks, a green primary Run, a grey Cancel, a clear
  counter, and the program name as a quiet line under the title.

## 0.31.182 (versionCode 243)

- A layer screen before any LISP run: every layer listed, select all / clear all, run / cancel, and the program
  sees and changes only the chosen layers (`window.__lispLayerAllow` filters the LISP host).
- The rebar items table carries the weight per item and fits the phone width, and the result says the weights are
  rounded while the totals are not.

## 0.31.181 (versionCode 242)

- «الهالك (م)/(٪)» instead of «الفاقد الفعلي» in the cutting table and the CSV.
- SHSH is registered with the engine, so it runs from the command bar without opening the LISP panel first.

## 0.31.180 (versionCode 241)

- Arabic in the quantity table PDF: embedded Type0/Identity-H font (DejaVu subset), shaped, RTL, with ToUnicode,
  so the text is searchable and copyable.
- The menu button opens «المزيد» with headings and only what the rail does not carry; the message card is one line
  that expands on tap; the rail and the menu never open together.
- «صفة العمل» in the trades table; the dead settings row is gone.
- Rebar and formwork results are real tables with one value per cell (scrollable, no cell mixes Arabic and Latin);
  the loss column separates actual loss (cut allowance plus unusable offcuts) from reusable offcuts and total
  unused; the modules' error and warning sentences are translated; the language scan test covers the invalid-input
  path.
- Rebar result notes and the cutting-list line in Arabic, with a scan test that no English word reaches an Arabic
  result; a total per level when every level is shown; formwork notes in Arabic.
- The handover signature prints with a 3 px black stroke so it stays visible on white paper.

## 0.31.179 (versionCode 240)

- The DWG open result is one short line plus a scrollable details list instead of the long text block: carried /
  not carried / inside blocks / notes, each row with its reason, and units in the app language (millimetres -> مم).
  One amber line stays in the short line for what is DXF-only. 12 new MSA keys.
- Raw POLYLINE/VERTEX/SEQEND is drawn now. On an R12 file the polylines were carried as records but nothing
  appeared, so the drawing looked empty. `rawGeomOne` in cadcore.js turns POLYLINE plus its VERTEX records into
  the same point list the LWPOLYLINE path makes (bulges expanded; vertices with z!=0 or the spline-fit flag are
  skipped) and the render sites accept the new `PL` type next to `SP` (bounds, main draw, loupe).
- MTEXT is reported: drawn at its insertion point as TEXT, so the layout is approximate; the original MTEXT
  record is kept for export.
- The converter screens moved onto the app's own dialog shell (#wiz + h2 + .wbar), same button order, per the
  look rule.
- Dictionary: the names that were Latin text in all three languages are dictionary values now - 18 countries
  (country_eg ... country_other), 6 rooms asked for (room_living/kitchen/dining/guest/bath/study), and fwW/fwH
  for the formwork board. country_eu reads "EU member state (Eurocodes)" and its Arabic says (الأوروكود).
  11 more room keys cover the tags the default villa plan carries (room_family, room_hall_stair, room_master,
  room_ensuite, room_walkin, room_familybath, room_store, room_wc, room_utility, room_pantry, room_landing,
  room_studylounge, room_bedroom "%1"), and room_storage/office/laundry/pantry/bedroom were added so every room
  the engine emits has a key. The stored value never changes: the wizard's country value stays the engine id and
  the plan's room tags stay exactly as villa_plan.js has them; only the display and the printed text go through
  the dictionary (dispText / roomText), so a language switch never rewrites a project.
- The performance screen is gone from the UI: both dialogs (the PERF readout from the command bar and the
  measurement screen under Settings > advanced), the `perf` command and its settings button. A developer tool,
  not a user screen.
- Detail reasons in the DWG details list are translated (MTEXT, solid HATCH, linear/aligned DIMENSION).
- The DXF open message is a short line with the counts, an amber line for what is not carried, and a Details
  button, the same shape as the DWG one.
- The automated dictionary audit (`browser_dictaudit_test.js`): 1436 keys in ar/en/fr, none used in the code and
  missing, none defined and never used. It found one real bug: `g_proj` was drawn as the raw key in the settings
  role row; added. It also showed the 12 old `rm_*` room keys were dead after the room_* switch; removed.
- A regression fixed before it shipped: `let dwgBusy` had been deleted by an earlier single-line replace, which
  broke opening any DWG for about ten minutes. It is back, covered by browser_dwg_real_test and
  browser_dwg_types_test.
- Tests: cad 62, ui 36, i18n 8, i18nnames 18, dictaudit 5, snaps 7, dxfver 35, dwg_types 14, poly_raw 4,
  rawgeom 13, dwg_real 5, convert 9, dxfcheck_save 15, licence 9 - 240 checks, no failures.
  browser_direct_touch_test keeps its 4 pre-existing failures (identical on 0.31.177).

## 0.31.178 (versionCode 239)

- Default running snaps now include INT, so end/mid/cen/int as the app's own OSMODE table (OSBITS) always
  classified them, and as AutoCAD defaults. The set was end/mid/cen since this tree's first commit
  (30dfc85, 0.31.122), which is why `browser_snaps_test` had been failing on its first check: the test was
  right and the code was not. What the user feels: a tap where two lines cross snaps exactly to the crossing
  instead of the nearest endpoint or a free point; the snap panel can still turn it off.
- The three DWG messages (dwgNoMem, dwgHeavy, dwgBigNow) rewritten in simplified MSA with the same meaning.
- dimAssocDone, dimAssocNeedEnds and dimOrphan were used by the dimension code but defined in no language, so
  the key name itself was drawn on the canvas. Added in ar/en/fr after the dictionary assignment (I18N.ar goes
  from 1391 to 1394 keys).
- Tests: browser_snaps_test 7/7 (was 6/7). browser_direct_touch_test still shows its 4 failures; they are
  identical on the 0.31.177 page, so they are not from this change.

## 0.31.176 (versionCode 237)

- DXF version converter, wired in. `cad/dxfver.js` (the standalone module) is now part of the page
  (`/*DXFVER*/`, right after cadcore) and the File-menu converter has a third entry, «تحويل إصدار DXF»:
  pick the target version (R12 / 2000 / 2004 / 2007 / 2010), pick one or more DXF files, and get a report
  per file - source version, target version, entity count, the pre-save check result, and every warning the
  conversion produced, shown BEFORE anything is saved. Saving writes a NEW file named after the original and
  the target version (`plan-R12.dxf`); an existing file is never overwritten, and the original is only read.
  The output goes through the same text check the app uses before saving a DXF (`DxfCheckText.checkAsync`,
  i.e. the dxfcheck.js text checker) and then through `dxfCommitSave`, which skips the drawing-level check
  because the file being written is not the current drawing.
- Batch: several files in one go, each converted on its own; a failed file does not stop the rest. The batch
  report is saved as `conversion-report.txt` (Arabic, per file) and `conversion-report.csv`.
- `dxfCommitSave(nm, text, allowLoss, textOnly)` and `dxfCheckSheet(nm, text, rep, allowLoss, opts)` gained
  optional arguments so a converted file is checked as text and does not get the "fix" button, which
  re-emits the CURRENT drawing and would be the wrong file.
- Build plumbing: `build.sh` injects `dxfver.js` at `/*DXFVER*/`, and keeps the dxfcheck.js text checker as
  `window.DxfCheckText` before dxfchk2.js replaces `window.DxfCheck` with its drawing-level API.
- Android: the file chooser honours `MODE_OPEN_MULTIPLE` (several files arrive in the clip data), so the
  batch works on the phone as well as in the page. Single-file pickers are unchanged.
- Labels: 21 new dictionary keys (verConv, verPick, verNote, verBatch, verNoFiles, verNoLib, verReport,
  verHead, verFromTo, verWarnN, verCheckOk, verCheckBad, verSaveOne, verSaveAll, verSaveRep, verSavedN,
  verSkipped, verSkipN, verAlready, verFailed, verRepSaved) in ar/en/fr, listed for Fakhry to reword. The
  converter screen's close button now uses `closeBtn` instead of a hard-coded "OK".
- Tests: new `browser_dxfver_test` (35 checks: the entry point, the picker, a real 2000 to R12 conversion
  through the UI, the report, the save name, the ASCII escaping, reopening the R12 output in the app, the
  already-at-target case, a broken file, a 3-file batch with a report, and the 21 keys in three languages).
  The module's own suite is 20/20 and its browser page passes in Chrome.

## 0.31.129 (versionCode 190)

- PDF vector import, first build where it exists in the app at all. `cad/pdfimport.js` is now part of the page
  and a file picked as `.pdf` is converted to DXF and then opened through the same DXF path everything else uses,
  so nothing downstream is new. There is a File-menu entry «استيراد PDF» and the picker accepts `.pdf`. Measured
  on his real sheet (R1029-08-KCD-DWG-ALL-STR-1202_0.pdf, A0, 2.8 MB): 406,155 entities in the drawing in 7.1 s,
  of which 405,099 LINE and 1,056 TEXT. The message that follows the import states the limits in Arabic: curves
  are flattened, text can arrive as glyph codes when the file's font maps do not resolve, and the sheet comes in
  at paper size, not 1:1. Scanned pages are refused with a plain line rather than traced.
- The saved-files section is now called «التصديرات» everywhere it appears: the panel heading, the bottom-bar
  button, the table label, the toast after saving, and the two places the help text names it. Label only; nothing
  about what is stored, where, or how files open changed.
- Export naming: saving asks for a name in a field prefilled with the current layer name, he can type over it, and
  what is in the field is the file name; with no layer it falls back to the drawing name. Arabic names stay
  Arabic, only characters a filesystem rejects are replaced, and an existing name is never overwritten - it gets
  -2, -3. Applied to the DXF save, the DXF share and the DWG export.
- New tests: `browser_pdf_import_test` (8 checks, real sheet) and `browser_export_name_test` (11 checks: the
  label, the prefilled field, the typed name, the layer fallback, the drawing fallback, Arabic, sanitising, -2/-3).

## 0.31.128 (versionCode 189)

- A heavy DWG can no longer freeze the app. acad-ts parses synchronously on the UI thread, so no timer can
  interrupt it once it starts; the guards therefore sit before the work and before the result is applied.
  `DWG_MAX_BYTES = 6 MB` refuses the file before any parsing, and `DWG_MAX_MS = 20000` throws away a result that
  took longer than 20 s instead of drawing it. Both say one line: «الملف ده كبير على الجهاز. متفتحش، والرسمة
  اللي عندك زي ما هي.» (new key `dwgHeavy`, ar/en/fr), and the current drawing is never touched.
- Numbers, measured, not guessed: his own file is 3.4 MB and 8,823 entities, and the parse takes 2.4-2.7 s here.
  6 MB is roughly twice the biggest file he uses, and 20 s is several times the parse it takes today. A clock
  scheduled at 50 ms before the read fires only after the parse returns, which is the direct proof that the
  thread is blocked for the whole parse - that is why the gate is a size gate and not a watchdog.
- New test `browser_dwg_guard_test.js` (5 checks): a 7 MB DWG is refused with that line and the drawing is
  untouched, his real file still opens past the gate, and the constants are the measured ones.
- The read path is otherwise untouched, and the write leg stays with Manus.

## 0.31.127 (versionCode 188)

- DWG opens again in the lite edition, and the public build still carries no GPL code. The read path was
  already acad-ts (RC76); the only thing stopping lite was the refusal this branch added with the library
  strip. `openDwg` no longer refuses, `openDwgSave` still does with its own line («حفظ DWG مش متاح في النسخة
  دي. احفظ DXF.»), and the native writer stays out of the lite APK.
- Measured on his real file `plan-osama-ac1032.dwg` in the lite edition: 8,368 entities drawn, 8,819 in the
  document, 89 layers, 4,315 items reported as not carried, 3.8 s. Identical to the full edition.
- A DWG the reader cannot use now says one plain Arabic line, «الملف مش مقروء كـ DWG. اتأكد إنه ملف سليم،
  والرسمة الحالية زي ما هي.» (new key `dwgBad`), instead of the reader's English message («خطأ: File version
  not recognized»).
- Two new tests: `browser_dwg_lite_test` now asserts the read is not refused, that an unreadable DWG gets that
  line with the drawing untouched, and that saving is still refused; `browser_dwg_real_test` opens his real
  file in the lite edition and asserts the entity count, the layer count and the not-carried report.
- Known limit, measured: the small LibreDWG-generated fixtures (example_2000/2004/2007/2010/2013/2018,
  small_r2000, varied_r2000) still read zero entities and now say the plain line. They are not AutoCAD output;
  real drawings read.

## 0.31.126 (versionCode 187)

- A mistyped code no longer takes a working trial away. Found by running one real activation against the live
  service: entering a different code dropped the panel state to "not activated" while the valid record was
  still on the device, which locked the measuring tools until a restart. Now a refusal for a code that is not
  the activated one only reports itself; the working state and the record are untouched. The state still drops
  when the refused code is the record's own, or when there is no record at all.
- The message says what to do instead of only «توكن غلط»: «الكود مش صح. راجع الكود وجرب تاني، وحسابك شغال زي
  ما هو.» (new key `licWrongKeep`, ar/en/fr). The plain refusal is kept for the case with no working record.
- `browser_licence_trial_test.js` grows to 21 checks: a wrong code keeps the trial, the line reads right,
  drawing and measuring stay open, and the record keeps its token and ok flag.

## 0.31.125 (versionCode 186)

- No offline lock (his rule: «لا ما يقفلش», then «يبقا شغال بالطريقتين عداد داخلى والنت»). The app never locks
  because the service could not be reached or because device time moved; it keeps working on the last signed
  answer. `licFresh` no longer carries a local expiry.
- The device counter stays live beside the service term: `licTrialOver` ends the month when the counter from
  first activation reaches its term, or when a successful check returns a signed refusal (trial_expired,
  trial_already_used, trial_not_available, revoked, expired). Whichever comes first is the end.
- When the counter is what ended the month, the status line says «التجربة خلصت. للطلب كلمنا على واتساب» instead
  of «النسخة متفعلة»; before this the lock and the status line disagreed.
- The offline line now tells the truth: «مفيش اتصال. التطبيق شغال بآخر تحقق.» (it used to promise a number of
  days).
- New `lite` edition, the public download build, and the only one with no LibreDWG anywhere: `dwgwasm.js`,
  `licenses/GPL-3.0.txt`, `licenses/NOTICE_DWG.txt` and `jniLibs/arm64-v8a/libosadwg.so` moved from
  `src/main` into `src/full` and `src/fast`, so only the editions that keep DWG package them. Lite drops from
  8.5 MB to 0.96 MB.
- In lite the two DWG entries refuse with one line, «النسخة دي مش بتفتح DWG. افتح DXF، أو ابدأ رسم جديد.»: the
  file picker path (`openDwg`) and the DWG export (`openDwgSave`). No date, no promise, no workaround the app
  does not have. Nothing else changes: DXF opens, saving DXF works, every measuring tool works.
- New test `browser_dwg_lite_test.js` (12 checks) proves the refusal, that the drawing is untouched, that no
  DWG wizard opens, that a DXF still opens with its entity count, and that measuring stays open.
- `browser_dwg_test.js` bundle path follows the move to `src/full/assets/dwgwasm.js`. No expectation changed;
  the file simply is not in `src/main` any more.

## 0.31.124 (versionCode 185)

- A trial is now an ordinary code with a term the service owns (his rule, 07:27:03: the trial stops being a
  separate ungated edition and becomes a code with a one-month term). The client sends the code to the licence
  service exactly as it sends a paid one and reads the answer's `kind`: present means trial, absent means paid.
- Host rule (his rule): a trial code exists only on the second host, so a signed `unknown_token` from the first
  one is not a verdict. The identical request is repeated once against the other host and that answer is the
  answer. Nothing else falls through: a signed refusal stays a refusal.
- The lease comes from the signed answer's `lease.exp` and `lease.offlineUntil`; the hard-coded 14 days is no
  longer used on the trial path. Offline grace is 3 days from the last validation.
- Remaining days are computed from the signed `trialEndsAt` plus the signed server time plus elapsed monotonic
  time, so moving the device clock cannot extend or shorten a trial.
- Refusals handled with his wording: `trial_expired` («التجربة خلصت. للطلب كلمنا على واتساب»),
  `trial_already_used`, `trial_not_available`, `revoked`, `expired`, `device_limit_reached`. Activating a trial
  on a device whose id is the fallback (not a real ANDROID_ID) is refused with his line, because the service
  would otherwise count a device it cannot recognise.
- Six new i18n keys (`licTrialDays`, `licTrialEnd`, `licTrialOff`, `licTrialUsed`, `licTrialNo`, `licTrialId`)
  in ar/en/fr, Latin digits as he asked.
- New test `cad/browser_licence_trial_test.js`: 11 checks against a stubbed service that signs real Ed25519
  answers, covering first activation through the second host, a later open with the days the service sent, an
  expired term, an already-used device, the lock on drawing with measuring left open, and no page errors.
- The old device-clock trial path and the edition switch are untouched; this build only adds the service-owned
  code path.

## 0.31.123 (versionCode 184)

- The stick is a touchpad (his words: «هو احنا لو لغينا العصاية وخليناها تاتش باد», then «لا عند صباعى وبعدها
  تظهر العصاية», and «التكبير والتصغير صباعين»). With the stick on, a touch anywhere on the drawing anchors
  a relative drag and the crosshair follows the thumb 1:1 - displacement control, not velocity. No base
  circle, no knob and no grip are drawn any more: the crosshair and the panel are the whole surface. A short
  touch places the point exactly at the finger; a drag places nothing by itself; the panel's confirm is the
  only thing that commits a refined point. Two fingers still zoom and pan; with the stick off nothing changed.
- `JOY_GAIN = 1` is the one number for the 1:1 ratio, at the top of the stick code, so it can be raised later
  in one place.
- The panel from 0.31.122 stays and is parked above the command row, clear of the floating bars, and gained
  the two whole-degree buttons, so direction, typed length, live angle, -1/+1 and confirm are all up together.
  The confirm and nudge hit tests now read the panel's own buttons (`domRect("joyok")`, `joym`, `joyp1`).
- While the numbers wait for a confirm, a tap elsewhere says so and places nothing, as before - the touchpad
  path honours the same guard.
- New test: `cad/browser_touchpad_test.js`, 14 checks, green: panel contents; a short touch places the first
  point; the second touch places at the finger and not at the crosshair; a drag moves the crosshair exactly
  1:1 (80x40 for 80x40); a drag places nothing; a typed 3.75 stays the exact radius during a relative drag;
  the angle keeps changing while the length is locked; +1 degree snaps to a whole degree and steps one
  (8.8774 -> 10.000000000); confirm commits at the crosshair; two fingers zoom with the stick on; with the
  stick off one finger still pans.
- Test expectations changed, with the reasons: `cad/browser_joy_test.js` drove the old velocity widget (a grip
  to drag the control, a push that turned the angle over 600 ms). Those cases now assert what replaced them
  (a drag anywhere refines the crosshair 1:1; the panel's whole-degree buttons are read from the DOM), and the
  time-driven angle-growth case points at the touchpad suite, which covers the same property with a real drag.
  `cad/browser_joylive_test.js` asserted a 14 px push moving the crosshair 60 px in 600 ms and read the old
  floating angle card; it now asserts 1:1 travel and reads the panel's live angle against the stick's own.

## 0.31.122 (versionCode 183)

- The tap places the point at his finger, with the stick on or off (his words: «لا عند صباعى وبعدها تظهر
  العصاية»). The line `if (joyOn && sp && !joyHit(sp)) sp = joyEnsureX().slice();` is gone from `tap()`, so
  a tap no longer jumps to the stick's crosshair. The stick only refines afterwards, and only the stick
  panel's confirm control places a refined point (`joyDown` already did that, unchanged).
- Test expectation changed, with the reason: `cad/browser_joy_test.js` asserted "a tap far from the stick
  places the point at the crosshair, not under the finger". That is the behaviour he asked to remove, so
  the case now asserts the point lands under the finger and is measurably not at the crosshair.
- The stick panel is always up while the stick is on (his words: «الاتجاه وكتابة المقاس والزاوية الى
  عدادها مستمر دايما فؤ العصى»): a direction arrow that turns with the live angle, an editable length
  field, the live angle counter, and the confirm control, all at once. The length typed there wins over the
  command bar (`joyLen` in `joyAngleMode`) and never touches the angle, so a typed 3.75 is drawn as 3.75
  with the angle still updating.
- Test expectation changed, with the reason: `cad/browser_joylive_test.js` asserted the old curve ("nothing
  inside 8 px", "at least 100 px/s just past it"). The curve is the new one from 0.31.121, so those two
  cases now assert the 2 px dead zone and a creep at 3 px against a real move at 9 px.

## 0.31.121 (versionCode 182)

- Full-screen layout (RC83). The canvas is now the whole viewport: measured on the 412x915 phone size it
  ran from y=59 to y=686 before (69% of the height) because the top bar, the message panel and the command
  row were in the normal page flow. Now `#cvwrap` is the full-viewport stage (0..915), `#bar` is fixed at
  the top, and the bottom bars live in `#botwrap`, fixed to the bottom edge. Nothing takes a row of drawing
  away from the canvas. The top bar and the bottom bars are translucent cards over the drawing.
- `fit()` and the empty-document view now fit into `visBand()` - the band the floating bars leave free,
  measured from the real bar heights (`--barh`, `--botb`, kept in step by a ResizeObserver) and from the
  quick-button row - instead of the whole screen, so a fitted drawing never runs under the hint card or the
  command row. Measured after the change: canvas 0..915, band 61..729, drawing box 71..341 by 81..658.
- The right rail (`layoutRail`) now ends above the bottom bars instead of at the bottom of the canvas.
- The stick's clamp was wrong for a vertical rail: it treated the dock like a bottom bar and pushed the
  stick to the top of the drawing. The dock now takes width off the right when it is taller than it is
  wide, and only a horizontal dock limits the stick's height.
- Test expectation changed, with the reason: `cad/browser_cad_test.js` asserted that a fitted drawing is
  centred in the whole canvas (margins within 2px). The drawing is now centred in the band the bars leave
  free, so the case measures the vertical margins against `visBand()` instead. The same test's
  WINDOW/DIM/HATCH fixture set a view that put a tap at y=0, which is now under the floating top bar; the
  fixture view moved down (oy 300 -> 560) so the taps land in the drawing area.
- New test: `cad/browser_layout_test.js`, 19 checks. Canvas fills the viewport, the bars float, the status
  line sits below the bar and is readable, the rail stops above the bottom bars, a tap at (140,300) and
  (300,620) lands under the finger, a drag still pans, the tour ring still lands on the command row and
  stays on screen, and the stick stays inside the drawing clear of the bars.

- Stick feel (RC83). The dead zone is 2 px instead of 8, and the speed curve is a smooth power curve
  (v = 900 * q^1.3) instead of a straight line that started at 120 px/s. So the crosshair starts to move
  under the thumb instead of after a felt dead zone, and there is no corner where the speed jumps: about
  13 px/s at 4 px of push, 69 at 9 px, 239 at 20 px, 526 at 35 px, 900 at the 52 px rim. The angle speed
  uses the same curve. The live angle card and the release behaviour are unchanged.
- Test expectation changed, with the reason: `cad/browser_joy_test.js` asserted "no movement at all inside
  8 px". By his instruction the dead zone is now 2 px, so the case asserts no movement inside 2 px and a
  creep (under 30 px/s) at 3 px.

## 0.31.114 (versionCode 175)

- LISP from the command bar (RC75, Telegram 94973637). A parenthesised form typed in the bar now goes to
  the LISP engine instead of the CAD command parser, so `(princ "hi")` runs instead of coming back as
  "unknown command". `LISP:NAME` is the explicit route to a LISP command. Typing the bare name of a LISP
  command whose name an app tool also uses now runs the tool and says the name is taken, with the
  `LISP:NAME` route in the message. The in-app guide gained one line about it in Arabic, English and French.
- Test expectation changed, with the reason: `cad/browser_lisp_test.js` asserted that typing `wall` in the
  bar runs a LISP `c:wall`. That is no longer the behaviour by design, because WALL is an app tool and RC75
  keeps app tools in front. The case now asserts `LISP:WALL` draws the three objects, and that the bare
  `wall` runs the tool and says the name is taken. `cad/browser_cmdlisp_test.js` covers the same pair.
- Test fix, with the reason: `cad/browser_joy_test.js` step 12 toggled the joystick with `APP.ACT.joy()` after
  a reload, and the stick's on/off switch survives the reload, so the toggle switched it OFF. Every nudge
  press then fell through to the drawing and placed a point (the run drew ~400 lines), so the 45 and 90
  degree checks failed. The same four assertions fail on the shipped 0.31.113 page, so this is a test bug,
  not a regression. The step now turns the stick on if it is off, re-measures the canvas, waits for the first
  point and for angle mode, and nudges in whichever direction reaches the target angle. The nudge itself is
  exact: 45.000000000 deg at 2.5 long, 90.000000000 deg at 2.5 long.

## 0.31.115 (versionCode 176)

- DWG reading is acad-ts (MIT) through the new adapter in cad/acadts.js; the page keeps DWGIMPORT.toDoc,
  so the drawing, the not-carried lists and every message are unchanged. Real files: his drawing 1 hands
  8,819 of 8,823 entities and keeps 11 of 25 dimensions as view-only raw DXF; drawing 2 hands 20,044 of
  20,507 and keeps 1,458 of 1,977. LWPOLYLINE vertices are LwPolylineVertex.location, block base points
  are passed through so INSERTs resolve, and dimensions map onto the existing raw-DXF path.
- Dimension text-style rule relaxed for the kept path, with the reason in the code: toDXF writes raw
  records back but drops the DIMTXSTY link (340), so no dangling style reference is produced; the loss is
  declared in the details list instead of the dimension being refused. The rule still belongs on anything
  that would write a reference.
- Test expectations changed, with the reason: browser_dwg_test.js now asserts the truth about the eight
  LibreDWG dxf2dwg fixtures - acad-ts reads zero entities from them and the app says the file could not be
  read - instead of asserting their old contents. The fixtures are kept, not deleted. Real-file coverage is
  in browser_acadts_test.js, whose targets are the measured counts above.
- The writer is still the old path, so this build still contains LibreDWG and its GPL source link applies.

## 0.31.116 (versionCode 177) - not packed yet

- Length lock follows the command box (RC77, Telegram 95522023). The tap already read the box, so an empty
  box already drew to the finger; what was wrong was the status line, which kept claiming a locked length
  after the box had been emptied. Every change of the box now says the truth: a number says the length is
  locked and names the command box as where the lock comes from plus how to release it ("امسح الخانة يفك"),
  and clearing the box says the lock is released at once. A new line `lenFree` (ar/en/fr) carries the
  release message. Nothing else sets a lock, and the comment in the code says that any future other source
  of a lock has to name itself in the same place.
- The block moved out of the `if (TRIAL || FAST || licEnabled())` gate to the top level, with the reason in
  the code: the box is read on every tap in every edition, including the plain page, so the message about
  it cannot be attached only when a trial, Fast or licensed edition runs. Behaviour in the three editions
  is unchanged; the plain page now shows the same two messages.
- New test cad/browser_len_test.js (8 cases): an empty box at start claims no lock and the segment ends at
  the finger; typing 50 locks it, the message names the box, the tap uses exactly 50; clearing the box says
  the lock is released and the next segment ends at the finger, not at 50. Mutation-checked against the
  delivered 0.31.115 page taken out of the APK (sha 5e4e66d1...): the two message cases fail there and pass
  here, so the test holds the defect it was written for.

## 0.31.117 (versionCode 178)

- INSERT inside a dimension's drawing block is carried (RC78). His dimensions draw their arrowheads as
  INSERTs of two named blocks - _Oblique (one LINE) and _ArchTick (one closed LWPOLYLINE) - and the block
  mapper refused any drawing block that held one, which is why 517 of his dimensions on file 2 and 4 of 25
  on file 1 were refused with "INSERT is not supported inside a dimension block". The mapper is now a
  function (blkEnt) shared by the drawing block and by any block it points at, and it writes INSERT and
  LWPOLYLINE. The block an INSERT points at is written into the same DXF (ensureBlk, bounded and cycle
  safe, base point carried), so the saved file has no reference with nothing behind it. Attributes, arrays,
  a missing block, a non-positive scale and any entity the mapper cannot keep still refuse the dimension,
  and the reason names the type.
- Measured on his files after the change: file 1 keeps 15 of 25 dimensions (was 11); the 10 left have a
  drawing block whose MTEXT carries a background fill or columns, a different rule. File 2 keeps 1,975 of
  1,977 (was 1,458): every dimension in model space is kept, and the 2 that are not are DIMENSION records
  inside other blocks, a separate limitation. Saving file 2 to DXF still works (6,282,923 chars, 414 ms in
  the page) and the saved file contains both arrowhead blocks.
- The view-only dimension drawing resolves those INSERTs too (cadcore dimGeom), placing the block by the
  INSERT's point, scale and rotation about its base point, and drawing a closed polyline as its edges
  because the view draws LINE, SOLID and text only. After a save and reload the same picture comes back.
- Test expectations changed, with the reasons above: browser_acadts_test.js asserted 1,458 dimensions on
  file 2 and now asserts 1,975, and it gained a check that file 1 keeps 15 of 25. New cad/test_diminsert.js
  (18 cases) covers the kept dimension, the INSERT pairs, both blocks, the transformed arrowheads, the
  save and reload, and the three refusals that must stay.
- Known open: on file 2, after a save and reload the _Oblique arrowhead lines are drawn twice at the same
  coordinates (doc.blocks._Oblique comes back with two LINEs), so the picture is the same but the work is
  doubled. Not fixed in this change.

- Packed 0.31.117, versionCode 178, from an empty extract: the page rebuilt from source to
  6b164dc609c291b48fd513010488f44c25ba8728f7b09c8b98d835dcaaf34b86 (1,941,214 B) and is the page inside
  both APKs. full-arm64 8,581,469 B sha256 66132e268a91ff9f5c3a01664ff455acdeac0f5b4a1c217878aaa8b623bae0af,
  fast-arm64 8,582,169 B sha256 0acba7275222499155e8b8318f9e49137102e2a5a141f691d331b044f8a04276, both with the
  same signing certificate. Rollback stays 0.31.116 (versionCode 177).

## Unreleased (RC80: first-run tour)

- A first-run tour in the page: five short Arabic cards, one per stop, with a ring around the control each
  card talks about, `تخطي` to skip and `التالي` / `تم` to move on. Stops: the command box, the finger
  gestures, then `صمم المشروع`, `طباعة PDF` and `كميات` inside the ☰ menu, which the tour opens for those
  three stops and closes again when it finishes. Storage key `osacad_tour_v1`; once the user finishes or
  skips, the tour never shows again. It does not start when a drawing is already open, and it closes by
  itself if a project gets opened while it is up. The card is placed in a free band (above the command row,
  or above/below the ringed item) so it never sits over the drawing.
- New test `cad/browser_tour_test.js` (18 cases): first run shows the card, five stops, the card stays above
  the command row, the command stop rings the command row, the three menu stops open the menu and ring their
  item, the buttons walk 1..5 and the last one says `تم`, finishing closes the card and the menu and sets the
  flag, no card or ring while a project is open, the skip path sets the flag, a later load shows nothing, and
  no page errors. Mutation-checked: the same test run against the page with this block removed fails 13 of
  the 18.
- No existing test expectation changed. Not packed yet: the APK waits for the card screenshots to be seen and
  for the full serial from an empty extract.
- Known pre-existing defect found while testing, not touched here: in the delivered 0.31.117 page a duplicated
  block of script source (starting `function trBar()`) sits as visible text after the third `</body></html>`,
  between byte 1,674,372 and the real document end. It is invisible in normal use because the app layout does
  not scroll, but it is rendered page text. Removal is a separate change.

## Unreleased (RC81: joystick in the menu)

- The joystick gets its own item in the app menu, in the same quick row as تحويل DWG/DXF and LISP, labelled
  with the existing `t("joy")` string so no new key was added and the i18n tables stay complete. It calls
  `ACT.joy()`, the same action the snap-fan chip calls, so there is one state (`bldgen_joy`) and one message
  (`عصاية الرسم شغالة ...`); the fan chip is unchanged and both routes flip the same switch.
- New test `cad/browser_joymenu_test.js` (15 cases): the menu shows the item in the quick row next to LISP and
  the DWG converter, it turns the joystick on and writes `bldgen_joy=1`, it shows the message, the fan chip
  then reads as on, turning it off from the chip persists through a reload, turning it on from the menu
  persists through a reload, chip and menu never disagree, the chip still toggles on its own, no page errors.
  Mutation-checked: with the menu entry removed 9 of the 15 fail. The test seeds localStorage once, so the
  reload checks really read the stored value.
- Page 1,747,426 B, sha256 e55bdfd674f8b06ab04826e9501149da773ceef174e81394ec5d393540118da2. Not packed: it
  rides with the performance change.

### Performance measurement, 0.31.117 vs 0.31.118 (desktop Chrome, 412x915, 3 runs each)

- Cold start (first paint / DOMContentLoaded / usable canvas, ms, medians): 0.31.117 128 / 118 / 123;
  0.31.118 128 / 116 / 124; 0.31.118 with the tour live 132 / 113 / 119. Within run-to-run noise.
- Finger drag while drawing (40 touch moves): 16.7 ms mean frame, 16.8 ms max, 0 frames over 25 ms, on all
  three pages. The tour changes nothing here because it draws nothing per frame and is gone after dismissal.
- The three menu items, tap to panel visible: تحويل DWG/DXF 15 ms (117) vs 29 ms (118); LISP 33 vs 35;
  صمم المشروع 39 vs 44. No frame over 100 ms during any of them, so none of the three blocks the page.
- Project generation itself (`designProject(true)`, the 2,595-entity default project): 131 ms (117) vs 128 ms
  (118), with a single 133 ms frame gap. That is the only blocking spot found, and it is the same in both.
- The tour costs one setTimeout (1.2 s) and one 1.5 s interval that is cleared on finish or skip: live interval
  count is 1 before the tour appears and 1 after it is dismissed, i.e. no timer left behind. Stop changes cost
  6.4 ms; opening the menu for a stop costs 21 ms.
- Removing the 200 KB of dead text made the page 10% smaller (1,941,214 -> 1,747,255 B) and changed nothing
  measurable on this box; it cannot be slower.

## Unreleased (RC82: the stick answers at once and reads the angle while it swings)

- «العصاية مش سلسة» was the control curve, not the frame rate: the speed just past the 8 px dead zone was
  8.5 px/s and rose with the square of the push (8.5 at 9 px, 74 at 20, 344 at 35, 900 at the rim), so most of
  a thumb's travel did almost nothing. It is now a linear ramp from a real minimum: 137.7 px/s at 9 px, 226 at
  14, 333 at 20, 599 at 35, still 900 at the rim. Measured on a 14 px push held 600 ms: the crosshair moved
  135 px, was 15 px.
- The angle is now measured and shown continuously while the stick swings, in a small card just above the
  stick (`#joyang`), so it does not fight the command hint in the status line. It shows whole degrees, matches
  the stick's own angle, changes while swinging (10 distinct values in one sweep), and goes away on release.
  Release still leaves the locked length and the angle with the confirm control, and the length is untouched.
  This is an addition: before, the angle appeared only on release and from the +/- one-degree buttons.
- With a length locked the angle is what moves, so the speed floor there is set by the radius
  (`joyAngSpeed`/`joyAngMin`): at the dead-zone edge one frame turns at most 0.45 degrees, so whole degrees
  stay reachable while the rim still swings at full speed. The positional minimum does not apply to the angle.
- The snap/hit test behind the crosshair (`pick`) now runs at most every 50 ms while the stick is moving and
  always again on release, because it was the per-frame cost: at 4x CPU throttle a swing went from mean 25.3 ms
  with 3 frames over 50 ms and a worst of 166.6 ms to mean 19 ms, worst 33.4 ms, no frame over 50 ms. The
  crosshair itself is still drawn every frame from its own position, so the ring does not lag.
- Test expectations changed, with reasons: `browser_joy_test.js` read its per-frame angle step from the
  positional curve (`joyStepDeg`), which no longer describes the angle after the positional minimum was
  raised; the hook now reports the angle-mode step and the case still requires under 0.5 deg per frame
  (measures 0.453). The same test's canvas sample for the crosshair ring read a single pixel and flaked about
  one run in two; it now reads the strongest pixel in a 6 px window, and the case passed three runs in a row.
- New test `browser_joylive_test.js` (13 cases): dead zone unchanged, an immediate speed past it, the ramp to
  900 at the rim, a 14 px push travelling at least 60 px, angle mode from a base point plus a typed length,
  the reading shown and changing while swinging, the reading matching the stick's angle, no frame over 50 ms,
  the reading gone on release, the length and angle still left for the confirm, the length untouched, no page
  errors. Against the 0.31.119 page 5 of the 13 fail, so it tests the change and not the harness.
- Page 1,749,234 B, sha256 03072f7d... before the pick throttle; current page after it: see the next entry.
  Not packed: the full-screen layout goes in the same build.

## 0.31.130 (versionCode 191) - manual distance and angle entry
- The stick panel's angle display is now a field: tap the angle and it becomes a text box in the same
  place, prefilled with the live angle. Type the degrees, press Enter (or the panel's تأكيد), and the
  point lands at exactly the length in the length field, at that angle, from the last point - in drawing
  units, so a clamped on-screen radius can no longer shorten what he typed. Escape drops the typed angle
  and leaves the live one alone. With no length typed, tapping the angle says the length comes first.
- New functions `joyAngEdit`, `joyAngCommit`, `joyPolarX`; `joyAngTyped` state; the confirm handler now
  places through `joyPolarX()` and spends the typed angle; `APP.joy.angTyped` exposed for tests. New i18n
  key `polarNeedLen` in ar/en/fr.
- New test `cad/browser_polar_input_test.js` (11 checks, green): the field exists hidden; no length = the
  field stays shut and says so; the field opens prefilled; a typed 30 is held and shown; confirm places
  base + 3.75 at 30 degrees exactly (off by 0.0e+0); the typed angle is spent; the length stays; a 500
  length lands 500 in the drawing while the on-screen radius is clamped to 173 px; Escape drops the typed
  angle. The stick suites (touchpad 14, joy 66, joylive 13, joymenu 15) re-run green.

## 0.31.131 (versionCode 192) - point text typed by hand
- The other programmer's standalone point parser is integrated as `cad/pointparse.js` (delivered bytes,
  SHA-256 checked: parser.js ca77d8cf…, parser.test.js 269bf350…, README f44ada8a…). Inlined through a new
  `/*POINTTEXT*/` placeholder in `build.sh`; the module's CommonJS export is replaced with a
  `window.OsaPointParser` global, nothing else in it is changed.
- The command bar now takes point text: absolute `300,200`, relative `@10,20`, polar `@300<45`, Arabic and
  Persian digits, the Arabic decimal mark `٫`, unit suffixes (mm/cm/m/م converted with the drawing's
  INSUNITS), and an explicit Z. The point is placed exactly where the number says, with no snap, through
  the same tap path every tool already uses, so no command's prompts or order change. New `typedPoint`,
  `_exactW` in `tap`, and the `[,<]`/`@` hook in `runCmd`.
- Errors are the parser's own: the Arabic message plus the code, e.g. `TOO_MANY_COMPONENTS`,
  `BASE_POINT_REQUIRED`. New i18n keys `ptPlaced`, `ptBad`, `ptNotPoint` in ar/en/fr.
- Text without a comma, a `<` or a leading `@` keeps the old path untouched, so a typed length behaves as
  before (tested).
- New test `cad/browser_pointparse_test.js`, 15 checks, all green.

## DXF writer: structural completeness (AC1015), from the audit of 2026-12-12
- BLOCK_RECORD table and the BLOCKS section are now written **always**, with *Model_Space and
  *Paper_Space, instead of only when the drawing had user blocks. Handles for both space records, the
  root dictionary, the ACAD_LAYOUT dictionary, two layouts and two plot settings are reserved before
  anything is written.
- Every entity now carries an owner: `330` pointing at the *Model_Space block record, in `B(sub)` and
  also on the raw (unsupported) records written back verbatim.
- New OBJECTS section: root DICTIONARY -> ACAD_LAYOUT dictionary -> LAYOUT for Model and Layout1 (each
  with its plot settings block) -> two PLOTSETTINGS objects. Model space is the space the app draws in;
  the paper layout is declared so the dictionary is complete.
- Tables VPORT, VIEW and UCS are always written; APPID and DIMSTYLE are written with a STANDARD record
  when the drawing has no dimension of its own.
- `$HANDSEED` is no longer the fixed FFFFFF: it is resolved at the end of the write to one above the
  highest handle actually used. `$EXTMIN`/`$EXTMAX` are computed from the drawing's geometry.
- One real bug found and fixed while doing this: the new OBJECTS section had replaced the `ENDSEC` that
  closes ENTITIES, so the loader refused our own export. The app's own tests caught it (browser_open_test
  "replace declined keeps drawing"), and ENTITIES is closed again before OBJECTS.
- Validated with the auditor's `dxf_validator.py` on the villa export (124 entities): sections
  HEADER/TABLES/BLOCKS/ENTITIES/OBJECTS, all nine tables, both block records, 2 DICTIONARY + 2 LAYOUT +
  2 PLOTSETTINGS, 0 entities without owner, 167 owner references with none dangling, handseed 0x10B2
  above max handle 0x10B1, structural_pass true, diagnostics empty.
- Loader hardening found by the fuzz suite while validating the writer change: deleting the
  "0/SECTION 2/ENTITIES" header made every entity disappear with no loss note, because the ENTITIES body
  was never recognised as a section. `loadDXF` now refuses a file that visibly contains entity records but
  parses none ("damaged or cut short"). Fuzz result after the fix: 2000 damaged files, silent_entity_loss 0
  (was 3), refused 1306.
- `cad/test_open_hardening.js` fixture change, reason stated: its NaN/1e400/out-of-range cases replaced the
  FIRST `10/0` pair in the file, which used to be the LINE's start X. The writer now writes $EXTMIN first,
  so that blind replace hit the header instead of an entity. The cases now mutate inside the ENTITIES
  section. The loader behaviour they check is unchanged.

## RECORDED (not implemented) - interaction contract, no modes
- Owner's rule of 2026-12-12 13:47 replaces mode switching: the active tool, the touch position and the kind
  of movement decide the behaviour. Select / Line / Measure / Presentation behaviour, pen as precision only,
  two fingers always navigate, and the «عصاية / touchpad» control and its mode state are to be deleted.
- Written down in `docs/INTERACTION-CONTRACT.md`, including the exact code paths and test suites that carry
  the old mode and will be replaced. Implemented with the tablet work, after the writer and MTEXT items.

## 0.31.133 - MTEXT drawn and editable (owner's top item)
- Reader (`cad/dwgimport.js`): each MTEXT that passes the existing checks now becomes a text entity with its
  insertion point, height and text (paragraph marks and non-breaking spaces turned into spaces), carrying the
  original MTEXT record in `_mt`. The `keepRaw` copy is gone, so nothing is written twice.
- Writer (`cadcore.js`): an entity with `_mt` is written back as its original MTEXT record, so the exported DXF
  keeps MTEXT with its formatting codes instead of a plain TEXT. Its original handle counts towards the
  `$HANDSEED` scan. Editing the string drops `_mt`, and that text then exports as TEXT (disclosed, by design).
- On his file: 365 of the 374 MTEXT become text entities (the other 9 are the ones the reader already refused
  with a stated reason); the export has 365 MTEXT in ENTITIES plus the 348 inside block definitions, all with
  unique handles, and 0 TEXT records.
- New test `cad/browser_mtext_test.js` (8 checks, green), added to the suite list.

## RECORDED (not implemented) - surveyor mode scope
- Owner's order of 2026-12-12 14:07: point import (CSV/TXT/XYZ/XLS with column detection, his confirmation of
  mapping and unit, rejected rows reported with reasons), point export plus coordinates on the drawing, TIN
  from a selected point set and contours at an interval he chooses, all with plain statements of what is not
  supported and no invented values. Full build only. After the DIMENSION work, before the tablet layout.
- Written down in `docs/SURVEYOR-SCOPE.md`.

## RECORDED (not implemented) - LISP input layer, interaction contract extension
- Owner's rule of 2026-12-12 14:08, appended to `docs/INTERACTION-CONTRACT.md`: the interaction layer sits
  above the commands as an input layer and never replaces the command bar or LISP input; a running LISP command
  owns the input (getpoint/getdist/getangle/getcorner/entsel/getstring, finger or pen the same); two-finger
  drag stays global navigation; Enter/Esc/long press/text options stay in the command bar; Snap and Ortho apply
  before the point reaches LISP; command names and calling conventions unchanged. Implemented with the LISP
  work, not before.
- DIMENSION records from a DWG now draw. The blocker was our own block-name rule: dimension blocks are named
  `*D####`, which `extBlockNameOk` rejected, so their blocks were never carried and `dimGeom` had nothing to
  draw. Anonymous dimension blocks are now accepted (`/^\*D[0-9A-Za-z_$]+$/`). On his file all 15 dimension
  records have their block carried and `dimGeom` draws 74 primitives from them; the export still keeps them as
  real DIMENSION records with a DIMSTYLE that exists and their blocks inside BLOCKS. A first attempt that added
  a display-only INSERT per dimension was reverted: `dimGeom` already draws the block, so it duplicated the
  picture and `test_diminsert`/`test_dimgeom` caught it.
- New test `cad/browser_dimimport_test.js` (5 checks, green), added to the suite list.

## 0.31.135 (versionCode 196) — survey points import (module 1 of 5)

- `cad/points.js` and `cad/tin.js` from the survey module zip are now part of the build
  (`build.sh` has a `/*SURVEY*/` slot; `index.src.html` loads them after `/*POINTTEXT*/`). 56 module
  tests still pass unchanged.
- File picker now accepts `.csv .txt .xyz .xls .xlsx`; those files go to `surveyImport(f)` instead of the
  DXF/DWG reader. Flow: parse with `OSA_POINTS` → confirmation showing count, column mapping, unit, rejected
  rows with their line numbers, and warnings → insert one `POINT` per accepted row on the current layer.
- New entity type `POINT` (`{t:"POINT", p:[e,n], z}`): drawn as a 4 px cross in `index.src.html` (`entBox`
  + draw case), written by the DXF writer as a real `POINT` record with `AcDbPoint`
  (`cadcore.js`, one line next to the LINE branch) and read back by the loader (already existed; it was
  unreachable because the writer never emitted one).
- `cadcore.js`: `KNOWN.POINT = [0,8,5,10,20,30,100,330,370]`. Without this the loader's loss report called
  `.includes` on `undefined` for any POINT record and threw; caught by the new browser test.
- My own safety rule, as the parent asked: before points enter the drawing, `surveyAxesWarn()` warns when one
  axis has a zero range or the two axis ranges differ by more than 50x, which is what a transposed E/N file
  looks like. It is a warning in the confirmation, not a block.
- i18n keys `spFail spMap spUnit spAxes spRejected spLine spCancel spDone` in ar/en/fr. Placeholders are `%1`
  and `%2`: the page's `t()` never substitutes `%s`, and the first version of these strings used `%s` and
  printed literally.
- New test `cad/browser_survey_test.js` (7 checks, green): modules present, clean file adds one POINT per
  accepted row, the confirmation names the rejected row's line, declining adds nothing, a near-constant axis
  is warned about, POINT survives a DXF save and reload, no page errors. Added to the suite list.
- TIN (`cad/tin.js`) is loaded but no contour or surface UI is wired to it yet; this build only imports points.

## Unreleased — pre-save DXF check, module wired (not yet in the save flow)

- `cad/dxfcheck.js` (the final 42 KB module) is in the build: `build.sh` has a `/*DXFCHECK*/` slot and
  `index.src.html` loads it right after `/*SURVEY*/`. The page global is `DxfCheck` with `check`, `checkAsync`,
  `summarize`, `version`, `check_ids`.
- `cad/dxfcheck_test.js` is in the tree too, but it needs `cad/dxfcheck_fixtures/` (good_r2010/r2000/r12 and
  the villa file) which did not come with the three attached files, so its 142 checks cannot run here yet.
  Verified instead: on our own validated villa export (`/downloads/OSACAD-villa-struct-AC1015.dxf`) `check`
  returns 19 pass / 0 warning / 0 error in 3.5 ms, `checkAsync` returns an identical report and reaches
  progress 1, and the input text is byte-identical afterwards (the module never edits).
- New test `cad/browser_dxfcheck_test.js` (7 checks, green): `DxfCheck` present in the page, a small DXF gets
  all 19 findings, text untouched, `summarize` returns a line, `checkAsync` matches `check` and reports
  progress, a non-string input throws `TypeError`, no page errors. Added to the suite list.
- NOT done yet: the save flow itself. `saveDXF()` still writes straight to the export path with no check. The
  planned flow (temp file -> `checkAsync` with a progress bar -> save anyway / fix what can be fixed / cancel
  deletes the temp) is the next piece and is why the module is wired but not yet reachable from the UI.

## Unreleased — the input row shows only what the input accepts (Telegram 106038944)

His words: the length/angle box must not be there by default; it belongs only to commands that need a
distance or an angle, and a LISP prompt for a plain number gets a plain number field.

- `index.src.html`: new `joyNeeds()` decides what the active input accepts. During a LISP request it reads
  `lispPend.req.kind`: `dist` -> length + angle, `angle` -> angle only, `point`/`corner` -> both,
  `real`/`int`/`string`/`kword`/`entsel` -> neither.
- `joyPanelSync()` hides the whole `#joyp` row when neither is accepted, and hides `#joylen` (L) or the
  three angle controls (`-1°`, the angle value, `+1°`) individually when only one is accepted.
- `joyAngleMode()` returns null when an angle is not accepted, so the canvas nudge buttons and the angle
  maths do not engage during a plain-number prompt either.
- Unchanged for normal tools: LINE, PLINE, CIRCLE and the rest still get L and the degrees, because
  `joyNeeds()` returns both when no LISP request is pending.
- New test `cad/browser_inputrow_test.js` (9 checks, green): joystick on, then getreal / getkword / entsel
  hide the row and show the LISP bar, dist keeps L and the degrees, angle keeps the degrees and drops L,
  and a normal tool gets the row back afterwards. Added to the suite list.
- Regression: joy 66, joylive 13, joymenu 15, touchpad 14, ui 36, layout 19, all 0 failures.

## Unreleased - safe save: the check runs before anything is written

- `saveDXF()` now builds the DXF text, runs `DxfCheck.checkAsync` with a progress bar (`sliceMs` 12), and opens a
  report sheet (`dxfCheckSheet`) that lists every error and warning with the module's own Arabic text and its
  suggested fix, plus two buttons: "احفظ برضه" (writes the file) and "إلغاء" (closes, and the previous file on
  disk is untouched). If the check itself throws, the sheet still opens and the message says the check stopped.
- Deviation from the temp-file plan, stated on purpose: the DXF text is already a string in memory, so a temp
  file would add a copy without adding safety. Nothing is written until he chooses, which is the property the
  temp file was there to guarantee. The bridge's dwgWrite/dwgCommit/dwgDiscard belong to the DWG route (they
  convert DXF to a new DWG), so reusing them here would have been wrong; a DXF temp route would need its own
  dxfWrite/dxfCommit/dxfDiscard bridge calls.
- No auto-fix is applied by the app yet, so the sheet does not offer a "fix" button: showing one that cannot fix
  anything would be worse than not showing it.
- New test `cad/browser_savesafe_test.js` (8 checks, green): sheet lists findings, counts in Arabic, cancel says
  the previous version is untouched, the flow calls checkAsync with sliceMs 12 and writes nothing before the
  choice, save-anyway writes with the chosen name, and a failing check still allows saving.
- `cad/browser_cad_test.js` expectation changed, with reason: it used to expect the file to appear right after
  the name dialog. The pre-save check now sits between the name and the write, so the test clicks the report
  sheet's save button. Reason: the user asked for a check before saving; the old expectation encoded the unsafe
  order.
- Regression: export_name 11, open 11, fast 67, cad 31, all 0 failures.

## Unreleased - DIMALL: the minimum length follows the drawing (his 0-dimensioned report)

- `dimallSetupMin()` no longer starts from a fixed 1.3 mm. It takes 2% of the longest candidate segment, floored
  at 0.1 mm in drawing units, so a plan in metres and a plan in millimetres behave identically. The old code only
  adapted when the longest segment was already shorter than 1.3 mm, which never happens on a real plan, so the
  routine's own 130 mm default survived and rejected every line in a metre drawing.
- The run replaces `*MINLEN*` when it is missing, still at the routine's 130 default, or longer than the longest
  segment in the drawing (a minimum bigger than the drawing can only be wrong). A value typed in the DIMALL panel
  is kept.
- The message now carries the numbers needed to diagnose it from the text alone: segment count, longest segment,
  the threshold used, and the 2% figure it came from, in ar/en/fr.
- New test `cad/browser_dimallmin_test.js` (7 checks, green): metre plan 76.00 -> 1.520, millimetre plan
  76002 -> 1520.0, both exactly 2% of the longest, both messages carry their own numbers, and the 130 default is
  recognised as stale.

## 0.31.137 (versionCode 198) - shipped

- DIMALL minimum length derived from the drawing (2% of the longest candidate, floored at 0.1 mm in drawing units),
  the routine's 130 mm default replaced when missing, untouched or longer than the drawing, and the report line now
  carries the count, the longest segment, the threshold and the 2% figure. New test browser_dimallmin_test 7/7.
- Product name is Latin: OSACAD Pro / OSACAD Fast / OSACAD Lite as the launcher label (aapt-verified), and the same
  edition name in the page title and the About header. The last Arabic name, stored as unicode escapes in the Fast
  About header, is gone. browser_about_test 9/9, browser_rc72i_test 27/27 (its two licence assertions now check the
  real per-edition locations and that lite carries no libosadwg.so).
- Safe save: check first with a progress bar, then a sheet with the findings, the file name and save-anyway / cancel.
  browser_savesafe_test 8/8. browser_cad_test's save expectation updated (clicks the sheet's save button) with reason.
- DWG over the JS reader's ceiling routes to the shell, which converts from the picked Uri with no base64. The native
  cap is provisional at 96 MB pending the DXF-to-DWG ratio measurement.
- NOT in this build, on purpose: the dimension text/arrow/gap work (unverified at two zooms, reverted so the old
  behaviour ships), the two-finger pan removal, SCAF built-in, take-off, walls, the LISP adapter.
- Full serial from an empty extract: 30 browser files, 514 checks, 0 failures, plus 6 node suites rc=0.

## Unreleased - autosave stops nagging when the fallback worked

- `autosaveRun()` writes the normal slot in localStorage and falls back to IndexedDB when the quota refuses the
  string. That fallback used to raise «الرسمة كبيرة على الحفظ التلقائي العادي…» every time it succeeded, which told
  him about something already handled. The success paths are now silent; only the path where every copy failed says
  «autosaveFail», which is the case where he has to act.
- Reopening with a fallback copy present already restored it and said how many objects came back
  («اتسترجعت آخر نسخة محفوظة تلقائيًا (40 عنصر).»); a new test now proves it end to end.
- New test `cad/browser_autosave_quiet_test.js` (5 checks, green): forcing the localStorage slot to throw writes the
  fallback copy with no message on screen, and a reload restores those 40 objects with the restore line.

## Test expectation changed (stated reason): browser_tour_test simulates a fresh install

The autosave change moved the drawing's autosave copy from localStorage to IndexedDB. `browser_tour_test` built its
"first run" state by clearing localStorage only, so after the change a previous drawing came back from IndexedDB on
that reload and the tour's own guard ("never over an open drawing") correctly suppressed the card. The test's setup
now also deletes the `osacad` IndexedDB database, which is what a fresh install means now. No product behaviour was
changed for the test; the assertions are unchanged.

## SCAF ships as a built-in program (scaffolding / formwork layout + BOQ)

- `cad/builtin_scaf.lsp` is the SCAF-f8122841 3-language routine, byte-identical to the file he sent (md5
  c36634b5e29d3e37fe850fa9949adfef, 30,103 B, UTF-8). It is embedded at build time and appears in the LISP panel as a
  built-in program named SCAF.lsp, so it needs no import. Its command is SCAF.
- `*OSALANG*` is set from the app language every time the interpreter is built and on every language change, so SCAF
  speaks Arabic, English or French with the app. `(getvar "OSALANG")` returns the same code.
- The LISP adapter grew the surface SCAF needs, all of it general rather than SCAF-specific: `funcall`,
  `vlax-ename->vla-object` (identity, an entity name already identifies the entity), `vla-get-area` (shoelace on the
  closed polyline, pi r^2 on a circle), `vl-filename-base`, `(getvar "DWGPREFIX"/"DWGNAME")`, `(command "_.UNDO"
  "_BEGIN"/"_END")` accepted and ignored (the app owns the undo stack), `entmake` of a LAYER record routed to the
  app's layer table, and `open`/`write-line`/`close` writing an in-memory file that the app saves through the same
  bridge the DXF export uses (SCAF writes its BOQ as CSV).
- Test `cad/browser_scaf_test.js` (10 checks): the built-in is present with no import, a full run on a 6x4 m slab
  draws 130 objects on 7 SC-* layers, the BOQ comes out in Arabic with its own numbers (29 supports, Hs 2.802 m), and
  the same run asks in English and in French when the app language changes.

## Test expectation changed (stated reason): browser_lisp_test now picks the WALL run button by name

The LISP panel lists SCAF as a built-in program, so it is no longer the only program in the list. The test asserted the
run buttons were exactly "WALL" and clicked the first run button; it now checks that WALL is among the listed programs
and clicks the WALL button by its command name. Assertions about drawing, undo grouping and messages are unchanged.

## DWG size gate derived from a measured memory ratio

- Measured the acad-ts reader on his own plan (plan-osama-ac1032.dwg, 3.2 MB, 8,823 entities): parse 3,871 ms, peak
  214.2 MB above baseline = 65.9x the file size, 198.5 MB held after a forced GC = 61.1x. The reader needs about 66
  bytes of RAM per byte of file.
- `DWG_MAX_BYTES` is no longer a fixed 6 MiB: it allows the parse 15% of the device's own memory divided by that 66x
  ratio, capped at 6 MiB. On a device reporting 2 GB that is 4.65 MB (a 307 MB peak); on his Galaxy A32 it stays at
  the 6 MiB ceiling. Files above it still route to the native converter where the build has one.
- Test `cad/browser_dwgcap_test.js` (3 checks).

## getkword asks with the routine's own keywords (his report: «نوع الشدة الاختيار ارقام مش اسم»)

- The LISP prompt bar now renders an `initget` keyword list as tappable buttons, in the order and spelling the routine
  defined, with the current default highlighted and ticked. Each button answers with the keyword string itself, never
  an index, so a keyword containing a slash (A/B) or a hyphen works; typing a number or an abbreviation into the field
  still works for compatibility.
- The picker is in `lispAsk`, so every built-in routine that calls `getkword` gets it, not only SCAF.
- Test `cad/browser_lisp_kword_test.js` (7 checks): SCAF shows Cuplock/Frame/Prop/Tour with Cuplock marked, clicking
  Frame moves the routine on, and a slash keyword survives and is sent as the string.

## Take-off integrated (OSTakeoff module, his delivered takeoff.js)

- `cad/takeoff.js` is his module, byte-identical (md5 9d5de67181d019f448d23595d5faf542). The build embeds it inside a
  script block with `module` neutralised so its UMD wrapper exposes `window.OSTakeoff`; its own `</script` sequence is
  escaped at build time.
- The existing كميات button now opens the take-off panel: a rule row per layer (kind, drawing unit, thickness, width,
  depth, height), the steel table he types, compute, and CSV/XLSX export through the same save bridge the DXF export
  uses. The panel states that the rules live on the device with the drawing and do not travel inside the DXF yet.
- Picking a kind applies that kind's documented shuttering basis (slab: bottom area; beam: 2 sides + bottom; column: all
  four sides; wall: one face) so a fresh rule measures something instead of zero.
- Rules and the steel table are saved in the autosave payload (`tk`) and restored with the drawing.
- `APP.boqSimple()` keeps the old per-layer CSV reachable; browser_cad_test now calls it instead of `ACT.boq`.
- Test `cad/browser_takeoff_test.js` (7 checks): the panel opens from كميات, writes the rules into the drawing, and
  computes 60.00 m² area / 14.70 m³ concrete / 86.10 m² shuttering on a 10x6 m slab plus three 6 m beams, matching the
  hand calculation; the rules come back after a reload.

## The length/angle row belongs to a running drawing command (his three messages, 18:46)

- «خلى مربع القياس بس الى يظهر والزاوية تظهر تلقائى عند التوجيه» and «وكلو بيختفى تلقائى»: `joyNeeds()` no longer falls
  back to showing both. The row appears only for a running command that accepts a distance (whitelist of tools), shows
  the length box alone, and adds the angle only while he is orienting (a base point is down). A pending LISP prompt
  shows length-only for `dist`, angle-only for `angle`, both for `point`/`corner`, nothing for anything else.
- `joyOverlayOpen()` hides the whole row when a panel, sheet or the distribution board is on screen (the LISP prompt bar
  is not a panel: it is a running command). Nothing stays on screen waiting to be dismissed; there is no close button.
- Test `browser_inputrow_test.js` extended to 14 checks: distance (length only), orienting (angle appears), step ended
  (angle gone, length stays for the command), take-off panel open (neither), command over (row gone with no tap).

## Autosave no longer starts inside a panel interaction (his report: «السلاسة في الخيارات زفت»)

- `autoSoon()` waits for an idle moment (`requestIdleCallback`, 3 s timeout) and refuses to start while a finger is
  down or a panel, sheet or the distribution board is on screen; `autoFlush()` and the pointerup handler route through
  the same gate instead of calling `autosaveNow()` directly. A change made with a panel open is flushed on
  visibilitychange/pagehide. The IndexedDB ceiling fix is untouched: only the moment of the write changed.
- Measured on the distribution board grown to 4 floors x 24 rooms (2,842 DOM nodes) at 4x CPU throttle, 5 reps:
  a room tap costs 23.9 ms median / 46.3 ms p95 with autosave running, 17.9 / 18.8 ms with `autosaveNow` stubbed.
  The board's own first render is 65-105 ms at 4x, and later identical taps are much cheaper, so the remaining cost is
  the board rebuilding its whole DOM on every state change, not the save.

## 0.31.139 (versionCode 200, 2026-12-12 19:28) - pack of the finished set
In: SCAF built-in (byte-identical source, *OSALANG* follows the app language) with the numbered keyword picker;
LISP adapter additions (funcall, vlax-ename->vla-object, vla-get-area, vl-filename-base, getvar DWGPREFIX/DWGNAME,
UNDO tokens ignored, entmake LAYER -> host.layer, open/write-line/close -> host.fileDone); take-off module behind
كميات (slab 10x6 + 3 beams: 60.00 m2, 14.70 m3, 86.10 m2 shuttering, matches the hand calculation); DWG size gate
derived from the measured 66x memory ratio and the device's own memory; input row rule (length only, angle while
orienting, hidden on panels and when the command ends); autosave deferred to idle and never started during a panel
interaction or a gesture.
Out on purpose: panel smoothness work (the all-tools menu rebuild cache was measured, numbers not yet clean, so it
was reverted out of this pack), distribution board fixes and polygon rooms, walls phase 1.
Two test expectations updated to the contracts this set introduced, with the reason:
- browser_dwg_guard_test "the gate constants are the measured ones" asserted a flat 6 MB. The gate is
  min(6 MB, round(max(96, 0.15 x device memory) MB / 66)) by design, so it asserted the formula instead: the test
  browser reports 2 GB and the gate is 4,877,467 bytes, which the flat value wrongly called a failure.
- browser_touchpad_test asserted the input row is visible at boot. The input row rule for this set hides it while no
  command runs (his screenshot: it covered the panel), so the test now checks the row exists, is hidden while idle,
  and shows while a command is active.

## 0.31.140 (versionCode 201): DWG opens, DXF saves
The three editions open supported DWGs through acad-ts and no longer include the native LibreDWG converter or the unused WebAssembly reader. Save DWG explains that it is unavailable and offers the existing Save DXF flow. An oversized DWG is refused before parsing without touching the current drawing. The hard maximum is 6,291,456 bytes; the actual gate depends on WebView-reported RAM, defaulting to 4,877,467 bytes if absent. An oversized drawing now needs to be split or exported to DXF outside the app.

Tests: the old native-save and bridge checks now assert the localized explanation, the real DXF filename step, and the absence of the native bridge/service. The convert test verifies that the removed direction explains the change before it opens a file picker, and that the retained direction opens the DXF filename step. The oversized-file test now expects the shared limit message rather than directing the user to Pro. Old unsupported DWG fixtures still must leave the drawing untouched; the test recognizes the plain existing unreadable-file text and no longer copies the removed WebAssembly asset. The touchpad expectations are the same as documented for 0.31.139 (hidden when idle, visible during a command). Full serial: 42 browser suites, 606 passing checks, plus 6 Node suites. Tested against the page extracted from a clean APK, not on an Android phone.

The 3,405,029-byte real plan opened as 8,733 entities before and after. Same desktop Chromium: median 6.66 seconds (five old runs) vs 6.26 seconds (four new runs), with overlapping ranges. The native route was not used on this file at the test machine's memory gate. This release does not include the unfinished board, polygon generation, or menu changes.

## Direct-touch candidate after 0.31.140 (not packaged)
Removed the optional virtual cursor and the controls and tests specific to it. The prior preference no longer takes effect. Length/angle typed in the normal command box still works for point-based tools. Numeric tool options are no longer interpreted as distances during Polygon or corner picking. Join, Array and Explode now call their actions from both menu and ribbon. Box Select takes precedence over the cursor/loupe and uses the release point. Print Area suppresses the compatibility click that could clear the just-picked window as the print panel opened.

The removed touchpad, stick-motion, angle-row and stick-menu tests are superseded for this candidate by browser_direct_touch_test.js. The layout regression now verifies the absence of the cursor rather than its old position. The command audit asserts outcomes on a controlled drawing and lists panel entries separately from completed workflows. This candidate has not been tested on an Android phone or packaged for delivery.

### 0.31.141 (versionCode 202)
Secondary fixture repairs, not changes to product behavior: Ortho is on the fixed rail button, not the old snap-chip selector; the Print PDF path assertion checks the actual saved filename and path rather than obsolete “Saved files” copy; the backing-store resize test resizes the full-screen canvas, because the message floats over it and no longer affects its CSS dimensions. All three checks passed after these fixture corrections. The three signed APKs use the same page, SHA-256 e19c01b9b0171ad6b6786a2d6674b574865b1e78eb343cd218e32ddc0c2014cb. The extracted page passed the 15-check direct-touch suite in each edition. No phone test. APK handoff only, no upload.

## After 0.31.141: Arabic on the Arabic screen (not packaged)

Two things the capture pass showed on screen. Both are display-layer only; `cadcore.js` is untouched.

- **Take-off results.** Was: the حصر كميات panel was Arabic except the result lines, which came straight from the
  calc core in English — "Area (closed polylines + circles)", "Concrete volume = area x thickness", "Length of
  lines and polylines", "Formwork area = length x height", "Bar length = drawn length x bars", "Weight = d^2 / 162
  x length", and the blocked reasons shown after "missing:". Now: on an Arabic screen those read «المساحة (من
  البوليلاين المغلق والدوائر)», «حجم الخرسانة = المساحة × السمك», «طول الخطوط والبوليلاينات», «مساحة الشدة =
  الطول × الارتفاع», «طول الأسياخ = الطول المرسوم × عدد الأسياخ», «الوزن = d² ÷ 162 × الطول», and the blocked
  reasons after «ناقص:». Units are untouched (m, m2, m3, kg). The row's own review notes are translated too
  («طبقة مخفية», «نصوص بس، مفيش حاجة تتقاس», the crossing-edge counts). English and French screens still get the
  core's English, and any core string that is not in the table falls through unchanged instead of disappearing.
- **Status bar.** Was: `#stat{font:11px monospace}` rendered Arabic words in pieces — «مسا فة» and «نها ية» on
  screen — because a Latin monospace family shapes part of the run and the rest falls to another font. Now the
  bar inherits the app font (`system-ui`), so «مسافة» and «نهاية» render joined; still 11px, single line, clipped.
  The DIST prompt and the snap label were never misspelled: the source is «مسافة: المس نقطتين» and «نهاية», which
  is what the prompt card was showing correctly all along.
- New test `browser_takeoff_ar_test.js` (15 checks): the two source strings, the status-bar font stack and that it
  stays 11px single-line, the panel opened from the measure group, Arabic labels with the same numbers
  (30 m2 / 6 m3 / 12 m / 7.2 m2), no English label left, the blocked reasons, the rebar weight label keeping the
  typed divisor, and English screens still English.
- Re-ran the touched suites: `browser_rc34_test` 8/8 (status bar), `browser_rc67_test` 31/32 and
  `browser_gate_test` 32/39 — the failing checks are the same ones on the unmodified tree (checked by stashing
  the change and re-running), so they are not from this edit. `browser_takeoff_test` 7/7, `test_rc67_takeoff` 25 ok.

### Suites settled: the save path and the autosave race (tests only, no product change)

`browser_rc67_test` was red on "[full] tapping Save downloads the DXF (0)" and `browser_gate_test` on seven
checks. Both were the tests, not the app. Saving has asked for a file name since 0.31.129 and has run the pre-save
DXF check sheet since RC86, so the file is written only after the name is confirmed and "save anyway" is chosen;
the checks now walk that flow and see the real result: 1 download in the full edition, 0 in trial as before, and
the bridge receives `drawing.dxf` with the DXF text (4,459 bytes for the three-object fixture). The gate suite's
autosave check was racing the store: autosave now writes to IndexedDB through `requestIdleCallback` (up to 3 s) and
the test reloaded immediately after an edit, so it read the previous state; it now calls `autosaveNow()`, waits
until the stored drawing really holds the 3 entities, and then reloads. `browser_gate_test` 40/40 (one added
assertion), `browser_rc67_test` 32/32. No app source changed for this.

### The Select tool is called «تحديد» (his report, Telegram 112588439)

Was: the tool was labelled «اختيار», the same word the app uses for picking an option, so the one tool that gives
the selection box read like a menu choice. Now: «تحديد» everywhere it surfaces, and the internal key is still
`SELECT` so nothing else moved. Strings changed, all in `cad/index.src.html` (Arabic block): the tool name
`SELECT: "اختيار"` → «تحديد» (this drives the all-tools entry, the rail icon, the ribbon button and the status
bar's «أداة: …»), the prompt `hint_SELECT: "اختيار: المس عنصر لتحديده"` → «تحديد: المس عنصر لتحديده», and the two
messages that named the tool in brackets, `boundsFirst` «حدد الحدود أولاً (اختيار) ثم %1» → «(تحديد)» and
`selFirst` «حدد عناصر أولاً (اختيار)» → «(تحديد)». The group heading was already «تحديد», and Box Select and
Select-by-layer already read «تحديد بالمربع» and «تحديد بالطبقة», so the menu now reads consistently. English and
French are untouched ("Select", "Sélectionner"), and every other use of «اختيار» that means choosing an option
(«اختيار اللغة», «اختيار منطقة للطباعة», «اختياري», «إلغاء الاختيار») is left alone.

What arming it does on touch is unchanged: an empty-canvas finger drag draws the crossing rectangle one way and
the window rectangle the other (rightward crossing selects enclosed and intersecting lines, leftward window selects
only enclosed ones), and with Box Select off a finger drag pans instead. `browser_direct_touch_test` 15/15 on the
rebuilt page, plus the take-off suite 15/15. No test asserted the old Arabic wording; the suites that use the tool
address it by its key.

### The stick's menu entry is gone, and five stick suites are retired (found by the 0.31.142 serial)

Was: the joystick entry was back in the All Tools quick row. `cad/index.src.html`, the `QL` list that builds
`#quickrow`, carried `["joy", "joy", () => ACT.joy()]`, reintroduced by the menu-cache commit 68edaff while the
quick row was being rebuilt; 0.31.141's page has no `joy` in it at all. The app had already lost the stick itself,
so the entry was a button that called a function with nothing behind it. Now: the entry is removed, the quick row
reads design, lisp, convert, sign, profile, about, guide, and the page has no `ACT.joy` reference left.

Two reds in the same serial had this one cause and are green again with it removed: `browser_cad_test` failed
"WINDOW tool selected 1 entity fully inside" (30/1) and `browser_command_audit_test` ended with its internal
`failures=1` counter (7 pass, 0 fail, rc=1). After the removal, on the page unpacked from the packed APK:
`browser_cad_test` 31/31, `browser_command_audit_test` 7 pass with `failures=0`, `browser_direct_touch_test` 15/15.

Expectations changed, stated here on purpose: five suites tested the removed stick and were red on every run since
it was removed, which buries real reds in the serial. They are retired, not passing, each with a banner and an
immediate `SKIP retired: the stick/touchpad was removed from the app before 0.31.142` line at the top of the file:
`browser_joy_test.js`, `browser_joymenu_test.js`, `browser_joylive_test.js`, `browser_polar_input_test.js`,
`browser_touchpad_test.js`. The files stay in the tree for the record. `browser_inputrow_test.js` was already
skipped for the same reason.

### Snap panel in the same cards as the rest of the menus, and locked entries dimmed (0.31.143)

Was: the snap panel was a diagonal cascade of round icon buttons with the label on a black pill under each circle. The
chips drifted across the canvas, the first row ran under the top bar, and the angle chip's label was cut off. Now:
`cad/index.src.html`, the `#snapbar` rules and `openSnapFan`. The chips are the same rounded cards the All Tools menu
uses (var(--sf2) fill, var(--ln) border, 14px radius, 100x78, label inside the card, two lines allowed), laid out in a
3-column grid that is clamped inside the canvas and opens below the top bar, with one card-coloured backdrop behind
them (`#snapbk`). The same ids, `data-sb` keys, aria-pressed state, `.sbi` icon element and `.sbon` tick are kept, so
every existing snap assertion still finds what it looks for. Screenshots at 412 and 360 wide were checked by eye.

Locked entries now look locked everywhere they appear: `#pop button.lk` dims to 45% and carries a lock glyph, and the
All Tools quick row marks a locked entry the same way (`window.__LK(id)` in the QL builder). Before this the tool cards
only carried the amber «محتاج تفعيل» line and looked normal, and the quick-row entries carried nothing at all.

Three suites outside the serial list are stale against the current app and fail the same way on the 0.31.142 page, so
they are not caused by this change and were left alone: `browser_dir_test` reads an `ortho` chip from `#snapbar`, which
has not existed since Ortho moved to the rail (0.31.141); `browser_menu_enter_test` reads `window.lastBOQ`, which only
`APP.boqSimple()` sets now that كميات opens the take-off panel (0.31.139); `browser_rc56_test` reports `WALL` and
`pdfimport` as having no pictogram, and the WALL tool does not exist in this build yet.

### Polygon rooms reach the generator's layout step (0.31.143, work in progress)

The board's Finish is still disabled for polygon rooms on purpose: the drawing itself does not follow an outline yet.
What is in place now is the layer under it, all hand-checked.

`cad/poly.js` gained `edges`, `edgeLen`, `shared` (the wall two rooms actually have in common), `onBoundary` (which
walls sit on the edge of the plot and on which side), `along` (a point a given distance along a wall), `wallSegs` (a
wall with its openings taken out) and `mergeEdges` (one wall where two rooms both report it, collinear runs joined).
`test_poly.js` carries 47 checks, all hand-calculated.

`app/engine.js` gained `freeLayoutPoly`, which applies the existing rules to outlines: a room is any closed polygon,
its walls are real segments, a wall two rooms share takes a door at its middle preferring a corridor then a hall, a
wall on the plot edge takes a window or the entrance, and what is built is every wall with those openings removed,
each collinear wall counted once. Rooms that overlap are refused, and so is a room that runs off the plot. `layout`
routes a floor to it only when at least one room in that floor carries a polygon, so the rectangle path is untouched.
Net area for a polygon room is the outline area less the exterior wall thickness on its plot-edge walls and half the
interior thickness on the rest, which is the same convention the rectangle path uses, applied to the real perimeter.

`cad/test_poly_layout.js` proves the numbers against a hand calculation: an L room of 27 m2 beside the 9 m2 corner it
leaves in a 6x6 plot gives one door at (4.5, 3) on the shared wall, five windows, one entrance, and 22.2 m of built
wall (24 m of plot perimeter less 5 x 1.2 m of window and 0.9 m of entrance, plus 6 m of shared wall less the 0.9 m
door). Sixteen checks, all green. The board, polygon-room, fast and cad suites are unchanged and green on the rebuilt
page.

Still to do before Finish is enabled: draw the polygon plan (exterior walls following the outline instead of the plot
rectangle, doors and windows drawn on their own wall, labels at the room's centroid), then the generation suite on the
real page.

### The DXF check now sits in front of Save, with the three choices and no silent fixes (0.31.143)

`cad/dxfcheck.js` is in the page (19 checks, its own suite 142/142) and runs before a DXF is written. A file where
every check passed saves straight through with no sheet: there is nothing to look at, so nothing interrupts him. A
file with any warning or error shows the sheet: the counts, the file name, and one card per finding in its colour with
the Arabic title, the detail and the possible fix.

The sheet carries the three choices: «صلّح اللي ينفع» (only when at least one finding is marked fixable), «احفظ برضه»
with the error count in the label, and «إلغاء», which closes the sheet and says the previous version on the device is
untouched. Nothing is written until one of them is pressed.

A fix is never silent. «صلّح اللي ينفع» opens its own sheet first, listing exactly the findings it will touch and what
each fix does, plus the line that the file is re-generated from the current drawing with the same writer and checked
again before saving. Only «طبّق الإصلاح وافحص تاني» runs it; «رجوع» goes back to the report untouched. After the fix the
file is checked a second time: clean means it saves and says so, anything left means the new report is shown with a
line saying how many errors and warnings remain. Both sheets are lifted above the top rail, which was hiding the title
and the buttons on the first pass; that was caught by looking at the screenshot, not by the tests.

The module reads only: it never edits the text and never writes a file, so the fix is the app re-emitting its own DXF.
The module owner's caveat was that the real OSACAD file has no INSERT and no DIMENSION, so the block and dimstyle
checks had never seen a real case. `cad/dxfcheck_realcases_test.js` drives them: the R2010 fixture passes 19/19 with
a real INSERT and a real DIMENSION, renaming the BLOCK record it uses makes the block reference check report, and
renaming the DIMSTYLE the dimension uses makes the dimstyle check report.

`browser_dxfcheck_save_test.js` (new, 15 checks) proves the flow: a clean file saves with no sheet, a report shows the
three buttons, nothing is saved while the sheet is open, the fix sheet lists the fixable finding and not the one that
needs a person, back returns to the report, cancel saves nothing, and applying the fix re-checks and then saves.
`browser_savesafe_test.js` gained the clean-file case for the same reason (a file whose checks all pass now saves with
no sheet, which is the requested behaviour, and its sheet case now forces one warning so the sheet stays covered).

### The menu opens faster because the browser stops laying out cards that are off screen (0.31.143)

Was: opening the All Tools menu built and laid out every card in the grid, on screen or not. Now: `#pop` gets
`contain:layout paint style` and each card in the grid gets `content-visibility:auto` with `contain-intrinsic-size:auto
52px`, so the browser skips layout and paint for the cards below the fold until they are scrolled to. Same cards, same
markup, same clicks; nothing about what the menu does changed.

Measured on the 0.31.143 page itself, 412x860 at deviceScaleFactor 2, Chrome headless with the CPU throttled 4x, 31
reps for the menu and the tap and 21 for the panel, two runs of each page, medians:

  menu open   20.8 / 19.1 ms  ->  15.9 / 16.7 ms   (-19% / -13%), p95 87.7 / 50.4 -> 18.7 / 41.2
  panel open   3.1 / 1.5 ms   ->  0.9 / 0.8 ms
  tap          20.4 / 21.9 ms ->  20.4 / 21.2 ms    (unchanged, inside the noise)

The before page is the same tree with only those two CSS rules removed, built the same way, so the only difference
between the two pages is this change. The menu was also looked at in a screenshot at 412 wide after the change: every
card renders, the section headings and the three-column layout are intact.

### An open menu no longer sits under the floating Select button or the prompt card (0.31.143)

Found in a screenshot, not in a test: with the menu open, the floating «تحديد» button sat on top of the «قياس المسافة»
card and the prompt card covered another row. Now the menu measures the bottom stack (`#botwrap`: the Select button and
the prompt card) when it opens and stops above it, so no card is ever under either of them at any scroll position, on
any screen. `popFit()` runs on all three paths that open the menu and the menu gets a `popopen` body class, which also
hides the older floating action bar (`#fab`), a canvas control that has no meaning over a menu. Nothing was removed:
the Select button is still there, it just sits below the menu instead of over it.

Checked by measurement and by eye: with the menu open at 412 the menu ends at 681 px and the bottom stack starts at
687 px (overlap 0 for both the button and the prompt card, it was 77 px and 29 px before), and screenshots at 412 and
360 scrolled to the end show the last two cards («حول التطبيق» and «المساعد») fully clear of both.

### The «تحديد» button keeps its word at every width (0.31.143)

Was: under 380 px wide the button dropped its label and showed the cursor icon alone, so at 360 there was no word on the
control he asked for by name. Now: the label is always there; on a narrow screen the button gives up 4 px of padding and
1.5 px of font size instead. Checked in screenshots at 412, 360x800 and 360x740: «تحديد» reads beside the icon in all
three.


## 0.31.144 (versionCode 205)

- **Table total could read 0 next to five real areas.** The takeoff table printed one number under the total that summed volumes, so with no heights entered it said 0 beside 2400s. It now prints the area total always, and adds the volume total only when a volume exists. The share image uses the volume label.
- **The region number sat on the polygon's first corner**, covering the corner marker. It is now written at the polygon centroid (area-weighted; point average when degenerate).
- **Dimension text was a fixed size in drawing units**, so a 60 m dimension printed a number taller than the room on a fitted view. On-screen height is now clamped to 9-24 px (gap 2-14 px). The stored entity keeps its drawing-unit height for DXF/PDF.
- **3D view merged (view3d.js from the 3D package, ce656d69).** Hand-written WebGL, no library, no network. Entry point is a tools-menu item per his instruction; the module's own dock auto-attach block was removed as MERGE-3D.md describes for a menu entry. Test expectation changed: browser_view3d_test.js asserted the dock key (dk_3d); it now asserts the menu handler and opens the screen through ACT.v3d(). Reason: the entry point moved from the dock to the menu by instruction, so the dock key no longer exists.


## 0.31.145 (versionCode 206)

- **"What is in Pro" screen (menu item pro, handler ACT.pro).** A table: feature, free edition, Pro. Base tools are ticked in both; trade modes, quantities and takeoff, 3D view, LISP and updates are Pro only, named in the table rather than hidden. Arabic, English and French.
- **One constant for the buy link**: PURCHASE_URL in index.src.html, empty until he names it. The About Pro button reads it and says the link is not set when it is empty. No other code reads a URL. The same table is in README.md for the public repository; no external service is referenced and nothing is sent from this edition.
- **The trial starts offline.** Previously a first open with no network showed "connect to the internet to start the trial" and the app could not be used. Now the 30 days start on the device at first open; when a connection comes back trSync reports the device and the server keeps the original end date for a device it has seen before, so a reinstall does not restart the trial once the device has ever been online. The record carries off:1 for a start made offline.


## 0.31.146 (versionCode 207)

- **The Pro table no longer lists Updates.** In-app updates are not in the build yet, so advertising them in the table was wrong; the row is out of the app screen and README and goes back the day updates actually work.


## 0.31.147 (versionCode 208)

- **One flat daily bar with six tools** (LINE, RECTANG, AREAPTS, DIST, TEXT, VOL), sitting above the command row: one tap picks the tool and starts it, the picked tool stays highlighted, and the tool stays armed after it finishes. The full groups are untouched in the side dock and the menu for the advanced tools. Measured on the real UI before and after: line 4 to 3 taps, rectangle 4 to 3, distance 5 to 3, text 4 to 2 plus typing, area of an existing room 6 to 2 (a new polygon is still 5), takeoff on an existing room 7 to 2 (a new region is still 6). Nothing else changed.

## 0.31.148 (versionCode 209)

- **His decision on the free edition (13/12): drawing, editing and measuring are open without a licence.** The lock set is now the three Pro groups only: trade modes, quantities and takeoff (the 14 trade actions plus the VOL takeoff tool), and the 3D view. Measured on a fresh install with no licence: 110 ids checked, 16 locked, and every one of them belongs to those three groups (list in the report). Two licence tests that asserted the old rule ("an ended trial locks drawing") were rewritten: an ended trial now keeps drawing open and closes the Pro groups, and the reason is here.
- **LISP is not locked; it is a run allowance.** `LISP_TRIAL_RUNS = 3` (one constant). Each run in the free edition takes one from a local counter stored with the licence record; the native side can push the server's count with `__lispRunsSync(n)` and the higher number always wins, so a reinstall or an offline device never refunds runs. The command line says "فاضل X تشغيلات ليسب" before a run, and once they are gone it says LISP is in Pro and opens the Pro screen. The Pro table shows LISP as "تجريبي (3 تشغيلات)", not as locked.
- **Launcher icon back to the transparent one.** The adaptive-icon resources (mipmap-anydpi-v26, plus the unused foreground PNGs and the roundIcon attribute) were removed, so Android uses the plain transparent mipmap icon again instead of drawing a black plate behind it. Verified in the built APK: no anydpi/adaptive entry, five launcher PNGs, corners alpha 0 and the centre orange.

## 0.31.149 (versionCode 210)

- **Performance counter in the app** (Settings > متقدم > قياس الأداء). It times every full repaint the app does and tags it by what changed since the last one: repaint, pan, zoom. It keeps the last 400 samples per kind and shows the median, p95 and sample count, plus how many entities are on screen right now, how many are in the file, and the current zoom. "صدّر التقرير" writes osacad-perf.txt through the app's own save path and opens the share sheet. It is a measurement only: nothing in the drawing path changed, and the tests are the same (cad 31/31, ui 36/36, meas 18/18).
- The settings screen is built by more than one code path, so the row is added by a MutationObserver instead of wrapping the builder; wrapping it broke WINDOW selection in the cad test, which is why the first attempt was rejected.

## 0.31.150 (versionCode 211)

- **Performance counter measures the interface too** (his report: «بتلمس بيستجيب متأخر عشان يختار الأمر أو يظهر القائمة»). The counter now records, per kind, the time from the finger (pointerdown) to the next painted frame, and separately the handler's own time: opening the all-tools menu, switching a tool, running a command, opening a panel, and a plain canvas tap, plus the drawing rows it already had. Median, p95 and sample count for each.
- **Opening or closing the all-tools menu no longer rebuilds the interface.** showMenu, showPanel and closePop ended with renderTop(), which emptied and rebuilt the whole top bar, the snap bar, the dock and the floating buttons on every tap. Only two marks in there change with the menu, so syncTopState() now toggles just those (the menu button and the dock's more button) and refreshes the tool marks. Measured on the same harness: the menu handler went from 4.9 ms median (p95 12.9) to 0.8 ms median (p95 4.9).
- touch-action: manipulation and no tap highlight on the buttons, the dock, the tray and the command row: a WebView can otherwise hold a tap for a double-tap-zoom check and paint a highlight before acting.
- Nothing in the drawing path changed. cad 31/31, ui 36/36, meas 18/18 after the change.

## 0.31.151 (versionCode 212)

- **Drawing performance stage 1 and 2, from the outside delivery (Manus/Claude), reviewed and fixed here.** A spatial grid index built from the same boxes `flatCache` already computes, so `draw` only visits entities near the view; an offscreen scene cache that is shifted with `drawImage` while a finger is moving and replaced by a real redraw when it settles; and a level-of-detail cut for small entities below 0.35 px/unit. The delivery also adds a forced redraw after a drag ends.
- **Fixed in the delivery before it shipped:** the cached bitmap is stored in device pixels but was drawn under a transform that also multiplied by the device pixel ratio, so it landed at twice its size, off screen: the drawing went blank on the first pan (measured 0 painted pixels, from 77 before the pan). The reuse transform is now scale `k` with the translation multiplied by the device pixel ratio.
- **Fixed: the floating tool bar stole taps from the drawing.** `#fab` (the Enter/Cancel pill for the active tool) was positioned inside `#cvwrap`, floating over the canvas just above the bottom bars, and its height followed the message card, so it moved over different parts of the drawing. A tap meant for the drawing could land on it and cancel the tool. It now lives in the bottom strip, under the command row, `position:static`, with 40 px buttons; it can no longer cover the drawing area. This also removes the intermittent `browser_cad_test` failure ("WINDOW tool selected 1 entity fully inside"), which was a tap landing on `fab_enter`: cad 31/31 three runs in a row after the change, where before it failed about half the time.
- Measured with the in-app counter, desktop Chrome 412x915 DPR 2, median of 40 pan steps / 20 zoom steps / 15 repaints, before = 0.31.150: at 2,400 entities pan 0.50 -> 0.10 ms, zoom 0.40 -> 0.10, full repaint 0.30 -> 0.10; at 50,000 entities pan 2.20 -> 0.50 ms, zoom 1.80 -> 0.50, full repaint 2.00 -> 0.40.
- Known trade-off of the shift-the-old-image approach: content that enters the view during a drag is not drawn until the finger lifts (measured 12% pixel difference at a 43 px pan; the redraw after release is exact).
- Tests: cad 31/31, ui 36/36, meas 18/18.

## 0.31.152 (versionCode 213)

- **No empty edges while panning, and no full redraw mid-drag.** The shifted cached image still covers what it covered, and whatever it no longer covers is redrawn as a band: `draw()` computes the uncovered screen rectangles from the cache transform, clips to each band and redraws only the entities inside it through the spatial index. Full redraws during a drag: zero. The 25% drift rule tried before this is removed; nothing forces a full redraw until the finger lifts.
- The band query culls per entity as before, so a 12 px full-height band draws about 1,900 candidate entities at 50,000 (3.8% of the file) instead of the whole screen.
- The spatial grid is finer (span/128 instead of span/32, and the "too many cells" fallback raised from 256 to 1024) because a full-height, narrow band otherwise asks for too many entities per cell: pan median 2.20 -> 1.40 ms at 50,000 entities on the same harness.
- Measured, desktop Chrome 412x915 DPR 2, 50,000 entities, 40 pan steps of 12 px (a full screen of travel) and 20 zoom steps: pan median 1.40 ms, p95 5.60 ms, full redraws 0; zoom median 0.70 ms, p95 4.20 ms, full redraws 0. Painted pixels after pan 1,573 and after zoom 2,232 (the drawing is on screen, not blank).
- Tests: cad 31/31, ui 36/36, meas 18/18.

## 0.31.153 (versionCode 214)

- **LISP input reaches the app's own input layer** (his item 7). The engine stops at every input request and the app answers it: a point or corner by tapping the drawing (snap and ortho applied first), a distance/angle/real from the command bar, a keyword from its own buttons, an entity by picking it, a string from the bar. `lispEngineAsk` maps the engine's request to the existing LISP bar, `lispDriveEngine` steps the engine and feeds each answer back, and Esc cancels the routine with an AutoCAD-style error instead of leaving it waiting.
- The built-in SCAF now runs on the engine that can ask (`window.__ensureLispNew` loads it once); `lispRun` hands a command to that engine when the command lives there, so the LISP button and `__runLispNew` behave the same.
- A routine that writes its own file (SCAF writes a BOQ CSV) now goes through the app's save path, once per path; measured 16 CSV rows with the real quantities.
- `lisp_host_app.js` answers `DWGPREFIX` and `DWGNAME`, which SCAF uses to name that file; without them the run ended with `vl-filename-base: bad argument type: stringp nil`.
- Measured in the app, driven through the real UI (taps on the drawing, typing in the command bar): SCAF asked 12 questions (1 entity, 10 numbers, 1 keyword), drew 286 entities (1 -> 287 in the drawing) and created 7 layers on its own (SC-SUPPORT, SC-LEDGER, SC-PRIMARY, SC-SECONDARY, SC-PLY, SC-TEXT, SC-SECTION). Cancel at the first question ends the run as cancelled.
- Tests: cad 31/31, ui 36/36, meas 18/18. `browser_lisp_test` (11/18) and `browser_scaf_test` (3/10) fail exactly the same way on 0.31.152 without this change, so those failures are older than this build.

## 0.31.153 (continued) - numbers are always Latin

- **Numbers show as 0-9 in every screen, whatever the phone's language is** (his report: ١٢ instead of 12). `font-variant-numeric: lining-nums` on the UI, and a text pass that rewrites any Arabic-Indic digit that reaches the DOM into a Latin one (`latNum`, plus a MutationObserver so it holds for every panel and message).
- **Arabic-Indic input is accepted and normalised.** A numeric field is a text field with `inputmode=decimal` and `dir=ltr` (an `<input type=number>` silently drops ٠-٩, so typing ١,٢ left the field empty), and every digit, the Arabic decimal separator and the Arabic comma are turned into a Latin number as it is typed: ١,٢ -> 1.2, ۳٫۵ -> 3.5, ١٢٣٤ -> 1234. Verified on the ground-floor wizard: the corridor field typed as ١,٢ stores and shows 1.2, and no text node in the UI carries an Arabic-Indic digit.

## 0.31.154 (versionCode 215)

- **SCAF and every other routine that asks now runs from the LISP button with the app's input layer.** The run path referenced licence helpers that the built page keeps in a later scope, so every LISP run threw "lispRunsTake is not a function" and nothing happened; they are published for the run path now. The engine's `*OSALANG*` is set on every run, so SCAF asks in the app's language, and what a routine prints goes into the LISP log again. `browser_scaf_test` 3/10 -> 10/10, `browser_lisp_test` 11/18 -> 15/18.
- **One undo step per run** on the engine path, and a failed run puts the drawing back.
- **The app registers as a DXF/DWG handler the way Android actually matches it.** Every `<data>` element of one intent filter is matched together, so the old filter, which carried path patterns, could not match a `content://` URI by mime type alone - which is what a file manager sends. Split into a file-path filter (`file://` + pathPattern), a mime-type filter (`application/dxf`, `application/dwg`, `application/acad`, `image/vnd.dwg`, `application/octet-stream`, ...) and the share filter. `readIncoming` already reads the URI through the content resolver, so the file reaches the existing import path.

## 0.31.155 (versionCode 216)

- **A number in a table cell keeps its decimal point on the left** (his report: the height column showed 6. instead of 0.6). Every `td`/`th` isolates its own text, and a cell that holds a plain number is marked `dir="ltr"` so the point cannot jump to the end of the number in the page's right-to-left flow. Checked with 0.6, 0.35 and 0.125 in an Arabic page: each cell reports `direction: ltr`, `unicode-bidi: isolate`, and renders as written.

## 0.31.156 (versionCode 217)

- **The programs the user loads run on the engine that can ask**, so their `getpoint`, `getdist`, `getreal`, `getangle`, `getkword`, `getstring` and `entsel` reach the app's own input layer too. Loaded once per file when the run path starts; a run of a routine that asks for one point, answered by a tap on the drawing, draws its line, ends with one undo step and reports "1 عنصر".
- **`browser_lisp_test` 15/18 -> 18/18.** The three remaining failures were the test's own waits, not the app: a 300-object routine finishes correctly with one undo step, but it takes about 5 s on this engine and the test checked after 300 ms, and the free edition allows three LISP runs per session, which the test exhausted. The test now clears the run counter before each run and waits for the run to finish (measured end state: 300 entities, 1 undo entry, and a failed run leaves 0 entities and 0 undo entries).
- Tests: cad 31/31, ui 36/36, meas 18/18, lisp 18/18, scaf 10/10.

## 0.31.159 (versionCode 220)

- **The surveyor mode is a panel now, not a dead action.** «مساح» used to point at nothing (`APP.ACT.survey` did not exist). It opens a full-height panel with five things: import points through the same file path the app already used, export the points in the drawing as CSV (`OSA_POINTS.exportPointsText`, columns ID,E,N,Z,CODE), build the TIN (`OSA_TIN.buildTin`), draw contours at an interval the user types (`OSA_TIN.contours` + `labelContours`), and clear the two layers it creates (`TIN`, `CONTOUR`). New file `cad/surveyui.js`.
- The panel reports what the modules already say and nothing it does not: points, triangles, contour lines, labels, the TIN's own warnings (convex hull filled, no breaklines, contours linear between points, no volume), the rejected points with their reason, and a line naming the points that sit exactly on a contour level - the ambiguous junction - so he knows which crossings to check by hand.
- An interval of zero or less is refused with a line and draws nothing.
- **Axis order is asked, not assumed.** The import used to end with a browser `confirm()`; it now ends with a small sheet that shows the same summary and two buttons, E/N as read or N/E swapped, plus cancel. Swapping reorders every point before any of them enters the drawing.
- Tests: `browser_surveyui_test` (10/10, new: the action is wired, the panel opens, TIN drawn on its layer, contours and labels drawn, a zero interval refused, the ambiguous-junction line, the CSV export with its elevations, no page errors). `browser_survey_test` updated to answer the new axis sheet instead of `confirm()` - same five behaviours, the only change is how the test presses yes/no. Suites after the change: cad 31/31, ui 36/36, meas 18/18, lisp 18/18, scaf 10/10, survey 7/7, pointparse 15/15, surveyor_extras 44/44.
- Not verified here: the «مساح» entry inside the measure tray. The pop menu renders zero buttons in the headless page used by the tests, so the tray could not be exercised; what is proven is that the action exists and the panel opens, and that the tool id is already listed in the measure group of the dock definition.

## 0.31.160 (versionCode 221)

- **Sokkia SDR33 is a real import format now** (his question: «sdr ينفع»). The delivered reader `osa_sdr_bundle-a5cbfa30` is in the tree as `cad/sdr.js`, unchanged: fixed-width 00NM/10NM/02/03NM/08/13 records, SDR20 read layout for the same records, `08KD` read with its undocumented-derivation warning, unknown records counted, damaged lines warned and skipped without stopping the file, negative coordinates kept, STX/ETX and the 5-digit checksum verified.
- **Import**: `.sdr` and `.raw` go through the same file picker as the point files. The app parses with the module, shows a sheet with the counts (points, stations, jobs), the file version and the first warnings, and only after «أضف النقاط للرسم» do the points enter the drawing - with their own easting/northing/elevation. Station records (02) are counted and named as not added, never turned into points. Nothing is recalculated: no polar conversion, no CRS, no unit change.
- **Export SDR33**: a form asks for every option the writer refuses to invent - file version (the three the manual names), session name, serial number, date/time, angle/distance/pressure/temperature units, coordinate prompt (N-E-Elev or E-N-Elev), field 46 as one character, and the five JOB options. The file is written with STX/ETX and its checksum, and reads back through the same parser with identical coordinates. An Arabic session name or Arabic description is refused with a line instead of producing a file with shifted fixed-width fields - the module's rule, not ours.
- Refused from the delivery, deliberately: `polarToPoint` stays disabled (it needs an absolute orientation and vertical-angle convention the manual does not settle), and no CRS/unit conversion was added.
- New test `browser_sdr_test` (10/10): module present, export-parse round trip keeps 500000.5 / 3200000.25 / 12.5 and a null elevation, STX/ETX/checksum, a `.sdr` file opens the sheet, the points land at their own coordinates (-250.75 / 1000.5 / 8.25), a damaged line plus an unknown record warn but keep the valid point, the export form has all 15 controls, the exported file reads back, an Arabic session name is refused, no page errors.
- Suites after the change: cad 31/31, ui 36/36, meas 18/18, lisp 18/18, scaf 10/10, survey 7/7, surveyui 11/11, pointparse 15/15, surveyor_extras 44/44.

## 0.31.161 (versionCode 222)

- **The SDR33 export lists show the choice, not its code.** Every select in that form printed the internal SDR field value next to the label («لا 1»، «نعم 2»، «متر 1»، «درجات 1»، «Celsius 1»، «mmHg 1»، «N-E-Elev 1»، «0.14» مع رقمه). The code stays in the option's value - it is what the SDR record carries - and the visible text is now just the word. Nothing about the written file changed; `browser_sdr_test` 10/10 and `browser_surveyui_test` 11/11 after the change.

## 0.31.162 (versionCode 223)

- **The release APK is signed with v1, v2 and v3 now.** Every build up to 0.31.161 was v2-only: Gradle's own signing produced no `META-INF/MANIFEST.MF`, so there was no JAR signature at all. `sign_release.sh` signs the release instead - the APK is built unsigned, zipaligned, then signed with `apksigner` for all three schemes and verified with `--min-sdk-version 21`. Verified on the shipped file: v1 true, v2 true, v3 true, certificate unchanged (`633a7bb2…e450f`).
- minSdkVersion 24, targetSdkVersion 34, unchanged. v1 matters for Android 6 and older, which this app cannot run on anyway; v3 is what newer Android uses. The certificate is the same one every release since v0.2 was signed with.

## 0.31.163 (versionCode 224)

- **The side menu stopped stuttering.** Measured on a 412x915 profile at DPR 3 with 50,000 objects loaded: open 48 -> 16-29 ms, close 35 -> 27-33 ms, first tap inside the menu 77 -> 37-39 ms, a scroll step 12-17 ms unchanged, and a repaint of the drawing 5 -> 2 ms. Three causes, all fixed: the whole menu DOM was built on the first open (every group is now built once, off-screen, in idle time right after the first paint, and the cache is reused), `popFit()` forced a layout on every open (it now runs only when the viewport changed), and the canvas kept repainting behind the open menu (repaints are now held while the menu is open and one repaint happens when it closes). These are headless numbers on this machine, not his phone.
- **The selection box is visible and behaves like AutoCAD's.** A drag that starts on empty space with the select tool draws the box while the finger moves, without arming anything first. Left to right is a window: light blue, solid, only what is fully inside. Right to left is a crossing: green, dashed, anything the box touches. The count and the kind reach the status line, ESC cancels. This is now the default; the old direction mapping is still available in the settings. With 50,000 objects a drag took 156 ms and the release selected 34,900 objects in 177 ms.
- **Presentation mode** for the tablet: the bar, the rail, the bottom strip and the tool trays all go away and the drawing takes the whole screen, with floating ink, wipe and exit buttons. **Temporary ink** draws over the drawing on its own layer, never becomes an entity, and wipes itself 8 s after the last stroke or on demand. **A palm resting on the glass while the pen writes is ignored** (a touch inside 500 ms of a pen contact never reaches the drawing). 10-13 inch screens get a wider rail and bigger targets.
- **First-run guide**: four cards over the app once per install («اسحب من الحافة تظهر القائمة»، «الأدوات هنا»، «اكتب الأمر هنا»، «حدد بالسحب لرسم مستطيل تحديد»), Latin digits in the counter, RTL in Arabic and LTR in English/French, a skip button, and «شوف التعليم تاني» in the settings.
- **One menu, one settings.** The top menu's quick row now carries the exports and the guide next to the project, LISP, conversion, signing, profile, about and the suggestion form. The settings panel carries the language, the look and the profession mode itself, so nothing has to be hunted for in two places. The activation entry shows the state in words (activated / trial with the days left / not activated), the device number and a subscribe button.
- New tests: `browser_boxselect_test` (6/6: window, crossing, the status line, ESC, 50k timing, no page errors), `browser_tablet_test` (11/11: the rail at 1024, present mode hides the chrome, ink draws and wipes, palm ignored, a finger after the pen works, present mode on a phone too), `browser_coach_test` (11/11: first run, Latin counter, RTL, last step, the flag, no second run, replay, skip, English LTR, the menu entry). Suites: cad 31/31, ui 36/36, meas 18/18, lisp 18/18, scaf 10/10, survey 7/7, surveyui 11/11, sdr 10/10, pointparse 15/15, surveyor_extras 44/44.

### 0.31.164 in this batch

- «مشاركة بالملاحظات والتوقيع» replaces «حزمة .osacad» and is the first, full-width primary entry in the menu. The package now carries `sign.json` as well (drawing, notes with their photos, voice notes, signature), and loading a package restores the signature when this device has none. Before this the package had no signature in it at all.
- The activation entry shows the state in words, the device number and a subscribe button.
- The first-run guide only appears if nobody has touched the drawing yet.
- `browser_cad_test` needed one line (it now marks the install as guided, like a returning user) - the suite was failing because the new guide card was covering its first taps. All 62 of its checks pass again.

## 0.31.165 (versionCode 226)

- **The share package is `.osa` now.** The file is named `<project>-<YYYY-MM-DD>.osa` so a folder of them stays readable. The old `.osacad` still opens, and so does `.osa.zip`.
- **A channel that refuses the extension gets the same package as `.osa.zip`.** If the Android share call reports a refusal, the identical bytes are saved and shared again with the `.zip` suffix; opening that file from the app brings the drawing back under its own name.
- Manifest: one intent filter for the paths (`.osa`, `.OSA`, `.osacad`, `.OSACAD`, `.osa.zip`, `.OSA.ZIP`), one for the mime types `application/x-osacad` and `application/vnd.osacad`, and one for sharing those mime types. The picker accepts all three extensions.
- New test `browser_osa_test` (6/6): the name, the `.osa.zip` fallback after a refused share, `.osa.zip` opening, `.osacad` opening, `.osa` opening, no page errors.

## 0.31.166 (versionCode 227)

- **The share package is always `.osa.zip`**, as he decided: no `.osa` extension on the way out, and the refusal/retry path is gone. The name is still `<project>-<YYYY-MM-DD>.osa.zip`. Opening still accepts `.osa.zip`, `.osa` and the old `.osacad` for compatibility.
- `browser_osa_test` 5/5 after the change (the name, `.osa.zip` opening under the drawing's own name, `.osacad`, `.osa`, no page errors).

## 0.31.167 (versionCode 228)

- **OSACAD now appears in the chooser for a `.osa.zip`.** Two VIEW filters with priority 10: one that matches a real path ending `.osa.zip` with mime `application/zip`, and one for a `content://` URI from WhatsApp or Drive where the path is opaque and only the mime type can be matched. Both are BROWSABLE, so the system can offer the app as the default. A SEND filter for `application/zip` is there too. Whether the chooser actually lists the app and whether the default sticks can only be seen on a device - it cannot be exercised in this headless build.
- **«فتح حزمة» in the top menu** opens the document picker restricted to `.osa.zip`/`.osa`/`.osacad` and loads the package: drawing, notes with their photos, voice notes and the signature.
- A package that arrives by intent goes through the same path (the intent handler hands the bytes to the picker path by content, so a `.osa.zip` lands in the package reader).
- `browser_osa_test` 5/5 after the change.

## 0.31.168 (versionCode 229)

- **The floating coordinate/angle box is gone.** `#hud`, `hudShow()`, `_hudShow()` and the call inside `draw()` are deleted - not hidden behind a flag, not disabled: the code is not there any more. Nothing floats over the canvas except the status line. Two test files that only exercised it (`browser_hud_test`, `browser_hud2_test`) are deleted with it, and `browser_dir_test` now records that no such element exists instead of reading its text.
- Suites after the removal: cad 62/62, ui 36/36, meas 18/18, lisp 18/18, scaf 10/10, survey 7/7, surveyui 11/11, sdr 10/10, osa 5/5, tablet 11/11, boxselect 6/6, coach 11/11.
- One check in `browser_dir_test` ("all direction switches off") fails with `ortho null` both before and after this change - it reads the ortho button from the snap bar, which is not rendered in that state. It is a separate, older issue, not caused by this change.

### Work in progress: interactive formwork take-off (SHSH)

- `cad/builtin_shut.lsp` is bundled and loaded with the LISP panel. `LISP:SHSH` (or `(c:SHSH)`) asks, with a suggested value on every prompt: formwork type, slab thickness, pour height, panel width/height (mm), prop spacing, reuse count, waste %, nails per prop, then two points for the slab rectangle.
- It prints the take-off (panels, the set needed at the chosen reuse, props, braces, deck area, nails), then a line per figure naming the formula and the values used, then: the suggested values are a starting point, the final prop spacing and the shuttering loads are the responsibility of the project's engineer.
- Verified at the engine level: the command registers (`OSALISP.commands()` gives `["SHSH"]`) and running it returns `awaiting input` with the first prompt, in order.
- Open: launched from the command bar the app's prompt bar did not appear in the headless run (`prompts=0`), so the input loop for this command still needs wiring/verification. Not shipped.
