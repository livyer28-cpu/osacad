# job whose shell cannot start must fail cleanly

- job: `zz-bad-shell`
- state: **failed**
- ran for: 0s
- finished: 2026-12-20T09:35:12+0200

## Definition of done
- FAIL could not start: could not start the job: [Errno 13] Permission denied: 'powershell'

## Note
The job ran but its definition of done did not pass.

## Last output
```
could not start the job: [Errno 13] Permission denied: 'powershell'
```
