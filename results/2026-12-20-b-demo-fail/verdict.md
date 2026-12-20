# Demo: a job that fails must not stall the queue

- job: `2026-12-20-b-demo-fail`
- state: **failed**
- ran for: 0s
- finished: 2026-12-20T09:31:07+0200

## Definition of done
- FAIL exit code 2 (wanted 0)
- FAIL output contains 'BUILD SUCCESSFUL'

## Note
The job ran but its definition of done did not pass.

## Last output
```
pretending to build
```
