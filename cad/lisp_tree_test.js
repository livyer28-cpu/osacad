/* Tests for lisp.js - the interpreter the app is wired to. This is the reference suite for that file; the suite for the
   newer standalone engine (lisp_engine.js) is lisp_engine_test.js and is separate.  Run: node lisp_tree_test.js
   Every check compares with a value worked out here in JS, not by running the engine twice.
   Honest limits: the drawing is the small test double in lisp_tree_host.js. The OFFSET section here checks only what lisp.js hands to the host;
   the OFFSET geometry is covered by offsetat_test.js, which runs on a verbatim extract of cadcore.js and geomod.js, not on the app's own wiring. */
'use strict';
const { makeTreeStub, LISP } = require('./lisp_tree_host.js');
let pass = 0, fail = 0; const sec = {};
const ok = (s, name, cond, got) => { sec[s] = sec[s] || { p: 0, f: 0 }; if (cond) { pass++; sec[s].p++; } else { fail++; sec[s].f++; console.log('FAIL [' + s + '] ' + name + '  got: ' + String(got).slice(0, 220)); } };
const run = async (st, src) => { try { return { v: await st.engine.evalAsync(src) }; } catch (e) { return { e: e.message }; } };
const J = JSON.stringify;

(async () => {
  /* ---- COMMAND INSERT ---- */
  { const S = 'insert'; const st = makeTreeStub();
    let r = await run(st, '(progn (command "_.INSERT" "B1" \'(3.0 4.0) 2 2 30) (list (cdr (assoc 0 (entget (entlast)))) (cdr (assoc 2 (entget (entlast)))) (cdr (assoc 41 (entget (entlast))))))');
    ok(S, 'block B1 at scale 2, rotation 30 is inserted', !r.e && /INSERT.*B1.*2/.test(r.v), J(r));
    ok(S, 'the host received point (3 4), scale 2, rotation 30', J(st.doc.calls[0]) === J(['insert', 'B1', [3, 4], 2, 30]), J(st.doc.calls[0]));
    // the command after INSERT must RUN (it used to be read as INSERT arguments and dropped, so the erase never happened)
    const n0 = st.doc.ents.length;
    r = await run(st, '(command "-insert" "B1" "7,8" 1 1 0 "erase" "L" "")');
    ok(S, '(-insert ... "erase" "L" "") inserts and then erases it again: entity count unchanged', !r.e && st.doc.ents.length === n0, J(r) + ' ' + st.doc.ents.length + ' vs ' + n0);
    r = await run(st, '(command "-insert" "B1" "7,8" 1 1 0 "frobnicate")'); ok(S, 'a command after INSERT that does not exist is an error, not silence', /frobnicate|not supported/i.test(r.e || ''), J(r));
    r = await run(st, '(command "-insert" "B1" "7,8" 1 1 0 5.0)'); ok(S, 'an extra number after the rotation is refused', !!r.e, J(r));
    r = await run(st, '(command "-insert" "NOPE" "0,0" 1 1 0)'); ok(S, 'unknown block: explicit, names the block', /unknown block: NOPE/.test(r.e || ''), J(r));
    r = await run(st, '(command "-insert" "B1" "0,0" 1 2 0)'); ok(S, 'X scale different from Y scale is refused', /not uniform/.test(r.e || ''), J(r));
    r = await run(st, '(command "-insert" "B1" "0,0" -1 -1 0)'); ok(S, 'scale <= 0 refused', /greater than zero/.test(r.e || ''), J(r));
    r = await run(st, '(command "-insert" "B1" "zero" 1 1 0)'); ok(S, 'a bad point is refused', /insertion point is required/.test(r.e || ''), J(r));
    const n1 = st.doc.ents.length;
    for (const [lbl, src] of [['no scale, no rotation', '(command "-insert" "B1" "0,0")'], ['no rotation', '(command "-insert" "B1" "0,0" 1 1)'], ['X scale only', '(command "-insert" "B1" "0,0" 2)']]) {
      r = await run(st, src); ok(S, lbl + ': refused (a missing value is not assumed), nothing inserted', /not assumed/.test(r.e || '') && st.doc.ents.length === n1, J(r)); }
  }
  /* ---- COMMAND OFFSET: argument layer only ---- */
  { const S = 'offset (argument layer; the geometry is tested by offsetat_test.js)'; const st = makeTreeStub();
    let r = await run(st, '(progn (setq e (ssname (ssget "X" \'((0 . "LINE"))) 0)) (command "_.OFFSET" 2.0 e \'(3.0 4.0) ""))');
    ok(S, 'host.offsetAt got (line e1, 2.0, point (3 4))', !r.e && J(st.doc.calls.filter(c => c[0] === 'offsetAt')[0]) === J(['offsetAt', 'e1', 2, [3, 4]]), J(r) + J(st.doc.calls));
    r = await run(st, '(command "_.OFFSET" 0.0 e \'(3.0 4.0) "")'); ok(S, 'distance 0 refused', /greater than zero/.test(r.e || ''), J(r));
    { const n = st.doc.calls.length; r = await run(st, '(command "_.OFFSET" -2.0 e \'(3.0 4.0) "")'); ok(S, 'a negative distance is refused (AutoCAD does not take one) and nothing reaches the host; it used to be silently turned positive', /greater than zero/.test(r.e || '') && st.doc.calls.length === n, J(r)); }
    { const keep = st.doc.offsetAt; st.doc.offsetAt = () => { throw new Error('offset: the side point is on the entity, so it has no side'); };
      r = await run(st, '(command "_.OFFSET" 2.0 e \'(3.0 0.0) "")'); st.doc.offsetAt = keep; ok(S, 'an error from the host (a refused side point, a collapsed shape) reaches the program unchanged', /no side/.test(r.e || ''), J(r)); }
    r = await run(st, '(command "_.OFFSET" "T" e \'(3.0 4.0) "")'); ok(S, 'the Through option is refused with the correct form', /use \(command/.test(r.e || ''), J(r));
    r = await run(st, '(command "_.OFFSET" 2.0 e)'); ok(S, 'no side point refused', /use \(command/.test(r.e || ''), J(r));
  }
  /* ---- ssget operators ---- */
  { const S = 'ssget filters'; const st = makeTreeStub(); st.doc.pline([[0, 0], [5, 0], [5, 5]], true); st.doc.pline([[0, 10], [5, 10], [5, 15]], false);
    const q = async f => { const r = await run(st, '(ssget "X" \'(' + f + '))'); return r.e ? 'ERR ' + r.e : r.v; };
    const n = async f => { const r = await run(st, '(sslength (ssget "X" \'(' + f + ')))'); return r.e ? 'ERR ' + r.e : r.v; };
    // data: one closed PLINE (group 70 = 1), one open (70 = 0), circle r=2, text h=2, a line
    ok(S, '"&": (70 . 1) matches the closed polyline only', await n('(0 . "LWPOLYLINE") (-4 . "&") (70 . 1)') === '1');
    ok(S, '"&" is "value AND mask not zero": (70 . 3) matches the closed polyline (1 AND 3 = 1); the old "all bits" test said no', await n('(0 . "LWPOLYLINE") (-4 . "&") (70 . 3)') === '1');
    ok(S, '"&=" is "all mask bits set": (70 . 3) matches nothing', await q('(0 . "LWPOLYLINE") (-4 . "&=") (70 . 3)') === 'nil');
    ok(S, '"&=" (70 . 1) matches the closed polyline', await n('(0 . "LWPOLYLINE") (-4 . "&=") (70 . 1)') === '1');
    ok(S, '"&" (70 . 80) matches nothing (bits 16 and 64 are not set)', await q('(0 . "LWPOLYLINE") (-4 . "&") (70 . 80)') === 'nil');
    ok(S, '"<>" (70 . 0): the closed polyline', await n('(0 . "LWPOLYLINE") (-4 . "<>") (70 . 0)') === '1');
    ok(S, 'the MIDLEN filter shape <NOT <AND POLYLINE & 80 AND> NOT> keeps all 4 curves', await n('(0 . "ARC,CIRCLE,LINE,*POLYLINE") (-4 . "<NOT") (-4 . "<AND") (0 . "POLYLINE") (-4 . "&") (70 . 80) (-4 . "AND>") (-4 . "NOT>")') === '4');
    ok(S, 'an entity without the group does not match "&" (a LINE has no 70)', await q('(0 . "LINE") (-4 . "&") (70 . 1)') === 'nil');
    { const r = await run(st, '(ssget "X" \'((0 . "LWPOLYLINE") (-4 . "&") (70 . 1.0)))'); ok(S, 'a real mask is refused by name', /integer mask/.test(r.e || ''), J(r)); }
    ok(S, 'a number with NO operator compares as a number: (70 . 1) selects the closed polyline (it selected nothing)', await n('(0 . "LWPOLYLINE") (70 . 1)') === '1');
    ok(S, '(40 . 2.0) selects circle r=2 and text h=2', await n('(40 . 2.0)') === '2');
    ok(S, '(5 . "2B") selects the circle by handle', await n('(5 . "2B")') === '1');
    ok(S, '(-4 . ">") (40 . 2.0) selects nothing', await q('(-4 . ">") (40 . 2.0)') === 'nil');
    ok(S, '"!=" on text means not equal: (0 . "LINE") (8 . "WALLS") (-4 . "!=") keeps the line count right', await n('(-4 . "!=") (0 . "CIRCLE")') === String(st.doc.ents.length - 1));
    { const r = await run(st, '(ssget "X" \'((48 . 1.0)))'); ok(S, 'a group the engine cannot report is refused, and the message lists the real list', /group 48 is not supported \(0, 1, 2, 5, 6, 7, 8, 39, 40, 62, 70, 410 only\)/.test(r.e || ''), J(r)); }
  }
  /* ---- load ---- */
  { const S = 'load'; const files = { 'a.lsp': '(setq *from-a* 41) (defun a-fn (x) (+ x *from-a*)) (load "b.lsp") 99', 'b.lsp': '(setq *from-b* (a-fn 1))', 'loop1.lsp': '(load "loop2.lsp")', 'loop2.lsp': '(load "loop1.lsp")', 'bad.lsp': '(setq *z* 1) (car 5)' };
    const st = makeTreeStub({ files });
    let r = await run(st, '(list (load "a.lsp") *from-a* *from-b* (a-fn 1))'); ok(S, 'same environment, nested load, last value returned', !r.e && r.v === '(99 41 42 42)', J(r));
    r = await run(st, '(load "A")'); ok(S, 'extension optional, case ignored', !r.e && r.v === '99', J(r));
    r = await run(st, '(load "C:/some/dir/a.lsp")'); ok(S, 'a path is reduced to the file name', !r.e && r.v === '99', J(r));
    r = await run(st, '(load "missing.lsp")'); ok(S, 'not found: error names the file', /file not found: missing\.lsp/.test(r.e || ''), J(r));
    r = await run(st, '(load "missing.lsp" "gone")'); ok(S, 'not found with on-failure returns it', !r.e && r.v === '"gone"', J(r));
    r = await run(st, '(load "loop1.lsp")'); ok(S, 'a load cycle stops with the chain', /circular load: LOOP1\.LSP -> LOOP2\.LSP -> LOOP1\.LSP/.test(r.e || ''), J(r));
    r = await run(st, '(load "bad.lsp" "never")'); ok(S, 'an error INSIDE the file is raised, not hidden by on-failure', /listp/.test(r.e || '') && !/never/.test(r.e || ''), J(r));
    r = await run(st, '(boundp (quote *z*))'); ok(S, 'what ran before that error stays', r.v === 'T', J(r));
    const st2 = makeTreeStub({ noLibrary: true }); r = await run(st2, '(load "a.lsp")'); ok(S, 'host without a library: explicit message', /no file library/.test(r.e || ''), J(r));
    r = await run(st, '(load "a.lsp" 1 2)'); ok(S, 'wrong argument count refused', /use \(load/.test(r.e || ''), J(r));
  }
  /* ---- safearray ---- */
  { const S = 'safearray'; const st = makeTreeStub(); const T = async (n, src, want) => { const r = await run(st, src); ok(S, n, !r.e && r.v === want, J(r)); };
    await T('2x3: dim 2, dim-2 bounds 0..2, dim-1 upper 1', '(progn (setq s (vlax-make-safearray 5 \'(0 . 1) \'(0 . 2))) (list (vlax-safearray-get-dim s) (vlax-safearray-get-l-bound s 2) (vlax-safearray-get-u-bound s 2) (vlax-safearray-get-u-bound s 1)))', '(2 0 2 1)');
    await T('put/get by (i j)', '(progn (vlax-safearray-put-element s 1 2 7.5) (vlax-safearray-put-element s 0 0 1.5) (list (vlax-safearray-get-element s 1 2) (vlax-safearray-get-element s 0 0) (vlax-safearray-get-element s 0 1)))', '(7.5 1.5 nil)');
    await T('->list nested, one list per row', '(vlax-safearray->list s)', '((1.5 nil nil) (nil nil 7.5))');
    await T('fill with nested rows, row-major', '(progn (vlax-safearray-fill s \'((1.0 2.0 3.0) (4.0 5.0 6.0))) (list (vlax-safearray-get-element s 1 0) (vlax-safearray-get-element s 0 2)))', '(4.0 3.0)');
    const bad = async (n, src, re) => { const r = await run(st, src); ok(S, n, re.test(r.e || ''), J(r)); };
    await bad('fill with the wrong shape is an error', '(vlax-safearray-fill s \'((1.0 2.0) (3.0 4.0)))', /does not match/);
    await bad('index out of range names the dimension', '(vlax-safearray-get-element s 2 0)', /out of range \(dimension 1\)/);
    await bad('too few indexes refused', '(vlax-safearray-get-element s 1)', /2 dimension/);
    await bad('dimension 3 of a 2-D array refused', '(vlax-safearray-get-l-bound s 3)', /dimension must be 1 to 2/);
    await T('3-D with lower bounds 1,0,5', '(progn (setq q (vlax-make-safearray 5 \'(1 . 2) \'(0 . 1) \'(5 . 6))) (vlax-safearray-put-element q 2 1 6 9.0) (list (vlax-safearray-get-dim q) (length (vlax-safearray->list q)) (vlax-safearray-get-element q 2 1 6) (vlax-safearray-get-element q 1 0 5)))', '(3 2 9.0 nil)');
    await T('1-D unchanged: bounds 3..5', '(progn (setq o (vlax-make-safearray 5 \'(3 . 5))) (vlax-safearray-put-element o 5 2.5) (list (vlax-safearray-get-dim o) (vlax-safearray-get-l-bound o 1) (vlax-safearray-get-element o 5) (vlax-safearray->list o)))', '(1 3 2.5 (nil nil 2.5))');
    await bad('an absurd size is refused, not allocated', '(vlax-make-safearray 5 \'(0 . 2000) \'(0 . 2000))', /more than 1000000/);
  }
  /* ---- ssnamex ---- */
  { const S = 'ssnamex'; const st = makeTreeStub(); const T = async (n, src, want) => { const r = await run(st, src); ok(S, n, !r.e && r.v === want, J(r)); };
    await T('3 records, (cadr (car ..)) is an ENAME, method is the INTEGER 0, mapcar cadr gives 3', '(progn (setq ss (ssget "X" \'((0 . "LINE,CIRCLE,TEXT")))) (list (length (ssnamex ss)) (type (cadr (car (ssnamex ss)))) (car (car (ssnamex ss))) (= 0 (car (car (ssnamex ss)))) (length (mapcar (quote cadr) (ssnamex ss)))))', '(3 ENAME 0 T 3)');
    await T('a record has the sub-index 0 in third place', '(nth 2 (car (ssnamex ss)))', '0');
    await T('(ssnamex ss 1): one record, the same entity as (ssname ss 1)', '(progn (setq x (ssnamex ss 1)) (list (length x) (eq (cadr (car x)) (ssname ss 1))))', '(1 T)');
    await T('index out of range: nil', '(list (ssnamex ss 3) (ssnamex ss -1))', '(nil nil)');
    await T('crossing selection: method 3, data -1', '(progn (setq w (ssget "C" \'(-1.0 -1.0) \'(20.0 20.0))) (list (car (car (ssnamex w))) (nth 3 (car (ssnamex w)))))', '(3 -1)');
    await T('window selection: method 2', '(progn (setq w2 (ssget "W" \'(-1.0 -1.0) \'(20.0 20.0))) (car (car (ssnamex w2))))', '2');
    { const r = await run(st, '(ssnamex 5)'); ok(S, 'not a selection set: bad argument type', /lselsetp: 5/.test(r.e || ''), J(r)); }
    let n = 0; const stp = makeTreeStub({ ask: async () => (++n === 1 ? { ent: 'e1', pt: [3, 4, 0] } : { enter: true }) });
    const r = await run(stp, '(car (ssnamex (ssget) 0))'); ok(S, 'pick: (1 ename 0 (0 (3.0 4.0 0.0))), method an integer', !r.e && /^\(1 <Entity name: e1> 0 \(0 \(3\.0 4\.0 0\.0\)\)\)$/.test(r.v), J(r));
  }
  /* ---- 32-bit integers (wrap) ---- */
  { const S = 'int32'; const st = makeTreeStub(); const w = x => { x = ((x % 4294967296) + 4294967296) % 4294967296; return x >= 2147483648 ? x - 4294967296 : x; };
    const T = async (src, want) => { const r = await run(st, src); ok(S, src + ' = ' + want, !r.e && r.v === want, J(r)); };
    await T('(+ 2147483647 1)', String(w(2147483648))); await T('(* 65536 65536)', '0'); await T('(1+ 2147483647)', String(w(2147483648)));
    await T('(- -2147483648 1)', String(w(-2147483649))); await T('(1- -2147483648)', '2147483647');
    await T('(* 123456789 987654321)', String(Number(BigInt.asIntN(32, 123456789n * 987654321n))));
    await T('(* 2147483647 2147483647)', String(Number(BigInt.asIntN(32, 2147483647n * 2147483647n))));
    await T('(+ 2147483647 1 1)', String(w(2147483649))); await T('(- -2147483648)', String(w(2147483648)));
    await T('(+ 2147483647 1.0)', '2147483648.0'); await T('(* 65536.0 65536)', '4294967296.0'); await T('(+ 100 23)', '123'); await T('(logand (+ 2147483647 1) 255)', '0');
  }
  console.log(); Object.keys(sec).forEach(k => console.log(k + ': ' + sec[k].p + ' pass, ' + sec[k].f + ' fail'));
  console.log('\nRESULT pass=' + pass + ' fail=' + fail); process.exit(fail ? 1 : 0);
})();
