#!/usr/bin/env python3
"""OSA Station - runs queued jobs on this machine, unattended.

The queue lives on the `station` branch of a private GitHub repo:

    queue/<id>.json              a job waiting to run
    results/<id>/status.json     state: claimed / running / done / failed / denied / aborted / stalled
    results/<id>/output.log      everything the job printed
    results/<id>/verdict.md      short verdict + definition-of-done checks
    digest.md                    what finished and what failed
    logs/station-<date>.jsonl    every action the station took

A job file looks like this:

    {
      "id": "build-001",
      "title": "Build the release APK",
      "shell": "powershell",          # python | powershell | cmd | sh
      "run": "flutter build apk --release",
      "files": {"notes.txt": "..."},  # optional files written into the job folder
      "timeout_min": 60,
      "done_when": {
        "exit_code": 0,
        "files_exist": ["build/app/outputs/flutter-apk/app-release.apk"],
        "output_contains": ["BUILD SUCCESSFUL"]
      }
    }

Safety: a job whose command text trips the deny list never starts. Ctrl+Alt+Q
kills whatever is running and marks the job aborted. Every step is logged.

Usage:
    python station.py              run forever (this is what starts at sign-in)
    python station.py --once       one poll cycle, then exit
    python station.py --doctor     check the machine and the link
    python station.py --stop       abort the running job and stop after it
    python station.py --status     show queue depth and the last results
"""
import argparse
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import threading
import time
import traceback
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent
QUEUE = ROOT / "queue"
RESULTS = ROOT / "results"
LOGS = ROOT / "logs"
WORK = ROOT / "work"
STOP_FLAG = ROOT / "STOP"
CFG_PATH = ROOT / "station.json"

DEFAULT_CFG = {
    "poll_seconds": 60,
    "max_runtime_min": 240,
    "branch": "station",
}

# Anything matching these never runs. Order matters only for the message.
DENY = [
    (r"\bdel\b|\berase\b|\brmdir\b|\brd\s+/s|remove-item|\brm\s+-[rf]{1,2}\b|"
     r"\bformat\s+[a-z]:|diskpart|cipher\s+/w|sdelete|shred\b|"
     r"git\s+push\s+.*(--force|-f)\b|git\s+reset\s+--hard",
     "delete / destroy"),
    (r"\bpay\b|\bpayment\b|\bpurchase\b|\bcheckout\b|\bbuy\b|stripe|paypal|"
     r"binance|whitebit|\bwallet\b|card\s*number|\binvoice\b.*\bpay\b",
     "money"),
    (r"password|passwd|--token|api[_-]?key|\bsecret\b|credential|vault|"
     r"net\s+user|reg\s+delete|bcdedit|takeown|icacls|chpass",
     "password / credential"),
    (r"\bshutdown\b|restart-computer|stop-computer|taskkill\s+/im\s+explorer",
     "shutdown / system"),
]

STATE = {"proc": None, "abort": threading.Event(), "reason": "", "job": None}


# ---------------------------------------------------------------- small helpers
def now():
    return datetime.now().astimezone()


def stamp(dt=None):
    return (dt or now()).strftime("%Y-%m-%dT%H:%M:%S%z")


