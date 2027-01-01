#!/usr/bin/env python3
"""Tap every labelled control in the OSACAD UI and record a screenshot per tap."""
import json, os, re, subprocess, sys, time
import xml.etree.ElementTree as ET

OUT = "out"
os.makedirs(OUT, exist_ok=True)

def run(cmd):
    return subprocess.run(cmd, shell=True, capture_output=True, text=True)

def dump():
    run("adb shell uiautomator dump /sdcard/ui.xml")
    run("adb pull /sdcard/ui.xml /tmp/ui.xml")
    try:
        return open("/tmp/ui.xml", encoding="utf-8").read()
    except Exception:
        return ""

def nodes(xml):
    out = []
    if not xml.strip():
        return out
    try:
        root = ET.fromstring(xml)
    except Exception:
        return out
    for n in root.iter("node"):
        m = re.match(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", n.get("bounds", ""))
        if not m:
            continue
        x1, y1, x2, y2 = map(int, m.groups())
        out.append({
            "text": n.get("text", ""), "desc": n.get("content-desc", ""),
            "cls": n.get("class", ""), "clickable": n.get("clickable"),
            "bounds": [x1, y1, x2, y2], "center": [(x1 + x2) // 2, (y1 + y2) // 2],
        })
    return out

def shot(name):
    with open(os.path.join(OUT, name + ".png"), "wb") as f:
        subprocess.run("adb exec-out screencap -p", shell=True, stdout=f)

def focus():
    r = run("adb shell dumpsys window 2>/dev/null | grep -E 'mCurrentFocus|mFocusedApp' | head -2")
    return r.stdout.strip().replace("\n", " | ")

def logcat_tail(n=40):
    r = run("adb logcat -d -t %d 2>/dev/null" % n)
    return r.stdout[-4000:]

def main():
    labels = json.load(open(sys.argv[1], encoding="utf-8"))
    ns = nodes(dump())
    json.dump({"screen": "launch", "nodes": ns}, open(os.path.join(OUT, "nodes_launch.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=1)
    shot("00_launch")
    results = []
    for i, label in enumerate(labels, start=1):
        entry = {"index": i, "label": label}
        before = focus()
        ns = nodes(dump())
        hit = None
        for n in ns:
            if label == n["text"] or label == n["desc"] or (label in n["text"]) or (label in n["desc"]):
                hit = n
                break
        if not hit:
            entry.update({"found": False, "result": "not found on screen"})
            results.append(entry)
            continue
        x, y = hit["center"]
        entry.update({"found": True, "bounds": hit["bounds"], "tap": [x, y],
                      "node_class": hit["cls"], "clickable": hit["clickable"]})
        run("adb shell input tap %d %d" % (x, y))
        time.sleep(3)
        after = focus()
        entry["focus_before"] = before
        entry["focus_after"] = after
        shot("%02d_%s" % (i, re.sub(r"[^0-9A-Za-z\u0600-\u06FF]+", "_", label)[:30]))
        entry["logcat"] = logcat_tail()
        results.append(entry)
        # back out of whatever opened so the next tap starts from the toolbar
        run("adb shell input keyevent KEYCODE_BACK")
        time.sleep(1.5)
    json.dump({"results": results}, open(os.path.join(OUT, "summary.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=1)
    print(json.dumps(results, ensure_ascii=False)[:2000])

if __name__ == "__main__":
    main()
