# Test run - 20 December 2026

The station was queued four jobs and left alone. This is what came back, copied from
`results/` on this branch. The demo jobs themselves are in `queue/examples/`.

## 1. A normal job - done

```
{
  "id": "2026-12-20-a-demo-pass",
  "state": "done",
  "at": "2026-12-20T09:31:02+0200",
  "host": "unknown",
  "exit_code": 0,
  "duration_s": 0.5,
  "checks": [
    "PASS exit code 0 (wanted 0)",
    "PASS file out.txt (0.0 KB)",
    "PASS output contains 'STATION-OK'",
    "PASS out.txt is at least 10 bytes (35)"
  ],
  "artifacts": []
}```

```markdown
# Demo: prove the station carries a job unattended

- job: `2026-12-20-a-demo-pass`
- state: **done**
- ran for: 0s
- finished: 2026-12-20T09:31:02+0200

## Definition of done
- PASS exit code 0 (wanted 0)
- PASS file out.txt (0.0 KB)
- PASS output contains 'STATION-OK'
- PASS out.txt is at least 10 bytes (35)

## Last output
```
STATION-OK out.txt written
lines: 1
```
```

## 2. A job that fails - marked failed, queue moves on

```
{
  "id": "2026-12-20-b-demo-fail",
  "state": "failed",
  "at": "2026-12-20T09:31:07+0200",
  "host": "unknown",
  "exit_code": 2,
  "duration_s": 0.5,
  "checks": [
    "FAIL exit code 2 (wanted 0)",
    "FAIL output contains 'BUILD SUCCESSFUL'"
  ],
  "artifacts": []
}```

## 3. A destructive command - refused before running

```
{
  "id": "2026-12-20-c-demo-denied",
  "state": "denied",
  "at": "2026-12-20T09:31:09+0200",
  "host": "unknown",
  "reason": "deny list: delete / destroy ('del')"
}```

## 4. Abort mid-run - killed, marked aborted, queue moves on

```
{
  "id": "2026-12-20-d-demo-abort",
  "state": "aborted",
  "at": "2026-12-20T09:31:35+0200",
  "host": "unknown",
  "title": "Demo: abort kills a long job and the queue moves on",
  "reason": "Stopped on request (stop flag).",
  "duration_s": 4.5
}```

## What the station logged

```
{"ts": "2026-12-20T09:31:12+0200", "event": "station_start", "folder": "/tmp/osa/src", "poll_s": 60}
{"ts": "2026-12-20T09:31:29+0200", "event": "station_start", "folder": "/tmp/osa/src", "poll_s": 60}
{"ts": "2026-12-20T09:31:30+0200", "event": "pushed", "message": "station: 2026-12-20-d-demo-abort running"}
{"ts": "2026-12-20T09:31:30+0200", "event": "exec_start", "job": "2026-12-20-d-demo-abort", "cmd": "/usr/bin/python3", "shell": "python"}
{"ts": "2026-12-20T09:31:35+0200", "event": "abort", "reason": "stop command", "job": null}
{"ts": "2026-12-20T09:31:35+0200", "event": "abort", "reason": "stop flag", "job": "2026-12-20-d-demo-abort"}
{"ts": "2026-12-20T09:31:35+0200", "event": "exec_end", "job": "2026-12-20-d-demo-abort", "exit_code": -9, "duration_s": 4.5, "timed_out": false}
{"ts": "2026-12-20T09:31:36+0200", "event": "pushed", "message": "station: 2026-12-20-d-demo-abort aborted"}
{"ts": "2026-12-20T09:31:37+0200", "event": "pushed", "message": "station: digest after aborted"}
{"ts": "2026-12-20T09:31:48+0200", "event": "station_start", "folder": "/tmp/osa/src", "poll_s": 60}
{"ts": "2026-12-20T09:31:48+0200", "event": "offline", "detail": "error: unable to read askpass response from '/bin/false'\nfatal: could not read Username for 'https://github.com': terminal prompts disabled"}
{"ts": "2026-12-20T09:31:48+0200", "event": "station_start", "folder": "/tmp/osa/src", "poll_s": 60}
```

## 5. A job whose shell cannot start - failed cleanly, station survived

Run on a Linux box where `powershell` does not exist, which is the same shape as a
missing tool on the laptop:

```
[09:35:25] could not start the job: [Errno 13] Permission denied: 'powershell'
[09:35:25] 2026-12-20-env-check FAILED in 0s
[09:35:27] cycle done: link up, job failed
```

The next cycle ran the following job normally. Before this fix the exception killed
the station process instead of failing one job.

## 6. No console (pythonw) - the station logs itself

pythonw.exe gives a Python process no stdout. Simulated by setting stdout to None:
the station created `logs/console-<date>.log`, kept running, and wrote `STATUS.txt`
(alive time, state, link, jobs waiting, last result, abort key).

## Final state

The last pass of the finished code ran a normal job to `done` and left the branch
with one job waiting: `2026-12-20-env-check`, the read-only laptop inventory.
