# Licence revocation — app side, design only (2026-12-16)

Status: **design, nothing built.** The licence service is writing the server half; the app gets no
revocation behaviour until the parent says so. This file records the shape so both halves agree.

## What was decided

- The signed `exp` inside the licence stays the hard stop. Offline use is unchanged: a licence that
  was valid when it was stored keeps working until `exp`.
- When the device has internet, the app checks a revocation list and stops a **creator** licence that
  appears on it. The stop happens at the next successful check, never mid-command.
- The check is optional and cannot break a drawing session: it never blocks the UI, and a failed,
  refused or timed-out check changes nothing at all.

## App rules

1. **Never a new network call of its own.** The check rides on a request the app is already making
   for another reason (the licence call or the time check). If the app makes no request, no check
   happens, and that is a normal state, not an error.
2. **Never blocking.** The answer is applied between commands: the app records the verdict and acts
   on it when no command is running (no pending points, no open dialog). A drawing in progress is
   finished or cancelled by him, never cut.
3. **Fail open.** Timeout, offline, DNS failure, a 5xx, a malformed body, a body that does not verify:
   all of them leave the current licence state exactly as it was. Only a positive, verified
   revocation stops the app.
4. **Verified, not trusted.** The list must arrive signed (or over the same authenticated channel as
   the licence answer) and is checked against the same Ed25519 public key the app already embeds. An
   unsigned or badly signed list is treated as a failed check.
5. **Creator codes only.** A revoked *creator* code stops that creator's copy. Buyer/paid codes are
   not touched by this list; they still end at `exp`.
6. **Stored, not forgotten.** The last verified verdict is kept per device with its date, so a
   revoked state survives a restart; a later successful check that clears it is applied the same way.
7. **One state, one message.** The screen says it once, in his words, and the app stays readable:
   no lock screen over an unsaved drawing, no message he cannot dismiss.

## Not decided (do not invent)

- The exact endpoint, payload shape and signature format: the licence service owns it.
- How a creator who pays again is cleared: the list is the only input the app has.
- Whether the app should tell the server it applied the stop: no requirement yet.

## Test plan (when the server half lands)

- A revoked licence with internet: stops at the next check, between commands.
- A revoked licence offline: keeps drawing until `exp`.
- A check that times out or returns 500: nothing changes, drawing continues.
- An unsigned or wrongly signed list: ignored, nothing changes.
- A paid (non-creator) licence on the list: not stopped by this list.
