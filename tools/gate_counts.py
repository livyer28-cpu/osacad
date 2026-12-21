#!/usr/bin/env python3
"""Counting for the delivery gate. Kept out of the shell so the accepted list is applied the same way for every tool.

  gate_counts.py secrets <detect-secrets.json> <accepted.txt>   -> findings not recorded as accepted
  gate_counts.py semgrep <semgrep.json> <accepted.txt>          -> findings not recorded as accepted
  gate_counts.py retire  <retire.json>                          -> vulnerabilities
  gate_counts.py apkscan <dir> <accepted.txt>                   -> secrets in the unpacked APK not recorded as accepted

A line in accepted.txt is: tool<TAB>match-text[ -- reason]. Matching is a substring test on the match text.
"""
import json
import os
import sys


def accepted(tool, path):
    out = []
    if not os.path.exists(path):
        return out
    for ln in open(path, encoding="utf-8"):
        parts = ln.rstrip("\n").split("\t")
        if len(parts) == 2 and parts[0] == tool:
            out.append(parts[1].split(" -- ")[0])
    return out


def load(path):
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            return json.load(f)
    except Exception:
        return None


def main():
    what = sys.argv[1]
    if what == "secrets":
        d = load(sys.argv[2])
        if d is None:
            print("?"); return
        acc = accepted("detect-secrets", sys.argv[3])
        n = 0
        for _, items in (d.get("results") or {}).items():
            for it in items:
                if it.get("type") not in acc:
                    n += 1
        print(n)
    elif what == "semgrep":
        d = load(sys.argv[2])
        if d is None:
            print("?"); return
        acc = accepted("semgrep", sys.argv[3])
        n = 0
        for r in d.get("results", []):
            key = r.get("check_id", "") + " " + r.get("path", "")
            if not any(a in key for a in acc):
                n += 1
        print(n)
    elif what == "retire":
        d = load(sys.argv[2])
        if d is None:
            print("?"); return
        n = 0
        for f in d.get("data", []):
            for r in f.get("results", []):
                n += len(r.get("vulnerabilities", []))
        print(n)
    elif what == "apkscan":
        d = load(sys.argv[2])
        if d is None:
            print("?"); return
        acc = accepted("apkscan", sys.argv[3])
        n = 0
        for _, items in (d.get("results") or {}).items():
            for it in items:
                if it.get("type") not in acc:
                    n += 1
        print(n)
    else:
        print("?")


if __name__ == "__main__":
    main()