def human(seconds):
    seconds = int(seconds)
    if seconds < 60:
        return "%ds" % seconds
    if seconds < 3600:
        return "%dm%02ds" % (seconds // 60, seconds % 60)
    return "%dh%02dm" % (seconds // 3600, (seconds % 3600) // 60)


def say(msg):
    line = "[%s] %s" % (now().strftime("%H:%M:%S"), msg)
    try:
        print(line, flush=True)
    except Exception:
        pass


def ensure_output():
    """pythonw.exe has no console: give the station a log file to print into."""
    if sys.stdout is not None:
        return
    LOGS.mkdir(parents=True, exist_ok=True)
    fh = open(LOGS / ("console-%s.log" % now().strftime("%Y-%m-%d")), "a",
              encoding="utf-8", buffering=1)
    sys.stdout = fh
    sys.stderr = fh


def log_event(event, **fields):
    LOGS.mkdir(parents=True, exist_ok=True)
    rec = {"ts": stamp(), "event": event}
    rec.update(fields)
    path = LOGS / ("station-%s.jsonl" % now().strftime("%Y-%m-%d"))
    try:
        with path.open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
    except OSError:
        pass


def load_cfg():
    cfg = dict(DEFAULT_CFG)
    if CFG_PATH.exists():
        try:
            cfg.update(json.loads(CFG_PATH.read_text(encoding="utf-8")))
        except ValueError:
            say("station.json is not valid JSON - using defaults")
    return cfg


def safe_join(base, rel):
    rel = str(rel).replace("\\", "/").lstrip("/")
    target = (base / rel).resolve()
    if base.resolve() not in target.parents and target != base.resolve():
        raise ValueError("path escapes the job folder: %s" % rel)
    return target


# ------------------------------------------------------------------- git layer
def git(*args, timeout=120):
    return subprocess.run(["git"] + list(args), cwd=str(ROOT),
                          capture_output=True, text=True, timeout=timeout)


def sync(cfg):
    """Bring the local copy up to date. Returns True when the remote answered."""
    branch = cfg["branch"]
    p = git("fetch", "origin", branch, "--quiet")
    if p.returncode != 0:
        log_event("offline", detail=(p.stderr or "").strip()[:400])
        return False
    p = git("pull", "--rebase", "--autostash", "origin", branch, "--quiet")
    if p.returncode != 0:
        log_event("pull_failed", detail=(p.stderr or "").strip()[:400])
        # a rebase conflict should not wedge the station forever
        git("rebase", "--abort")
        git("reset", "--hard", "origin/%s" % branch)
    return True


def publish(message):
    """Commit local results and push them. Retries around a racing fetch."""
    git("add", "-A")
    p = git("commit", "-m", message, "--quiet")
    if p.returncode != 0 and "nothing to commit" not in (p.stdout + p.stderr):
        log_event("commit_failed", detail=(p.stderr or p.stdout).strip()[:400])
    for attempt in range(3):
        p = git("push", "origin", "HEAD:station", "--quiet")
        if p.returncode == 0:
            log_event("pushed", message=message)
            return True
        log_event("push_retry", attempt=attempt + 1,
                  detail=(p.stderr or "").strip()[:300])
        p2 = git("pull", "--rebase", "--autostash", "origin", "station", "--quiet")
        if p2.returncode != 0:
            git("rebase", "--abort")
            git("reset", "--hard", "origin/station")
        time.sleep(5)
    log_event("push_failed", message=message)
    return False


# ---------------------------------------------------------------- job handling
def job_files():
    if not QUEUE.exists():
        return []
    return sorted(QUEUE.glob("*.json"))


def status_of(jid):
    path = RESULTS / jid / "status.json"
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except ValueError:
        return {"state": "unknown"}


def hostname():
    return os.environ.get("COMPUTERNAME") or os.environ.get("HOSTNAME") or "unknown"


def write_status(jid, state, **fields):
    d = RESULTS / jid
    d.mkdir(parents=True, exist_ok=True)
    rec = {"id": jid, "state": state, "at": stamp(), "host": hostname()}
    rec.update(fields)
    (d / "status.json").write_text(json.dumps(rec, ensure_ascii=False, indent=2), encoding="utf-8")
    return rec


def deny_hit(text):
    for pattern, label in DENY:
        m = re.search(pattern, text, re.IGNORECASE)
        if m:
            return label, m.group(0)
    return None


def screen(job):
    """Refuse a job before the first byte executes."""
    parts = [job.get("run") or ""]
    for part in parts:
        hit = deny_hit(part)
        if hit:
            return hit
    return None


def build_command(shell, run_text, wd):
    shell = (shell or "python").lower()
    if shell == "python":
        script = wd / "_run.py"
        script.write_text(run_text, encoding="utf-8")
        return [sys.executable, str(script)]
    if shell == "powershell":
        script = wd / "_run.ps1"
        head = ("[Console]::OutputEncoding = [System.Text.Encoding]::UTF8\n"
                "$OutputEncoding = [System.Text.Encoding]::UTF8\n")
        script.write_text(head + run_text, encoding="utf-8-sig")
        return ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(script)]
    if shell == "cmd":
        script = wd / "_run.cmd"
        script.write_text("chcp 65001 >nul\r\n" + run_text, encoding="utf-8")
        return ["cmd", "/c", str(script)]
    if shell in ("sh", "bash"):
        script = wd / "_run.sh"
        script.write_text(run_text, encoding="utf-8")
        return ["sh", str(script)]
    raise ValueError("unknown shell: %s" % shell)


def kill_tree(proc):
    if proc is None or proc.poll() is not None:
        return
    try:
        if os.name == "nt":
            subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)],
                           capture_output=True)
        else:
            os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
    except Exception:
        try:
            proc.kill()
        except Exception:
            pass


