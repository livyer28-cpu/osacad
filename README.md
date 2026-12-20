# OSA Station

Turns a Windows laptop into a machine that takes a job, runs it with nobody
sitting there, checks the result, and reports back.

Everything lives on this `station` branch of the private `osacad` repo. The
station polls it, so the laptop never has to be reachable from outside.

## What the owner does

Once: paste one line into PowerShell. It installs what is missing (Git,
Python, GitHub CLI), opens GitHub once for a one-click sign-in, downloads the
station, starts it, and starts it again at every sign-in.

After that: nothing. Work is queued from outside.

**Where it lives:** `D:\AI\station` if D: exists and is writable, otherwise
`%USERPROFILE%\AI\station`. The installer prints the path it chose.

**No window.** It runs under `pythonw.exe`, so there is nothing on screen to
close by accident. It comes back at every sign-in from a `.vbs` in the Startup
folder (no admin rights, no scheduled task to break).

**Is it alive?** Double-click the desktop icon `OSA Station status`. It opens
`STATUS.txt`: alive time, what it is doing, whether the link is up, how many
jobs are waiting, the last result, and the abort key. The same facts are in
`logs/station-<date>.jsonl`.

## The four safety rules, built in

- **Instant abort**: `Ctrl+Alt+Q` kills whatever is running and marks the job
  `aborted`. `stop.cmd` does the same from a double-click.
- **Action log**: `logs/station-<date>.jsonl` records every poll, claim, run,
  verdict and push; `STATUS.txt` is the one-screen version. Each job's full console output is in `results/<id>/output.log`.
- **Deny list**: a job whose command text mentions deleting, paying, or
  passwords never starts. It is marked `denied` and nothing executes.
- **No secrets here**: the station never holds a password, card or key. The
  only credential is the GitHub sign-in, stored by GitHub CLI on the machine.

## Queueing a job

Write `queue/<id>.json` and push it to this branch. Nothing else.

```json
{
  "id": "build-001",
  "title": "Build the release APK",
  "shell": "powershell",
  "run": "flutter build apk --release",
  "timeout_min": 60,
  "done_when": {
    "exit_code": 0,
    "files_exist": ["build/app/outputs/flutter-apk/app-release.apk"],
    "output_contains": ["BUILD SUCCESSFUL"]
  }
}
```

- `shell`: `python` (default), `powershell`, `cmd` or `sh`.
- `files`: optional map of extra files written into the job folder first.
- `done_when` is required. A job without one fails verification on purpose.
  Supported checks: `exit_code`, `files_exist`, `min_bytes`, `output_contains`,
  `output_not_contains`, `artifacts` (copied into `results/<id>/artifacts/`).
- A job that fails or is denied never blocks the queue: it is marked and the
  next job runs.

## Reading results

```
results/<id>/status.json    state: running / done / failed / denied / aborted / stalled
results/<id>/verdict.md     the definition-of-done checks, one line each
results/<id>/output.log     everything the job printed
digest.md                   last 24 hours: what finished, what failed, what is waiting
```

`stalled` means the machine stopped mid-job (reboot, closed window). The queue
recovers by itself and moves on.

## Commands on the machine

```
station.cmd            run (this is what starts at sign-in)
stop.cmd               abort the running job and stop
python station.py --doctor     check python, git, the link, the login
python station.py --status     print the digest
python station.py --once       one poll cycle
```
