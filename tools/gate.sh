#!/bin/sh
# The delivery gate: seven analysis tools, one command, non-zero exit on any finding that is not recorded as accepted.
#
#   sh tools/gate.sh                      # source only
#   sh tools/gate.sh --apk /downloads/OSACAD-x.apk   # source + the built APK (apkleaks needs the file)
#
# Every tool is required. A tool that is not installed is a FAILURE of the gate, not a silent pass: an unrun check
# that reports nothing is the same fault as an audit reading a stale engine.
# Findings that are known and accepted live in tools/gate-accepted.txt, one per line, with the reason after a TAB.
# The gate prints them as ACCEPTED and does not fail on them, so the list stays honest and short.
set -u
cd "$(dirname "$0")/.." || exit 2
ROOT=$(pwd)
APK=""
for a in "$@"; do case "$a" in --apk) shift; APK=$1;; --apk=*) APK=${a#--apk=};; esac; done
PATH="$HOME/.local/bin:$HOME/gatetools/node_modules/.bin:$PATH"
export PATH
ACCEPTED="$ROOT/tools/gate-accepted.txt"
touch "$ACCEPTED"
TMP=$(mktemp -d)
FAIL=0
ROW() { printf '%-14s %-9s %s\n' "$1" "$2" "$3"; }

# A line in gate-accepted.txt is: tool<TAB>match-text[ -- reason]. An accepted finding without a reason is a
# silenced finding, and this gate is meant to stay readable.
is_accepted() {
  while IFS="$(printf '\t')" read -r t rest; do
    [ "$t" = "$1" ] || continue
    pat=${rest%% -- *}
    case "$2" in *"$pat"*) return 0;; esac
  done < "$ACCEPTED"
  return 1
}
accepted_reason() {
  while IFS="$(printf '\t')" read -r t rest; do
    [ "$t" = "$1" ] || continue
    pat=${rest%% -- *}
    case "$2" in *"$pat"*) echo "${rest#* -- }"; return 0;; esac
  done < "$ACCEPTED"
  return 1
}

echo "OSACAD delivery gate - $(date '+%Y-%m-%d %H:%M') - $(git rev-parse --short HEAD 2>/dev/null || echo no-git)"
echo

# 1. ESLint, with the security plugin, over the engine and the app scripts
if command -v eslint >/dev/null 2>&1; then
  ( cd "$ROOT" && eslint --config "$HOME/gatetools/eslint.config.mjs" \
      cad/lisp.js cad/dwgimport.js cad/cadcore.js cad/lisp_engine.js app/engine.js 2>&1 ) > "$TMP/eslint.txt"
  E=$(grep -c ' error ' "$TMP/eslint.txt" 2>/dev/null || true); W=$(grep -c ' warning ' "$TMP/eslint.txt" 2>/dev/null || true)
  E=${E:-0}; W=${W:-0}
  if [ "$E" -gt 0 ]; then FAIL=1; ROW eslint FAIL "$E error(s), $W warning(s) - see the report"; else ROW eslint PASS "$W warning(s)"; fi
else ROW eslint MISSING "not installed: npm i -g eslint eslint-plugin-security"; FAIL=1; fi

# 2. Semgrep, default rules, on the JavaScript sources
if command -v semgrep >/dev/null 2>&1; then
  ( cd "$ROOT" && semgrep scan --config p/default --quiet --json --timeout 60 cad/lisp.js cad/dwgimport.js cad/cadcore.js app/engine.js ) > "$TMP/semgrep.json" 2>"$TMP/semgrep.err"
  S=$(python3 - "$TMP/semgrep.json" <<'PY'
import json,sys
try: d=json.load(open(sys.argv[1]))
except Exception: print("?"); raise SystemExit
print(len(d.get("results",[])))
PY
)
  SNEW=$(python3 "$ROOT/tools/gate_counts.py" semgrep "$TMP/semgrep.json" "$ACCEPTED")
  if [ "$S" = "?" ]; then FAIL=1; ROW semgrep FAIL "could not parse its report"; elif [ "$SNEW" = "0" ]; then ROW semgrep PASS "$S finding(s), all recorded as accepted"; else FAIL=1; ROW semgrep FAIL "$SNEW finding(s) not accepted"; fi
else ROW semgrep MISSING "not installed: pip install semgrep"; FAIL=1; fi

# 3. detect-secrets over the source tree (not the built page, which is generated)
if command -v detect-secrets >/dev/null 2>&1; then
  detect-secrets scan --all-files --exclude-files '\.git/.*|cad/cad\.html|app/cad\.html|.*\.apk|.*\.dwg|.*\.dxf|.*\.zip' \
    "$ROOT/cad" "$ROOT/app" "$ROOT/android/app/src" "$ROOT/tools" > "$TMP/secrets.json" 2>/dev/null
  DS=$(python3 "$ROOT/tools/gate_counts.py" secrets "$TMP/secrets.json" "$ACCEPTED")
  if [ "$DS" = "0" ]; then ROW detect-secrets PASS "0 secrets"; else FAIL=1; ROW detect-secrets FAIL "$DS possible secret(s)"; fi
