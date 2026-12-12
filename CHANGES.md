# Changes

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
