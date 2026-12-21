# LISP test suites

The outside programmer's `STRUCTURE.md` carries these rows. This tree has no `STRUCTURE.md`, so they are recorded here, verbatim from the patch that added the suites.

| layer | file |
|---|---|
| engine | `lisp_engine_test.js` — node suite for the standalone engine (lisp_engine.js), `node lisp_engine_test.js` |
| app interpreter | `lisp_tree_test.js` — node suite for `lisp.js`, the interpreter the app runs; uses `lisp_tree_host.js` (a test double of the drawing, no cadcore.js). OFFSET geometry is not covered. `node lisp_tree_test.js` |

## Tests

    node lisp_engine_test.js        # reads ./lisp_samples/*.lsp, prints PASS/FAIL lines (standalone engine only)
    node lisp_tree_test.js          # lisp.js, the interpreter the app is wired to; run both with every build
Both suites run inside `cad/build.sh` on every build, after the command-tree check; either one printing a failure stops the build.