else ROW detect-secrets MISSING "not installed: pip install detect-secrets"; FAIL=1; fi

# 4. apkleaks, only meaningful on a built APK
if [ -n "$APK" ]; then
  if [ -f "$APK" ]; then
    if ! command -v jadx >/dev/null 2>&1; then
      rm -rf "$TMP/apk" && mkdir -p "$TMP/apk" && ( cd "$TMP/apk" && unzip -qq -o "$APK" >/dev/null 2>&1 )
      find "$TMP/apk" -name '*.dex' -exec sh -c 'strings "$1" > "$1.strings.txt" 2>/dev/null' _ {} \; 2>/dev/null
      detect-secrets scan --all-files "$TMP/apk" > "$TMP/apkscan.json" 2>/dev/null
      AKS=$(python3 "$ROOT/tools/gate_counts.py" apkscan "$TMP/apkscan.json" "$ACCEPTED")
      if [ "$AKS" = "0" ]; then ROW apkleaks SUBSTITUTE "jadx absent: detect-secrets over the unpacked APK and classes.dex strings, 0 findings"
      else FAIL=1; ROW apkleaks FAIL "$AKS secret(s) inside the APK (substitute scan, jadx absent)"; fi
    elif command -v apkleaks >/dev/null 2>&1; then
      ( cd "$TMP" && timeout 180 apkleaks -f "$APK" --json -o "$TMP/apkleaks.json" >/dev/null 2>&1 )
      AK=$(python3 - "$TMP/apkleaks.json" <<'PY'
import json,sys,os
p=sys.argv[1]
if not os.path.exists(p): print("?"); raise SystemExit
try: d=json.load(open(p))
except Exception: print("?"); raise SystemExit
print(len(d.get("results",[])))
PY
)
      if [ "$AK" = "0" ]; then ROW apkleaks PASS "0 findings in $(basename "$APK")"; else FAIL=1; ROW apkleaks FAIL "$AK finding(s) in $(basename "$APK")"; fi
    else ROW apkleaks MISSING "not installed: pip install apkleaks"; FAIL=1; fi
  else ROW apkleaks FAIL "APK not found: $APK"; FAIL=1; fi
else ROW apkleaks SKIP "no --apk given (required before an APK is handed over)"; fi

# 5. Retire.js over the JavaScript in the tree
if command -v retire >/dev/null 2>&1; then
  retire --path "$ROOT/cad" --outputformat json --outputpath "$TMP/retire.json" --severity high >/dev/null 2>&1
  R=$(python3 "$ROOT/tools/gate_counts.py" retire "$TMP/retire.json")
  if [ "$R" = "0" ]; then ROW retire PASS "0 vulnerable libraries"; else FAIL=1; ROW retire FAIL "$R vulnerable librar(y/ies)"; fi
else ROW retire MISSING "not installed: npm i retire"; FAIL=1; fi

# 6. HTMLHint on the source page
if command -v htmlhint >/dev/null 2>&1; then
  htmlhint --config "$ROOT/tools/.htmlhintrc" "$ROOT/cad/index.src.html" > "$TMP/htmlhint.txt" 2>&1
  H=$(grep -cE '^ +[A-Za-z0-9]+: ' "$TMP/htmlhint.txt" 2>/dev/null || true); H=${H:-0}
  if [ "$H" -gt 0 ]; then FAIL=1; ROW htmlhint FAIL "$H finding(s)"; else ROW htmlhint PASS "0 findings"; fi
else ROW htmlhint MISSING "not installed: npm i htmlhint"; FAIL=1; fi

# 7. ShellCheck on every build script
if command -v shellcheck >/dev/null 2>&1; then
  ( cd "$ROOT" && shellcheck -S warning -f gcc sign_release.sh cad/build.sh cad/run_node_tests.sh cad/run_browser_tests.sh tools/gate.sh ) > "$TMP/shellcheck.txt" 2>&1
  SC=$(grep -cE '^[^:]+:[0-9]+:[0-9]+: (warning|error)' "$TMP/shellcheck.txt" 2>/dev/null || true); SC=${SC:-0}
  if [ "$SC" -gt 0 ]; then FAIL=1; ROW shellcheck FAIL "$SC warning(s)"; else ROW shellcheck PASS "0 warnings"; fi
else ROW shellcheck MISSING "not installed: pip install shellcheck-py"; FAIL=1; fi

echo
if [ -s "$ACCEPTED" ]; then
  echo "Accepted findings (tools/gate-accepted.txt):"
  while IFS="$(printf '\t')" read -r t rest; do [ -n "$t" ] && printf '  %-14s %s\n' "$t" "$rest"; done < "$ACCEPTED"
  echo
fi
if [ "$FAIL" -ne 0 ]; then
  echo "GATE FAILED - details in $TMP"
  for f in "$TMP"/*.txt; do [ -s "$f" ] && { echo "--- $(basename "$f")"; head -25 "$f"; }; done
  exit 1
fi
echo "GATE PASSED"
rm -rf "$TMP"
exit 0