def request_abort(reason):
    if STATE["abort"].is_set():
        return
    STATE["reason"] = reason
    STATE["abort"].set()
    say("ABORT (%s) - killing %s" % (reason, STATE["job"] or "nothing running"))
    log_event("abort", reason=reason, job=STATE["job"])
    kill_tree(STATE["proc"])


def start_hotkey():
    """Ctrl+Alt+Q on Windows. No-op elsewhere."""
    if os.name != "nt":
        return
    def worker():
        try:
            import ctypes
            from ctypes import wintypes
            user32 = ctypes.windll.user32
            MOD_ALT, MOD_CONTROL, VK_Q = 0x0001, 0x0002, 0x51
            if not user32.RegisterHotKey(None, 1, MOD_CONTROL | MOD_ALT, VK_Q):
                log_event("hotkey_unavailable")
                say("hotkey Ctrl+Alt+Q is taken by another program - use stop.cmd")
                return
            log_event("hotkey_ready", key="Ctrl+Alt+Q")
            msg = wintypes.MSG()
            while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) != 0:
                if msg.message == 0x0312:  # WM_HOTKEY
                    request_abort("hotkey")
        except Exception:
            log_event("hotkey_error", detail=traceback.format_exc()[-400:])
    threading.Thread(target=worker, daemon=True).start()


def execute(job, jid, cfg):
    """Run the job, stream its output, enforce timeout and abort."""
    wd = WORK / jid
    if wd.exists():
        shutil.rmtree(wd, ignore_errors=True)
    wd.mkdir(parents=True, exist_ok=True)

    for name, content in (job.get("files") or {}).items():
        target = safe_join(wd, name)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(str(content), encoding="utf-8")

    cmd = build_command(job.get("shell"), job["run"], wd)
    timeout = float(job.get("timeout_min") or cfg["max_runtime_min"]) * 60
    out_path = RESULTS / jid / "output.log"
    out_path.parent.mkdir(parents=True, exist_ok=True)

    env = dict(os.environ)
    env.setdefault("PYTHONUNBUFFERED", "1")
    env["OSA_JOB_ID"] = jid

    env.setdefault("PYTHONIOENCODING", "utf-8")
    kwargs = dict(cwd=str(wd), stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                  text=True, encoding="utf-8", errors="replace", bufsize=1, env=env)
    if os.name == "nt":
        kwargs["creationflags"] = 0x00000200  # CREATE_NEW_PROCESS_GROUP
    else:
        kwargs["start_new_session"] = True

    started = time.time()
    say("run %s: %s" % (jid, (job.get("title") or "")[:70]))
    log_event("exec_start", job=jid, cmd=cmd[0], shell=job.get("shell"))
    try:
        proc = subprocess.Popen(cmd, **kwargs)
    except Exception as exc:
        say("could not start the job: %s" % exc)
        log_event("exec_start_failed", job=jid, detail=str(exc)[:300])
        return None, "could not start the job: %s" % exc, 0.0, False, wd
    STATE["proc"] = proc
    STATE["job"] = jid

    timed_out = False
    with out_path.open("w", encoding="utf-8") as fh:
        def reader():
            try:
                for line in proc.stdout:
                    fh.write(line)
                    fh.flush()
                    sys.stdout.write("  " + line)
                    sys.stdout.flush()
            except Exception:
                pass
        t = threading.Thread(target=reader, daemon=True)
        t.start()
        while proc.poll() is None:
            if STOP_FLAG.exists() and not STATE["abort"].is_set():
                request_abort("stop flag")
            if STATE["abort"].is_set():
                kill_tree(proc)
                break
            if time.time() - started > timeout:
                timed_out = True
                say("timeout after %s - killing" % human(timeout))
                log_event("timeout", job=jid, limit_s=timeout)
                kill_tree(proc)
                break
            time.sleep(0.5)
        try:
            proc.wait(timeout=15)
        except subprocess.TimeoutExpired:
            kill_tree(proc)
        t.join(timeout=10)

    duration = time.time() - started
    STATE["proc"] = None
    text = out_path.read_text(encoding="utf-8", errors="replace") if out_path.exists() else ""
    log_event("exec_end", job=jid, exit_code=proc.returncode,
              duration_s=round(duration, 1), timed_out=timed_out)
    return proc.returncode, text, duration, timed_out, wd


