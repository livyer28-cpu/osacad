# The corpus harness (one script, one set of numbers)

`corpus_harness.js` is the only thing either side quotes for the 440-file corpus. It needs node and the
handover pack, nothing else - no repository, no build.

```
node corpus_harness.js <pack-dir> <corpus-root> <requirements.tsv> [limit]
```

- `<pack-dir>`: a directory holding `engine/lisp.js`, `engine/cadcore.js`, `harness/stub_host.js`
  (the handover pack has exactly this shape).
- `<corpus-root>`: where the tsv paths resolve from (the unzipped corpus).
- `<requirements.tsv>`: one file path per line, first column - `data/blocked_files_requirements.tsv`.

It prints a header line, one line per bucket, then a per-file line `file<TAB>bucket<TAB>detail` so any
disagreement can be settled by diffing two runs file by file instead of arguing about totals.

## The seven buckets, one line each

| bucket | means |
| --- | --- |
| library, no command | the file defines no `(defun c:NAME)` once comments and string literals are removed |

**Checked, not assumed:** all 105 files in this bucket were inspected mechanically - none defines a `c:` command,
none registers one with `vlax-add-cmd`, none uses `defun-q`, and none calls `(command ...)`. They are support
libraries meant to be loaded beside a command file (odbx_fct, excell-files, totalLayouts, the utils-* family).
This bucket is not a failure and must not be read as one: the file did what it was written to do.
| completed | it had a command and the run reached the end with no error |
| needs user input | the run stopped at a prompt: the scripted user had no valid answer left, or the command cancelled |
| needs DCL/dialog | the source calls a DCL dialog (`load_dialog`/`new_dialog`/`action_tile`/`start_dialog`/`dcl_`) |
| missing name | the error is `no function definition: X` |
| unsupported function | the error is `X is not supported ...` |
| runtime error | any other error, including a per-file timeout (the detail column says TIMEOUT) |

## Precedence, so a file cannot be counted twice

1. No command in the file -> `library, no command`, whatever else it does.
2. The command ran to the end -> `completed`.
3. The file failed: a DCL call anywhere in its source makes it `needs DCL/dialog`, because that is a
   property of the file rather than of the error it happened to hit first.
4. Otherwise its single error decides, in this order: cancelled -> `needs user input`; `no function
   definition` -> `missing name`; `is not supported` -> `unsupported function`; dcl/dialog in the error
   text -> `needs DCL/dialog`; anything else -> `runtime error`.

## The scripted user is part of the measurement

A file that asks the user for something is driven by a scripted user, and the answers are a design choice
that changes the numbers: this one answers a selection prompt with a real entity that exists in the stub
drawing (`e1`), a keyword prompt with the first keyword the command offered, a point with (0,0,0), a
distance/number with 10, an angle with 0, a string with "A", and cancels after 200 answers. A harness that
cancels at the first prompt reports far fewer "needs user input" files and far more "runtime error" ones;
that difference is a harness difference, not an engine one, and it is why this script ships with the
corpus instead of everyone running their own.
