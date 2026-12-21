# OSACAD interaction contract (owner's rule, 2026-12-12 13:47)

**This replaces mode switching entirely.** There is no pen mode, no touchpad mode, and no switch between
them. What happens is decided by three things only: which tool is active, where the touch lands, and what
kind of movement it is.

## The contract, by active tool

**Select active**
- tap on an entity -> selects it
- drag starting on an entity -> moves it
- drag on empty space -> pans the view
- two fingers -> zoom

**Line active**
- first touch -> sets the first point
- dragging -> shows the rubber band
- lifting -> sets the point
- next touch -> sets the second point
- Enter -> confirms

**Measure active**
- two touches define the measurement; the HUD shows distance and angle

**Presentation mode**
- drag on empty space -> pans
- two fingers -> zoom
- pen touch or long press -> temporary ink
- one button -> clears the ink

## Consequences that must be implemented (queued, not started)

1. **Delete the «عصاية / touchpad» control and its mode state**, from the UI and from the code path,
   because nothing selects it any more. Known code to remove or rework: `joyOn` and its `bldgen_joy`
   storage, `ACT.joy()`, the `joy` menu item and its keys (`joy`, `joyOn`, `joyOff`, `joyNeedConfirm`),
   `joyDown` / `joyMove` / `joyUp` / `joyStep` / `joySpeed` / `joyAngSpeed` / `JOY_GAIN` / `JOY_DZ` /
   `JOY_VMAX`, the `#joyp` panel and `drawJoy`, and the suites `browser_joy_test.js`,
   `browser_joylive_test.js`, `browser_joymenu_test.js`, `browser_touchpad_test.js`, which encode the old
   mode and will be replaced by gesture tests for this contract.
2. **The pen never changes the interaction logic.** When a pen is present it only improves precision and
   drives palm rejection.
3. **Two fingers always navigate**, because that gesture cannot be read as CAD drawing.

## Usability requirement (one-time hint, not a setting)

With a drawing tool active, one-finger drag always draws, so panning is two fingers only. Show that as a
one-time hint the first time a drawing tool is used. Two-finger pan must work from anywhere on the canvas.

## Order

Implemented together with the tablet layout work (`todo-01M9MZKKTQZJVDR66NCAKVEZS3`), after the DXF writer
and MTEXT/DIMENSION items. Not before.

---

# Extension: the LISP input layer (owner's rule, 2026-12-12 14:08)

Recorded here, implemented **with the LISP work, not before**.

The unified interaction layer sits **above the commands as an input layer**. It does not replace the command
bar and it does not replace LISP input.

- **No command running:** touch means what the active tool means (select, draw, move, zoom).
- **A LISP command running owns the input.** `getpoint` asks for a point, `getdist` a distance, `getangle` an
  angle, `getcorner` two corners, `entsel` an entity selection, `getstring` opens a text field. Finger or pen
  produces the same result for the running command.
- **Two-finger drag stays global navigation** and does not feed the command, unless the command is waiting for
  a point and he chooses to cancel.
- **Enter, Esc, long press and the text options stay available** from the command bar.
- **Snap and Ortho apply BEFORE the point is delivered to LISP**, so `getpoint` receives the snapped,
  constrained point.
- **Command names and LISP calling conventions do not change.** Only the way the user produces a point or a
  text does.

Consequences: the pen and touchpad modes disappear, the LISP input layer stays. While a LISP command runs the
active command has priority; when it finishes the UI returns to normal behaviour.
