# 0.31.344 — the running command must be visible and must own the app

Osama's requirement (through the parent): the current command must be visible, and the app must not accept another
command until the current one is cancelled. Steps were written down before any code, and the check was written first:
`cad/browser_command_strip_test.js`, 11 checks, **8 of them fail on 0.31.343**.

## The contract the check fixes

1. While a command is running there is a visible strip `#cmdstrip`. Its text names the command **and the step** it is
   waiting for, not just the command.
2. Tapping another tool does not switch. The tool stays, and the message names the command that is holding the app.
3. The strip carries a cancel control `#cmdstrip_x`. Cancelling hides the strip, returns to `SELECT`, and every tool
   works again.
4. Typing in `#cmd` feeds the running command (distance, keyword, coordinate); it never starts a new one.
5. LISP keeps its own input ownership: the strip must not appear and the guard must not fire while a LISP command owns
   input.

## Where it hooks, from the code as it stands

- **`setTool(tn)`** (index.src.html ~1759) is where a tool switch happens today with no word to the user. It clears
  `pts`, the command box and the message, so a half-drawn command disappears silently. This is the guard point.
- **`say()`** is called at every step with the step's own text (`winSecond`, `dim2`, `dim3`, `hint_<TOOL>` from
  `setTool`). The strip can mirror the last message next to the command name instead of inventing a second set of
  step strings: one source of truth, no drift.
- **`uiAct(id, close)`** (~1084) is the single door for menu and dock actions, so the blocked-tap message belongs there
  as well as in `setTool`.
- **`ACT.*`** entries that switch tools call `setTool`, so the guard covers them once `setTool` refuses.
- **LISP**: `lispHost()` (~3235) owns input while a LISP command runs (`ask`/`tick`); the guard must ask the LISP
  state first and stay out of its way.

## Definition of "a command is running"

Not every non-`SELECT` tool is a running command: `ERASE`, `DEDUPE` and similar complete in one tap and return to
`SELECT`. The guard must key on a command that is **waiting for input** - the tool collects points (`pts.length`) or
the tool is one of the step-based ones - otherwise it will refuse taps for commands that are already finished.

## What is still open

- The exact Arabic for the strip and the refusal. The check accepts the command name in Arabic or Latin, so the words
  can be settled when the strip is written; the refusal must name the command.
- Cancel has to reuse the existing cancel path (the one Escape and the message card's cancel already use), not a new
  one, so undo grouping and the "Function cancelled" contract stay intact.