def verify(job, exit_code, text, wd, jid):
    """Check the job's own definition of done. Returns (ok, checks, artifacts)."""
    dw = job.get("done_when") or {}
    if not dw:
        return False, ["no done_when block: a job without a definition of done cannot pass"], []
    checks, ok = [], True
    if "exit_code" in dw:
        good = exit_code == dw["exit_code"]
        ok = ok and good
        checks.append(("PASS" if good else "FAIL") + " exit code %s (wanted %s)" % (exit_code, dw["exit_code"]))
    for rel in dw.get("files_exist") or []:
        p = safe_join(wd, rel)
        good = p.exists() and p.stat().st_size > 0
        ok = ok and good
        size = size_label(p.stat().st_size) if p.exists() else "missing"
        checks.append(("PASS" if good else "FAIL") + " file %s (%s)" % (rel, size))
    for needle in dw.get("output_contains") or []:
        good = needle in text
        ok = ok and good
        checks.append(("PASS" if good else "FAIL") + " output contains %r" % needle)
    for needle in dw.get("output_not_contains") or []:
        good = needle not in text
        ok = ok and good
        checks.append(("PASS" if good else "FAIL") + " output does not contain %r" % needle)
    for rel, minimum in (dw.get("min_bytes") or {}).items():
        p = safe_join(wd, rel)
        size = p.stat().st_size if p.exists() else 0
        good = size >= int(minimum)
        ok = ok and good
        checks.append(("PASS" if good else "FAIL") + " %s is at least %s bytes (%s)" % (rel, minimum, size))
    artifacts = []
    for rel in dw.get("artifacts") or []:
        p = safe_join(wd, rel)
        if p.exists():
            dest = RESULTS / jid / "artifacts" / Path(rel).name
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(p, dest)
            artifacts.append(str(dest.relative_to(ROOT)))
    return ok, checks, artifacts


def size_label(n):
    if n < 1024:
        return "%d bytes" % n
    if n < 1024 * 1024:
        return "%.1f KB" % (n / 1024.0)
    return "%.1f MB" % (n / (1024.0 * 1024.0))


def tail(text, lines=40):
    rows = text.strip().splitlines()
    return "\n".join(rows[-lines:])


def write_verdict(jid, job, state, checks, text, duration, extra=""):
    d = RESULTS / jid
    d.mkdir(parents=True, exist_ok=True)
    body = [
        "# %s" % (job.get("title") or jid),
        "",
        "- job: `%s`" % jid,
        "- state: **%s**" % state,
        "- ran for: %s" % human(duration),
        "- finished: %s" % stamp(),
        "",
    ]
    if checks:
        body.append("## Definition of done")
        body += ["- " + c for c in checks]
        body.append("")
    if extra:
        body += ["## Note", extra, ""]
    body += ["## Last output", "```", tail(text), "```", ""]
    (d / "verdict.md").write_text("\n".join(body), encoding="utf-8")


def process(job_path, cfg):
    jid = job_path.stem
    try:
        job = json.loads(job_path.read_text(encoding="utf-8"))
    except ValueError as exc:
        write_status(jid, "failed", reason="job file is not valid JSON: %s" % exc)
        write_verdict(jid, {"title": jid}, "failed", [], "", 0, "job file is not valid JSON")
        publish("station: %s failed (bad job file)" % jid)
        return "failed"

    if not job.get("run"):
        write_status(jid, "failed", reason="job has no run block")
        write_verdict(jid, job, "failed", [], "", 0, "job has no run block")
        publish("station: %s failed (no run block)" % jid)
        return "failed"

    hit = screen(job)
    if hit:
        label, matched = hit
        say("DENIED %s (%s: %r)" % (jid, label, matched))
        write_status(jid, "denied", reason="deny list: %s (%r)" % (label, matched))
        write_verdict(jid, job, "denied", [], "", 0,
                      "Refused before running: the command trips the deny list (%s). "
                      "Nothing was executed." % label)
        log_event("denied", job=jid, rule=label, matched=matched)
        publish("station: %s denied (%s)" % (jid, label))
        return "denied"

    write_status(jid, "running", title=job.get("title"), started=stamp())
    publish("station: %s running" % jid)

    STATE["abort"].clear()
    STATE["reason"] = ""
    write_heartbeat(cfg, True)
    exit_code, text, duration, timed_out, wd = execute(job, jid, cfg)

    if STATE["abort"].is_set():
        state = "aborted"
        note = "Stopped on request (%s)." % (STATE["reason"] or "stop")
        write_status(jid, state, title=job.get("title"), reason=note,
                     duration_s=round(duration, 1))
        write_verdict(jid, job, state, [], text, duration, note)
        publish("station: %s aborted" % jid)
        return state

    if exit_code is None:
        ok, checks, artifacts = False, ["FAIL could not start: %s" % text], []
    else:
        ok, checks, artifacts = verify(job, exit_code, text, wd, jid)
    if timed_out:
        state, note = "failed", "Killed after hitting its time limit."
    elif ok:
        state, note = "done", ""
    else:
        state, note = "failed", "The job ran but its definition of done did not pass."
    write_status(jid, state, title=job.get("title"), exit_code=exit_code,
                 duration_s=round(duration, 1), checks=checks, artifacts=artifacts)
    write_verdict(jid, job, state, checks, text, duration, note)
    say("%s %s in %s" % (jid, state.upper(), human(duration)))
    log_event("job_end", job=jid, state=state, exit_code=exit_code)
    publish("station: %s %s" % (jid, state))
    return state


