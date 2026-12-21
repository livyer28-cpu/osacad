#!/bin/sh
# Run a list of browser tests one at a time, tallying PASS/FAIL per file. Resumable: files already recorded in
# $DONE are skipped, so a run that hits the time budget continues by running this again.
# Usage: sh run_browser_tests.sh <list-file> [budget_seconds]
cd "$(dirname "$0")" || exit 1
LIST=${1:?list file}
BUDGET=${2:-100}
LOG=/tmp/browsersweep.log
DONE=/tmp/browsersweep.done
touch "$LOG" "$DONE"
START=$(date +%s)
TOTAL=$(grep -c . "$LIST")
for f in $(cat "$LIST"); do
  grep -qxF "$f" "$DONE" && continue
  NOW=$(date +%s)
  [ $((NOW - START)) -ge "$BUDGET" ] && break
  out=$(timeout 60 node "$f" 2>&1)
  rc=$?
  p=$(printf '%s\n' "$out" | grep -c '^PASS')
  fa=$(printf '%s\n' "$out" | grep -c '^FAIL')
  if [ "$p" -eq 0 ] && [ "$fa" -eq 0 ]; then
    printf '%s CRASH rc=%s :: %s\n' "$f" "$rc" "$(printf '%s\n' "$out" | tail -2 | tr '\n' ' ')" >> "$LOG"
  else
    printf '%s PASS=%s FAIL=%s\n' "$f" "$p" "$fa" >> "$LOG"
  fi
  printf '%s\n' "$f" >> "$DONE"
done
echo "recorded $(wc -l < "$DONE") of $TOTAL"
