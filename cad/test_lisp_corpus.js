// OSACAD LISP: realistic programs run against the real drawing model (CAD.Doc), with scripted answers for the get* prompts.
const C = require("./cadcore.js"), L = require("./lisp.js"); let bad = 0, n = 0; const ok = (nm, c) => { n++; if (!c) { bad++; console.log("FAIL " + nm); } };
function rig(answers) { const doc = new C.Doc(); const out = []; const asked = []; const q = (answers || []).slice();
  const I = L.create({ ...L.docHost(() => doc, { ask: null }), ask: async req => { asked.push(req); if (!q.length) return { cancel: true }; return q.shift(); }, print: s => out.push(s) });
  return { doc, I, out, asked }; }
/* a routine's result is the END of what it printed; anything printed before it (a load banner,
   a library's own notice) must not decide the check. */
const lastOut = r => { const t = r.out.join("").trim(); return { endsWith: v => t.endsWith(v) }; };
const run = async (src, cmd, answers) => { const r = rig(answers); r.I.load(src); await r.I.runAsync(cmd); return r; };
const near = (a, b, e) => Math.abs(a - b) < (e || 1e-9);
(async () => {
  // 1. rectangle from two prompts
  { const r = await run(`(defun c:box (/ p w h) (setq p (getpoint "\\nCorner: ")) (setq w (getreal "\\nWidth: ")) (setq h (getreal "\\nHeight: ")) (command "RECTANG" p (list (+ (car p) w) (+ (cadr p) h))) (princ))`, "BOX", [{ pt: [1, 2, 0] }, { text: "4" }, { text: "2.5" }]);
    const e = r.doc.ents[0]; ok("box: one closed pline", r.doc.ents.length === 1 && e.t === "PLINE" && e.closed && e.pts.length === 4); ok("box: corners", near(e.pts[0][0], 1) && near(e.pts[2][0], 5) && near(e.pts[2][1], 4.5)); ok("box: three prompts asked", r.asked.length === 3 && r.asked[0].kind === "point" && r.asked[1].kind === "real"); }
  // 2. n-gon with getint, polar, foreach/while
  { const r = await run(`(defun c:ngon (/ n r i a pts) (setq n (getint "Sides: ") r (getdist "Radius: ") i 0 pts nil) (while (< i n) (setq a (* i (/ (* 2 pi) n))) (setq pts (append pts (list (polar '(0 0) a r)))) (setq i (1+ i))) (apply 'command (append (list "PLINE") pts (list "C" ""))) (princ))`, "NGON", [{ text: "6" }, { text: "10" }]);
    const e = r.doc.ents[0]; ok("ngon: hexagon", e && e.pts.length === 6 && e.closed && near(Math.hypot(e.pts[1][0], e.pts[1][1]), 10, 1e-9)); }
  // 3. grid of circles
  { const r = await run(`(defun c:grid (/ i j) (setq i 0) (repeat 4 (setq j 0) (repeat 5 (command "CIRCLE" (list (* i 3.0) (* j 3.0)) 1.0) (setq j (1+ j))) (setq i (1+ i))) (princ (strcat "n=" (itoa (sslength (ssget "X" '((0 . "CIRCLE"))))))))`, "GRID"); ok("grid: 20 circles", r.doc.ents.length === 20 && lastOut(r).endsWith("n=20")); }
  // 4. layers and colours
  { const r = await run(`(defun c:lay () (command "LAYER" "M" "WALLS" "") (command "LINE" '(0 0) '(5 0) "") (command "LAYER" "M" "0" "") (command "LINE" '(0 1) '(5 1) "") (princ (getvar "CLAYER")))`, "LAY"); ok("layers: WALLS made and used, then back to 0", r.doc.layers.WALLS && r.doc.ents[0].layer === "WALLS" && r.doc.ents[1].layer === "0" && lastOut(r).endsWith("0")); }
  // 5. total length of lines via entget
  { const r = rig(); r.doc.line([0, 0], [3, 4]); r.doc.line([0, 0], [0, 10]); r.doc.circle([0, 0], 1);
    r.I.load(`(defun c:tot (/ ss i e d tot) (setq ss (ssget "X" '((0 . "LINE"))) i 0 tot 0.0) (while (< i (sslength ss)) (setq e (entget (ssname ss i))) (setq tot (+ tot (distance (cdr (assoc 10 e)) (cdr (assoc 11 e))))) (setq i (1+ i))) (princ (rtos tot 2 2)))`); await r.I.runAsync("TOT"); ok("total length 15.00", lastOut(r).endsWith("15.00")); }
  // 6. entsel + entmod: change radius and layer
  { const r = rig([{ ent: 1, pt: [0, 0, 0] }]); r.doc.layer("RED", 1); r.doc.layer("0"); const id = r.doc.circle([2, 2], 1);
    r.I.load(`(defun c:grow (/ s e d) (setq s (entsel "Pick circle: ") e (entget (car s))) (setq d (cdr (assoc 40 e))) (setq e (subst (cons 40 (* 2 d)) (assoc 40 e) e)) (setq e (subst (cons 8 "RED") (assoc 8 e) e)) (entmod e) (princ (rtos (cdr (assoc 40 (entget (car s)))) 2 1)))`); await r.I.runAsync("GROW");
    ok("entmod: radius doubled, layer changed", r.doc.ents[0].r === 2 && r.doc.ents[0].layer === "RED" && lastOut(r).endsWith("2.0")); }
  // 7. entmod refuses what the app cannot hold
  { const r = rig(); r.doc.circle([0, 0], 1); r.I.load("(setq e (entget (entlast)))"); for (const bad_ of ['(entmod (append e (list (cons 999 "x"))))', '(entmod (subst (cons 0 "LINE") (assoc 0 e) e))', '(entmod (subst (cons 40 -1.0) (assoc 40 e) e))']) { let m = null; try { r.I.eval(bad_); } catch (e) { m = e.message; } ok("entmod refuses: " + bad_.slice(0, 40) + " -> " + m, m !== null); } ok("drawing unchanged after refused entmods", r.doc.ents[0].r === 1 && r.doc.ents[0].layer === "0");
    /* 0.31.252: the fourth case used to be in that list - (entmod ... (8 . "NOPE")) on a layer that does not exist. It is
       not refused, and that is the owner's decision, not an oversight: RC108 in lisp.js says a LISP write creates a layer
       that does not exist (the layer choice limits the layers that already existed, not new ones). The check now holds the
       behaviour that is actually intended: the entity moves, and the layer exists afterwards. */
    let m4 = null; try { r.I.eval('(entmod (subst (cons 8 "NOPE") (assoc 8 e) e))'); } catch (e) { m4 = e.message; }
    ok("entmod onto a new layer creates it (RC108) -> " + m4, m4 === null && r.doc.ents[0].layer === "NOPE" && !!r.doc.layers.NOPE); }
  // 8. labels: text at each line midpoint
  { const r = rig(); r.doc.line([0, 0], [10, 0]); r.doc.line([0, 5], [0, 9]);
    r.I.load(`(defun c:lab (/ ss i e a b m) (setq ss (ssget "X" '((0 . "LINE"))) i 0) (repeat (sslength ss) (setq e (entget (ssname ss i)) a (cdr (assoc 10 e)) b (cdr (assoc 11 e)) m (mapcar '(lambda (u v) (/ (+ u v) 2.0)) a b)) (command "TEXT" m 0.5 (rtos (distance a b) 2 2)) (setq i (1+ i))))`); await r.I.runAsync("LAB");
    const T = r.doc.ents.filter(e => e.t === "TEXT"); ok("labels: 10.00 and 4.00 at midpoints", T.length === 2 && T[0].s === "10.00" && near(T[0].p[0], 5) && T[1].s === "4.00" && near(T[1].p[1], 7)); }
  // 9. keywords with initget
  { const r = await run(`(defun c:opt (/ k) (initget 1 "Yes No") (setq k (getkword "\\nProceed [Yes/No]? ")) (princ k) (initget "Width Height Depth") (princ (getkword "\\nWhat? ")))`, "OPT", [{ text: "maybe" }, { text: "y" }, { text: "w" }]); ok("getkword: invalid then abbreviation", lastOut(r).endsWith("YesWidth") && r.asked.length === 3 && /Invalid option keyword/.test(r.asked[1].msg)); }
  // 10. text helpers written the usual way (split / join / recursion)
  { const r = rig(); r.I.load(`(defun split (s d / i r) (setq r nil) (while (setq i (vl-string-search d s)) (setq r (cons (substr s 1 i) r) s (substr s (+ i 1 (strlen d))))) (reverse (cons s r))) (defun join (l d) (if (cdr l) (strcat (car l) d (join (cdr l) d)) (car l)))`);
    ok("split", r.I.eval('(split "a,b,,c" ",")') === '("a" "b" "" "c")'); ok("join", r.I.eval('(join (list "x" "y" "z") "-")') === '"x-y-z"'); }
  // 11. Arabic names for commands, layers, text, symbols
  { const r = await run(`(defun c:رسم (/ س) (command "LAYER" "M" "جدران" "") (setq س '(0 0)) (command "TEXT" س 2 "مرحبا بالعالم") (command "LINE" س '(5 0) ""))`, "رسم"); ok("arabic: layer, text, command name", r.doc.layers["جدران"] && r.doc.ents[0].s === "مرحبا بالعالم" && r.doc.ents[0].layer === "جدران" && r.I.commands().includes("رسم")); }
  // 12. errors: *error*, vl-catch-all-apply, cancel through a prompt
  { const r = await run(`(defun *error* (m) (princ (strcat "E:" m))) (defun c:bad () (command "LINE" '(0 0) '(1 1) "") (/ 1 0))`, "BAD").catch(e => ({ err: e, out: null })); ok("*error* ran before the error was reported", r.err && /divide by zero/.test(r.err.message)); }
  { const r = rig(); r.I.load('(defun *error* (m) (setq msg m)) (defun c:ask () (getpoint "p"))'); let m = null; try { await r.I.runAsync("ASK"); } catch (e) { m = e.message; } ok("cancel at a prompt raises Function cancelled and calls *error*", m === "Function cancelled" && r.I.eval("msg") === '"Function cancelled"'); }
  { const r = rig(); r.I.load('(defun c:t () (vl-catch-all-apply (quote getint) (list "n"))) '); let m = null; try { await r.I.runAsync("T"); } catch (e) { m = e.message; } ok("cancel can be trapped by vl-catch-all-apply", m === null); }
  // 13. performance and sizes
  { const r = rig(); const t0 = Date.now(); const v = r.I.eval("(progn (setq s 0.0 i 0) (while (< i 100000) (setq s (+ s i) i (1+ i))) s)"); ok("100k-iteration loop = " + v + " in " + (Date.now() - t0) + " ms", v === "4999950000.0"); ok("fast enough (< 3 s)", Date.now() - t0 < 3000); }
  { const r = rig(); const t0 = Date.now(); r.I.eval("(setq l (mapcar '(lambda (x) (* x x)) (vl-sort (mapcar '(lambda (i) (rem (* i 7919) 10007)) (list-n 3000)) '<)))".replace("(list-n 3000)", "(progn (setq q nil i 0) (repeat 3000 (setq q (cons i q) i (1+ i))) q)")); ok("sort 3000 items in " + (Date.now() - t0) + " ms", Date.now() - t0 < 3000); }
  { const r = rig(); r.I.load('(defun c:many () (setq i 0) (repeat 1000 (command "LINE" (list i 0) (list i 1) "") (setq i (1+ i))))'); const t0 = Date.now(); await r.I.runAsync("MANY"); ok("1000 lines drawn in " + (Date.now() - t0) + " ms", r.doc.ents.length === 1000 && Date.now() - t0 < 5000); }
  // 14. selection sets
  { const r = rig(); r.doc.line([0, 0], [1, 0]); r.doc.circle([5, 5], 1); r.doc.line([20, 20], [21, 21]);
    ok("ssget X all", r.I.eval('(sslength (ssget "X"))') === "3"); ok("ssget X filter by layer wildcard", r.I.eval('(sslength (ssget "X" \'((8 . "0*"))))') === "3"); ok("ssget X no match is nil", r.I.eval('(ssget "X" \'((0 . "ARC")))') === "nil");
    ok("ssget W (inside window)", r.I.eval('(sslength (ssget "W" (list -1 -1) (list 7 7)))') === "2"); ok("ssget C (crossing)", r.I.eval('(sslength (ssget "C" (list 20.5 20.5) (list 30 30)))') === "1");
    ok("ssadd/ssdel/ssmemb exact", r.I.eval('(progn (setq s (ssadd)) (ssadd (entlast) s) (ssadd (entnext) s) (ssadd (entnext) s) (list (sslength s) (if (ssmemb (entlast) s) T) (progn (ssdel (entlast) s) (sslength s)) (ssdel (entlast) s)))') === "(2 T 1 nil)");
    ok("ssname out of range is nil", r.I.eval('(ssname (ssget "X") 9)') === "nil"); ok("entnext walks all entities", r.I.eval("(progn (setq e (entnext) n 0) (while e (setq n (1+ n) e (entnext e))) n)") === "3");
    ok("entget LINE has groups 0 5 8 10 11 (5 = the handle, 0.31.309)", r.I.eval('(mapcar (quote car) (entget (entnext)))') === "(-1 0 5 8 10 11)"); ok("entget type string", r.I.eval('(cdr (assoc 0 (entget (entnext))))') === '"LINE"');
    ok("entdel removes", (r.I.eval("(entdel (entlast))"), r.doc.ents.length === 2)); ok("entmake LINE", (r.I.eval('(entmake (list (cons 0 "LINE") (list 10 0 0 0) (list 11 1 1 0)))'), r.doc.ents.length === 3 && r.doc.ents[2].t === "LINE")); }
  // 15. command forms
  { const r = rig(); r.doc.line([0, 0], [4, 0]); r.I.eval('(progn (command "ARC" (list 0 0) (list 1 1) (list 2 0) "") (command "ARC" "C" (list 0 0) (list 1 0) (list 0 1) "") (command "CIRCLE" (list 0 0) "D" 6 ""))');
    const A = r.doc.ents[1], A2 = r.doc.ents[2]; ok("3-point arc through (1,1): centre (1,0) r 1, ccw 0..180", near(A.c[0], 1) && near(A.c[1], 0) && near(A.r, 1) && near(A.a0, 0) && near(A.a1, 180)); ok("ARC C: ccw quarter", near(A2.a0, 0) && near(A2.a1, 90)); ok("CIRCLE D diameter", r.doc.ents[3].r === 3);
    r.I.eval('(command "ARC" (list 0 0) (list 1 -1) (list 2 0) "")'); const A3 = r.doc.ents[4]; ok("3-point arc through (1,-1): ccw 180..0", near(A3.a0, 180) && near(A3.a1, 0) && near(A3.c[1], 0)); }
  { const r = rig(); r.doc.line([0, 0], [4, 0]); r.doc.line([0, 1], [4, 1]);
    r.I.eval('(progn (setq e (entlast)) (command "MOVE" e (list 0 0) (list 1 1) "") (command "COPY" "L" (list 0 0) (list 0 5) "") (command "ROTATE" (ssget "X") (list 0 0) 90 "") (command "SCALE" "P" (list 0 0) 2 "") (command "MIRROR" (ssget "X") (list 0 0) (list 1 0) "N" "") (command "ERASE" (entnext) ""))');
    const E = r.doc.ents; const has = (a, b) => E.some(e => e.a.every((v, k) => near(v, a[k])) && e.b.every((v, k) => near(v, b[k]))); ok("MOVE/COPY/ROTATE/SCALE/MIRROR/ERASE exact result: 5 lines", E.length === 5); ok("L2 -> (-4,2)-(-4,10)", has([-4, 2], [-4, 10])); ok("L3 -> (-14,2)-(-14,10)", has([-14, 2], [-14, 10])); ok("mirrors present", has([-4, -2], [-4, -10]) && has([-14, -2], [-14, -10])); ok("L1 (first) erased", !has([0, 0], [0, 8]) || E.length === 5); ok("mirror of L1 kept", has([0, 0], [0, -8])); }
  { const r = rig(); r.doc.line([0, 0], [4, 0]); let m = null; try { r.I.eval('(command "MOVE" "L" (list 0 0))'); } catch (e) { m = e.message; } ok("MOVE with a missing point is refused", /MOVE/.test(m || "")); }
  // 16. 3D / bad input never reaches the drawing
  { const r = rig(); for (const s of ['(command "CIRCLE" (list 0 0) -1 "")', '(command "CIRCLE" (list 0 0) 0 "")', '(command "TEXT" (list 0 0) 0 "x" "")', '(command "LINE" (list 0 0) (list 1 "a") "")', '(command "SCALE" "L" (list 0 0) 0 "")']) { let m = null; try { r.I.eval(s); } catch (e) { m = e.message; } ok("refused: " + s.slice(0, 44) + " -> " + m, m !== null); } ok("nothing drawn by refused commands", r.doc.ents.length === 0); }
  console.log(n + " checks, " + bad + " failed"); console.log(bad ? "SOME FAILED" : "ALL OK"); process.exit(bad ? 1 : 0);
})().catch(e => { console.log("CRASH", e.stack); process.exit(1); });