def recover_stalled(cfg):
    """A job that claimed itself but died mid-run must not block the queue."""
    if not RESULTS.exists():
        return
    limit = timedelta(minutes=cfg["max_runtime_min"] + 30)
    for st in RESULTS.glob("*/status.json"):
        try:
            rec = json.loads(st.read_text(encoding="utf-8"))
        except ValueError:
            continue
        if rec.get("state") not in ("claimed", "running"):
            continue
        try:
            when = datetime.strptime(rec.get("at", ""), "%Y-%m-%dT%H:%M:%S%z")
        except ValueError:
            continue
        if now() - when > limit:
            jid = st.parent.name
            write_status(jid, "stalled", reason="the station stopped while this job was running")
            log_event("stalled", job=jid)
            say("%s was left running - marked stalled" % jid)
            publish("station: %s stalled" % jid)


def build_digest(cfg):
    rows = []
    cutoff = now() - timedelta(hours=24)
    if RESULTS.exists():
        for st in RESULTS.glob("*/status.json"):
            try:
                rec = json.loads(st.read_text(encoding="utf-8"))
            except ValueError:
                continue
            try:
                when = datetime.strptime(rec.get("at", ""), "%Y-%m-%dT%H:%M:%S%z")
            except ValueError:
                when = None
            if when and when < cutoff:
                continue
            rows.append((rec.get("at", ""), rec))
    rows.sort()
    pending = [p for p in job_files() if status_of(p.stem) is None]
    lines = ["# OSA Station digest", "", "Updated %s" % stamp(), ""]
    done = [r for _, r in rows if r.get("state") == "done"]
    bad = [r for _, r in rows if r.get("state") in ("failed", "denied", "aborted", "stalled")]
    lines.append("**%d finished, %d need a look, %d waiting**" % (len(done), len(bad), len(pending)))
    lines.append("")
    if rows:
        lines.append("## Last 24 hours")
        for at, rec in rows:
            mark = {"done": "OK", "failed": "FAILED", "denied": "DENIED",
                    "aborted": "ABORTED", "stalled": "STALLED"}.get(rec.get("state"), rec.get("state"))
            dur = human(rec.get("duration_s", 0)) if rec.get("duration_s") else "-"
            lines.append("- `%s` %s (%s) %s" % (rec.get("id"), mark, dur,
                                                rec.get("title") or ""))
            if rec.get("reason"):
                lines.append("  - %s" % rec["reason"])
        lines.append("")
    if pending:
        lines.append("## Waiting")
        lines += ["- `%s`" % p.stem for p in pending]
        lines.append("")
    if not rows and not pending:
        lines.append("Nothing has run yet.")
    (ROOT / "digest.md").write_text("\n".join(lines), encoding="utf-8")


