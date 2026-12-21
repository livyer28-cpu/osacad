#!/bin/sh
# Run every node test in cad/ one at a time, tallying PASS/FAIL lines per file. Resumable: a file that has already
# been recorded in $LOG.done is skipped, so a run that hits the time budget can be continued by running this again.
# Usage: sh run_node_tests.sh [budget_seconds]   (default 100)
cd "$(dirname "$0")" || exit 1
BUDGET=${1:-100}
LOG=/tmp/nodesweep.log
DONE=/tmp/nodesweep.done
touch "$LOG" "$DONE"
START=$(date +%s)
for f in test_*.js; do
  grep -qxF "$f" "$DONE" && continue
  NOW=$(date +%s)
  [ $((NOW - START)) -ge "$BUDGET" ] && break
  out=$(timeout 30 node "$f" 2>&1)
  rc=$?
  p=$(printf '%s\n' "$out" | grep -c '^PASS')
  fa=$(printf '%s\n' "$out" | grep -c '^FAIL')
  if [ "$rc" -ne 0 ] && [ "$p" -eq 0 ] && [ "$fa" -eq 0 ]; then
    printf '%s CRASH rc=%s\n' "$f" "$rc" >> "$LOG"
    printf '%s\n' "$out" | tail -3 >> "$LOG"
  else
    printf '%s PASS=%s FAIL=%s\n' "$f" "$p" "$fa" >> "$LOG"
  fi
  printf '%s\n' "$f" >> "$DONE"
done
echo "recorded $(wc -l < "$DONE") of $(ls test_*.js | wc -l) files"