def write_heartbeat(cfg, link):
    """A one-screen answer to 'is it running?' - kept local, never committed."""
    pending = [p.stem for p in job_files() if status_of(p.stem) is None]
    last = None
    if RESULTS.exists():
        for st in RESULTS.glob("*/status.json"):
            try:
                rec = json.loads(st.read_text(encoding="utf-8"))
            except ValueError:
                continue
            if not last or rec.get("at", "") > last.get("at", ""):
                last = rec
    if STATE["job"]:
        state = "running %s" % STATE["job"]
    else:
        state = "waiting for work" if not pending else "about to start the next job"
    lines = [
        "OSA Station",
        "",
        "alive        : %s" % now().strftime("%Y-%m-%d %H:%M:%S"),
        "state        : %s" % state,
        "link         : %s" % ("ok" if link else "offline - will retry"),
        "jobs waiting : %d" % len(pending),
        "abort        : Ctrl+Alt+Q  (or double-click stop.cmd)",
    ]
    if last:
        lines.append("last result  : %s - %s at %s" % (last.get("id"), last.get("state"),
                                                       last.get("at", "")[:16]))
    lines += ["", "full log: logs\\station-%s.jsonl" % now().strftime("%Y-%m-%d")]
    try:
        (ROOT / "STATUS.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
    except OSError:
        pass


def cycle(cfg):
    online = sync(cfg)
    recover_stalled(cfg)
    ran = None
    for path in job_files():
        jid = path.stem
        if status_of(jid) is not None:
            continue
        if STATE["abort"].is_set() or STOP_FLAG.exists():
            break
        ran = process(path, cfg)
        break  # one job per cycle keeps the log and the digest tidy
    build_digest(cfg)
    write_heartbeat(cfg, online)
    if ran:
        publish("station: digest after %s" % ran)
    return online, ran


# ------------------------------------------------------------------ entrypoint
def doctor(cfg):
    print("OSA Station check")
    print("  folder      : %s" % ROOT)
    print("  python      : %s (%s)" % (sys.version.split()[0], sys.executable))
    print("  computer    : %s" % hostname())
    print("  branch      : %s" % cfg["branch"])
    p = git("remote", "get-url", "origin")
    print("  remote      : %s" % (p.stdout.strip() or "missing"))
    p = git("fetch", "origin", cfg["branch"], "--quiet")
    print("  reach github: %s" % ("yes" if p.returncode == 0 else "NO - " + (p.stderr or "").strip()[:120]))
    try:
        out = subprocess.run(["gh", "auth", "status"], capture_output=True, text=True).returncode
        print("  github login: %s" % ("yes" if out == 0 else "NO - run: gh auth login --web"))
    except FileNotFoundError:
        print("  github login: gh is not installed")
    pending = [p.stem for p in job_files() if status_of(p.stem) is None]
    print("  waiting jobs: %s" % (", ".join(pending) if pending else "none"))
    print("  abort       : Ctrl+Alt+Q (or run: python station.py --stop)")


def main():
    ap = argparse.ArgumentParser(description="OSA Station")
    ap.add_argument("--once", action="store_true", help="one poll cycle, then exit")
    ap.add_argument("--doctor", action="store_true", help="check the machine and the link")
    ap.add_argument("--stop", action="store_true", help="abort the running job and stop")
    ap.add_argument("--status", action="store_true", help="show queue depth and last results")
    args = ap.parse_args()
    cfg = load_cfg()

    if args.doctor:
        doctor(cfg)
        return 0
    if args.stop:
        STOP_FLAG.write_text(stamp(), encoding="utf-8")
        request_abort("stop command")
        print("Stop requested. The station will exit after the current job.")
        return 0
    if args.status:
        build_digest(cfg)
        print((ROOT / "digest.md").read_text(encoding="utf-8"))
        return 0

    ensure_output()

    for d in (QUEUE, RESULTS, LOGS, WORK):
        d.mkdir(parents=True, exist_ok=True)

    def on_sigint(signum, frame):
        request_abort("ctrl+c")
        STOP_FLAG.write_text(stamp(), encoding="utf-8")
    signal.signal(signal.SIGINT, on_sigint)
    try:
        signal.signal(signal.SIGTERM, on_sigint)
    except (AttributeError, ValueError):
        pass

    if STOP_FLAG.exists():
        STOP_FLAG.unlink()

    say("station up in %s - polling every %ss" % (ROOT, cfg["poll_seconds"]))
    log_event("station_start", folder=str(ROOT), poll_s=cfg["poll_seconds"])
    start_hotkey()

    if args.once:
        online, ran = cycle(cfg)
        say("cycle done: link %s, job %s" % ("up" if online else "offline", ran or "none"))
        return 0

    idle = 0
    while True:
        if STOP_FLAG.exists():
            say("stop flag found - shutting down")
            log_event("station_stop", reason="stop flag")
            break
        try:
            online, ran = cycle(cfg)
        except Exception:
            log_event("cycle_error", detail=traceback.format_exc()[-800:])
            say("cycle error - see logs")
            ran = None
        if ran:
            idle = 0
            continue
        idle += 1
        if idle % 10 == 0:
            say("waiting for work (poll %ss)" % cfg["poll_seconds"])
        time.sleep(cfg["poll_seconds"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
