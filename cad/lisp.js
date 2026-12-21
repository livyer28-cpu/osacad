/* OSACAD AutoLISP subset: own interpreter (no eval of host code, no JS access). Not AutoLISP-compatible in general:
   see docs/LISP_COMPARISON.md for the exact supported list and the known differences. Unsupported functions throw "not supported". */
const LISP = (() => {
  class LErr extends Error { }      // an AutoLISP error: can be caught by vl-catch-all-apply and passed to *error*
  class Fatal extends Error { }     // step / depth / size limit: never caught by the program
  const FORM_LINE = new WeakMap(); /* list form -> the line it started on, for runtime error reports (audit F5) */
  const FORM_SRC = new WeakMap(); /* list form -> the file it was read from, so a runtime error can name the file too */
  let curSrc = ""; /* the file being read right now; "" for the command bar and for tests */
  const SYM = new Map(); const sym = n => { n = n.toUpperCase(); let s = SYM.get(n); if (!s) { s = { s: n }; SYM.set(n, s); } return s; };
  const isSym = x => !!x && typeof x === "object" && typeof x.s === "string";
  const NIL = null, isNil = x => x === null || x === undefined || (Array.isArray(x) && x.length === 0);
  const isReal = x => !!x && typeof x === "object" && "real" in x, isNum = x => typeof x === "number" || isReal(x), uv = x => isReal(x) ? x.real : x;
  const mk = (v, r) => (r && Number.isInteger(v)) ? { real: v } : v;
  const isStr = x => !!x && typeof x === "object" && "str" in x, str = s => ({ str: s });
  const isDl = x => !!x && typeof x === "object" && Array.isArray(x.dl);
  const isEn = x => !!x && typeof x === "object" && "en" in x, isSS = x => !!x && typeof x === "object" && Array.isArray(x.ss), isEO = x => !!x && typeof x === "object" && "eo" in x;
  const isFn = x => !!x && typeof x === "object" && x.fn === true;
  const isList = x => Array.isArray(x) || isDl(x);
  const I32 = 2147483647;
  const num2 = x => (typeof x === "number" && !Number.isInteger(x));
  const anyReal = a => a.some(x => isReal(x) || num2(x));
  const ENM = new Map(); const ename = id => { let e = ENM.get(id); if (!e) { e = { en: id }; ENM.set(id, e); } return e; };
  const esc = s => s.replace(/\\/g, "\\\\").replace(/"/g, "\\\"").replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t").replace(/\u001b/g, "\\e");
  const fmtReal = v => { if (!isFinite(v)) return String(v); let s = v.toFixed(6); if (Math.abs(v) >= 1e15 || (v !== 0 && Math.abs(v) < 1e-6)) { s = v.toExponential(6).replace(/\.?0+e/, "e"); return /\./.test(s.split("e")[0]) ? s : s.replace("e", ".0e"); } s = s.replace(/0+$/, ""); if (s.endsWith(".")) s += "0"; return s; };
  const fmt = (x, q) => { if (isNil(x)) return "nil"; if (x === true) return "T"; if (isReal(x)) return fmtReal(x.real); if (typeof x === "number") return Number.isInteger(x) ? String(x) : fmtReal(x); if (isStr(x)) return q ? "\"" + esc(x.str) + "\"" : x.str; if (isSym(x)) return x.s; if (isEn(x)) return "<Entity name: " + x.en + ">"; if (isSS(x)) return "<Selection set: " + x.ss.length + ">"; if (isEO(x)) return "#<%catch-all-apply-error%>";
    if (Array.isArray(x)) return "(" + x.map(y => fmt(y, q)).join(" ") + ")"; if (isDl(x)) return "(" + x.dl.map(y => fmt(y, q)).join(" ") + " . " + fmt(x.tail, q) + ")"; if (isFn(x)) return "#<USUBR>"; if (typeof x === "function") return "#<SUBR>"; return String(x); };
  /* ---------- reader ---------- */
  function read(src, one) {
    let i = 0; const n = src.length, out = [];
    const ws = () => { for (;;) { const c = src[i]; if (c === undefined) return; if (c === ";") { if (src[i + 1] === "|") { const j = src.indexOf("|;", i + 2); i = j < 0 ? n : j + 2; } else { while (i < n && src[i] !== "\n") i++; } } else if (/\s/.test(c)) i++; else return; } };
    /* 0.31.324 (audit F5): a syntax error must say where. Positions are computed from the index when an error is
       raised (errors are rare, so the scan is cheap) and every open paren is remembered so an unclosed list can
       name the line and column it was opened at, not just the end of the file. */
    const lineAt = k => { let line = 1; const end = Math.max(0, Math.min(k, n)); for (let j = 0; j < end; j++) if (src[j] === "\n") line++; return line; };
    const posOf = k => { let line = 1, col = 1; const end = Math.max(0, Math.min(k, n)); for (let j = 0; j < end; j++) { if (src[j] === "\n") { line++; col = 1; } else col++; } return "line " + line + ", column " + col; };
    const openAt = [];
    const rd = depth => { ws(); const c = src[i]; if (c === undefined) throw new LErr("unexpected end of file (missing parenthesis) at " + posOf(i)); if (depth > 200) throw new LErr("nesting too deep at " + posOf(i));
      if (c === "(") { const openedAt = i, openedLine = lineAt(i); openAt.push(i); i++; const l = []; let tail; let dotted = false; for (;;) { ws(); if (src[i] === undefined) throw new LErr("missing closing parenthesis (opened at " + posOf(openAt[openAt.length - 1]) + ")");
        if (src[i] === ")") { i++; openAt.pop(); break; }
        if (src[i] === "." && /[\s()]/.test(src[i + 1] || " ")) { if (!l.length || dotted) throw new LErr("malformed dotted pair"); i++; ws(); if (src[i] === ")" || src[i] === undefined) throw new LErr("malformed dotted pair"); tail = rd(depth + 1); dotted = true; ws(); if (src[i] !== ")") throw new LErr("malformed dotted pair"); i++; break; }
        l.push(rd(depth + 1)); }
        if (!dotted || isNil(tail)) { FORM_LINE.set(l, openedLine); if (curSrc) FORM_SRC.set(l, curSrc); return l; } if (Array.isArray(tail)) return l.concat(tail); if (isDl(tail)) return { dl: l.concat(tail.dl), tail: tail.tail }; return { dl: l, tail }; }
      if (c === ")") throw new LErr("unexpected closing parenthesis at " + posOf(i)); if (c === "'") { i++; return [sym("QUOTE"), rd(depth + 1)]; }
      if (c === "\"") { i++; let s = ""; for (;;) { const d = src[i++]; if (d === undefined) throw new LErr("unterminated string"); if (d === "\"") return { str: s };
        if (d === "\\") { const e = src[i++]; if (e === undefined) throw new LErr("unterminated string"); if (e === "n") s += "\n"; else if (e === "t") s += "\t"; else if (e === "e") s += "\u001b"; else if (e === "r") s += "\r";
          else if (/[0-7]/.test(e) && /^[0-7]{2}/.test(src.substr(i, 2))) { s += String.fromCharCode(parseInt(e + src.substr(i, 2), 8)); i += 2; }
          else if (e === "U" && src[i] === "+" && /^[0-9a-fA-F]{4}/.test(src.substr(i + 1, 4))) { s += String.fromCharCode(parseInt(src.substr(i + 1, 4), 16)); i += 5; }
          else s += e; } else s += d; } }
      if (c === "|" ) { /* |symbol with spaces| is not supported: read it as an ordinary token */ }
      let j = i; while (j < n && !/[\s()'";]/.test(src[j])) j++; const tok = src.slice(i, j); i = j;
      if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(tok)) { const v = Number(tok); if (/[.eE]/.test(tok)) return mk(v, true); if (v > I32 || v < -I32 - 1) return mk(v, true); return v; }
      return sym(tok); };
    if (one) { ws(); return i >= n ? NIL : rd(0); }
    for (;;) { ws(); if (i >= n) break; out.push(rd(0)); } return out; }
  /* ---------- helpers shared by the builtins ---------- */
  const lstOf = (x, w) => isNil(x) ? [] : Array.isArray(x) ? x : isDl(x) ? x.dl : (() => { throw new LErr("bad argument type: listp: " + fmt(x, 1)); })();
  const eqv = (x, y, fz) => { if (isNil(x) && isNil(y)) return true; if (isNum(x) && isNum(y)) return fz ? Math.abs(uv(x) - uv(y)) <= fz : uv(x) === uv(y); if (isStr(x) && isStr(y)) return x.str === y.str; if (x === y) return true;
    if (Array.isArray(x) && Array.isArray(y)) return x.length === y.length && x.every((v, i) => eqv(v, y[i], fz)); if (isDl(x) && isDl(y)) return x.dl.length === y.dl.length && x.dl.every((v, i) => eqv(v, y.dl[i], fz)) && eqv(x.tail, y.tail, fz); return false; };
  function wcRe(p) { // AutoLISP wild-card pattern (one alternative) to a RegExp; null when the pattern is malformed
    let r = "", i = 0; const q = c => c.replace(/[.*+?^${}()|[\]\\\/-]/g, "\\$&");
    while (i < p.length) { const c = p[i++];
      if (c === "#") r += "\\d"; else if (c === "@") r += "[A-Za-z\\u00C0-\\u024F\\u0600-\\u06FF]"; else if (c === ".") r += "[^A-Za-z0-9\\u00C0-\\u024F\\u0600-\\u06FF]"; else if (c === "*") r += "[\\s\\S]*"; else if (c === "?") r += "[\\s\\S]";
      else if (c === "`") { if (i >= p.length) return null; r += q(p[i++]); }
      else if (c === "[") { const j = p.indexOf("]", i); if (j < 0) return null; let b = p.slice(i, j); i = j + 1; let neg = false; if (b[0] === "~") { neg = true; b = b.slice(1); } if (!b.length) return null; r += "[" + (neg ? "^" : "") + b.replace(/[\\\]^]/g, "\\$&") + "]"; }
      else r += q(c); }
    return new RegExp("^" + r + "$"); }
  const wcmatch = (s, pat) => { const pats = []; let cur = ""; for (let i = 0; i < pat.length; i++) { if (pat[i] === "`" && i + 1 < pat.length) { cur += pat[i] + pat[i + 1]; i++; } else if (pat[i] === ",") { pats.push(cur); cur = ""; } else cur += pat[i]; } pats.push(cur);
    return pats.some(p => { let neg = false; if (p[0] === "~") { neg = true; p = p.slice(1); } const re = wcRe(p); if (!re) return false; return neg ? !re.test(s) : re.test(s); }); };
  const kwParse = spec => { // initget keyword string -> [{full, min, ret}]
    const toks = spec.split(/\s+/).filter(Boolean); const ui = toks.findIndex(t => t[0] === "_"); const loc = ui >= 0 ? toks.slice(0, ui) : toks, ind = ui >= 0 ? [toks[ui].slice(1)].concat(toks.slice(ui + 1)) : toks; const out = [];
    loc.forEach((t, k) => { let full = t, min = null; const ci = t.indexOf(","); if (ci > 0) { full = t.slice(0, ci); min = t.slice(ci + 1); } else if (/[A-Z]/.test(t) && /[a-z]/.test(t)) { min = t.replace(/[^A-Z]/g, ""); } else min = null; out.push({ full: full, min: min, ret: ind[k] !== undefined ? ind[k] : full }); });
    return out; };
  const kwMatch = (spec, s) => { if (!spec) return null; s = s.trim(); if (!s) return null; let under = false; if (s[0] === "_") { under = true; s = s.slice(1); } const ks = kwParse(spec), U = s.toUpperCase();
    for (const k of ks) { const F = k.full.toUpperCase(); if (under) { if (k.ret.toUpperCase() === U) return k.ret; continue; } if (k.min === null) { if (F === U) return k.ret; } else { const M = k.min.toUpperCase(); if (U.length >= M.length && F.startsWith(U) && U.startsWith(M)) return k.ret; } }
    return null; };
  const NUMRE = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;
  const rtos = (v, mode, pr) => { mode = mode === undefined ? 2 : mode; pr = pr === undefined ? 4 : pr; if (!(pr >= 0 && pr <= 8 && Number.isInteger(pr))) throw new LErr("rtos: precision must be 0 to 8"); if (mode === 2) return v.toFixed(pr);
    if (mode === 1) { let s = v.toExponential(pr); const m = /^(.*)e([+-])(\d+)$/.exec(s); return m[1] + "E" + m[2] + (m[3].length < 2 ? "0" + m[3] : m[3]); } throw new LErr("rtos: mode " + mode + " (engineering, architectural, fractional) is not supported; use mode 1 or 2"); };
  const angtos = (a, unit, pr) => { unit = unit === undefined ? 0 : unit; pr = pr === undefined ? 0 : pr; if (!(pr >= 0 && pr <= 8 && Number.isInteger(pr))) throw new LErr("angtos: precision must be 0 to 8"); const TAU = 2 * Math.PI; a = ((a % TAU) + TAU) % TAU;
    if (unit === 0) { let s = (a * 180 / Math.PI).toFixed(pr); if (parseFloat(s) >= 360) s = (0).toFixed(pr); return s; } if (unit === 2) { let s = (a * 200 / Math.PI).toFixed(pr); if (parseFloat(s) >= 400) s = (0).toFixed(pr); return s + "g"; } if (unit === 3) return a.toFixed(pr) + "r";
    throw new LErr("angtos: unit " + unit + " (degrees/minutes/seconds, surveyor) is not supported; use 0, 2 or 3"); };
  /* 0.31.305 (his question 2026-12-17: «المحرك ده ينفعنا لو بنيناه»): the CNR compatibility layer is part of the engine now.
     Every program that loads in the app already finds vl-load-com and the ccx: helpers, so a routine written for a phone
     runs without the user loading a file first. The same text ships as cnr_mobile_compat_v2.lsp for anyone who wants to
     read it. It defines functions only - nothing is drawn and no layer is touched when it is loaded. */
  const COMPAT_SRC = ";;; ================================================================\n;;; CNR Mobile Compatibility Layer - v3\n;;; بدائل موبايل للوظائف الشائعة في Visual LISP وActiveX.\n;;; كله entget/entmod/entmake — مفيش vl-load-com حقيقي ولا vla حقيقي.\n;;;\n;;; الفروق عن v1:\n;;;  1) vl-load-com موجودة وترجع T، فأي ملف قديم بيبدأ بيها بيحمل.\n;;;  2) الإنشاء والتعديل بـ entmake/entmod بدل command: مفيش رسايل على\n;;;     سطر الأوامر، مفيش تعارض مع أمر شغال، والطبقة الحالية مش بتتغيّر\n;;;     أصلاً. ومعاه *error* بيرجّع CLAYER لو حصل خطأ في أي دالة.\n;;;  3) المساحة بتتحسب من الهندسة نفسها (دايرة، بولي لاين مقفولة مع\n;;;     الأقواس). أمر AREA بقى دالة منفصلة ccx:GetAreaByCommand للطوارئ.\n;;;  4) عدّ البلوكات بفلتر ssget واحد بدل المرور على كل بلوك في الرسمة.\n;;;  5) دوال ناقصة: GetPoint/GetString/GetNumber/SetColor/GetColor/BBox،\n;;;     وبدائل vl-position / vl-remove / vl-sort لو المحرك مش لاقيهم.\n;;;\n;;; v3 (١٧/١٢):\n;;;  6) ccx:BBox بقت هندسية بالكامل من entget — مش بتنادي أي vla-*، فمفيش\n;;;     لفّة على النفس لو حد بنى vla-getboundingbox فوقها.\n;;;  7) طبقة vla-* حقيقية: الأسماء اللي ملفات أوتوكاد بتناديها بقت موجودة\n;;;     (‏document / modelspace / blocks / layers / item / get-name /\n;;;     objectname / layer / textstring / tagstring / effectivename /\n;;;     delete / regen / put-lock / undo marks). أي حاجة مش ممكنة\n;;;     بترمي رسالة باسم الدالة، مش بترجع nil في هدوء.\n;;; ================================================================\n\n;;; ---- ١) ActiveX الوهمي -------------------------------------------\n(defun vl-load-com () T)\n\n;;; ---- أدوات داخلية -----------------------------------------------\n(defun ccx:Err (msg)\n  (princ (strcat \"\\n[ccx] \" msg))\n  (princ)\n)\n\n(defun ccx:ValidEntity (e)\n  (and e (entget e))\n)\n\n(defun ccx:GetLayer (e)\n  (if (ccx:ValidEntity e) (cdr (assoc 8 (entget e))))\n)\n\n(defun ccx:GetType (e)\n  (if (ccx:ValidEntity e) (cdr (assoc 0 (entget e))))\n)\n\n(defun ccx:GetDXF (e code / pair)\n  (setq pair (assoc code (entget e)))\n  (if pair (cdr pair))\n)\n\n;;; الطبقة بتتعمل بـ entmake LAYER: مفيش أمر ومفيش تغيير للطبقة الحالية.\n(defun ccx:EnsureLayer (layer)\n  (if (and layer (not (tblsearch \"LAYER\" layer)))\n    (entmake (list (cons 0 \"LAYER\") (cons 2 layer) (cons 70 0) (cons 62 7)))\n  )\n  layer\n)\n\n(defun ccx:Put (e code value / d old)\n  (if (ccx:ValidEntity e)\n    (progn\n      (setq d (entget e))\n      (setq old (assoc code d))\n      (if old\n        (setq d (subst (cons code value) old d))\n        (setq d (append d (list (cons code value))))\n      )\n      (if (entmod d) (entupd e))\n      value\n    )\n  )\n)\n\n;;; ---- ٢) الطبقة والنوع والنص واللون ------------------------------\n(defun ccx:SetLayer (e layer)\n  (if (ccx:ValidEntity e)\n    (progn (ccx:EnsureLayer layer) (ccx:Put e 8 layer) layer)\n  )\n)\n\n(defun ccx:SetDXF (e code value)\n  (ccx:Put e code value)\n)\n\n(defun ccx:GetText (e / typ)\n  (setq typ (ccx:GetType e))\n  (if (or (= typ \"TEXT\") (= typ \"MTEXT\")) (ccx:GetDXF e 1))\n)\n\n(defun ccx:SetText (e text)\n  (if (member (ccx:GetType e) '(\"TEXT\" \"MTEXT\")) (ccx:Put e 1 text))\n)\n\n(defun ccx:GetColor (e) (ccx:GetDXF e 62))\n\n(defun ccx:SetColor (e color)\n  (if (ccx:ValidEntity e) (ccx:Put e 62 color))\n)\n\n;;; ---- ٣) الإنشاء بـ entmake --------------------------------------\n(defun ccx:AddLine (p1 p2 layer / id)\n  (ccx:EnsureLayer layer)\n  (if (entmake\n        (list (cons 0 \"LINE\")\n              (cons 8 (if layer layer (getvar \"CLAYER\")))\n              (cons 10 (list (car p1) (cadr p1) 0.0))\n              (cons 11 (list (car p2) (cadr p2) 0.0))))\n    (setq id (entlast))\n  )\n  id\n)\n\n(defun ccx:AddText (text point height layer / id)\n  (ccx:EnsureLayer layer)\n  (if (entmake\n        (list (cons 0 \"TEXT\")\n              (cons 8 (if layer layer (getvar \"CLAYER\")))\n              (cons 10 (list (car point) (cadr point) 0.0))\n              (cons 40 height)\n              (cons 1 text)))\n    (setq id (entlast))\n  )\n  id\n)\n\n;;; بديل vla-move: بيعدّل نقاط العنصر نفسه، مفيش أمر MOVE.\n(defun ccx:Move (e base displacement / d dx dy)\n  (if (ccx:ValidEntity e)\n    (progn\n      (setq dx (car displacement) dy (cadr displacement))\n      (setq d (entget e))\n      (setq d (mapcar\n        (function (lambda (p)\n          (if (and (listp (cdr p)) (member (car p) '(10 11)))\n            (cons (car p) (list (+ (car (cdr p)) dx) (+ (cadr (cdr p)) dy) (caddr (cdr p))))\n            p)))\n        d))\n      (if (entmod d) (entupd e))\n      e\n    )\n  )\n)\n\n(defun ccx:Delete (e)\n  (if (ccx:ValidEntity e) (progn (entdel e) T))\n)\n\n;;; ---- ٤) المساحة من الهندسة --------------------------------------\n(defun ccx:GroupVals (e code)\n  (mapcar (function (lambda (x) (cdr x)))\n          (vl-remove-if-not\n            (function (lambda (x) (and (listp (cdr x)) (= (car x) code))))\n            (entget e)))\n)\n\n;;; بولي لاين مقفولة: مساحة شوليس + تصحيح قطاعات الأقواس (bulge).\n(defun ccx:PlArea (e / pts bul n i p q a b th r k seg)\n  (setq pts (ccx:GroupVals e 10))\n  (setq bul (ccx:GroupVals e 42))\n  (setq n (length pts) i 0 a 0.0 seg 0.0)\n  (while (< i n)\n    (setq p (nth i pts))\n    (setq q (nth (rem (1+ i) n) pts))\n    (setq a (+ a (- (* (car p) (cadr q)) (* (car q) (cadr p)))))\n    (setq b (nth i bul))\n    (if (and b (/= b 0.0))\n      (progn\n        (setq th (* 4.0 (atan b)))\n        (setq r (/ (distance p q) (* 2.0 (sin (/ (abs th) 2.0)))))\n        (setq k (/ (* r r) 2.0))\n        (setq k (* k (- (abs th) (sin (abs th)))))\n        (if (> b 0) (setq seg (+ seg k)) (setq seg (- seg k)))\n      )\n    )\n    (setq i (1+ i))\n  )\n  (+ (/ (abs a) 2.0) seg)\n)\n\n(defun ccx:GetArea (e / typ r)\n  (if (ccx:ValidEntity e)\n    (progn\n      (setq typ (ccx:GetType e))\n      (cond\n        ((= typ \"CIRCLE\")\n         (setq r (ccx:GetDXF e 40))\n         (* pi r r))\n        ((= typ \"LWPOLYLINE\")\n         (if (/= 1 (logand 1 (ccx:GetDXF e 70)))\n           (ccx:Err \"ccx:GetArea: البولي لاين مش مقفولة\")\n           (ccx:PlArea e)))\n        ((= typ \"ELLIPSE\")\n         (ccx:Err \"ccx:GetArea: الإلبتيكال محتاج حساب خاص — استخدم ccx:GetAreaByCommand\"))\n        ((= typ \"HATCH\")\n         (ccx:Err \"ccx:GetArea: الهاچ — استخدم ccx:GetAreaByCommand\"))\n        (T (ccx:Err (strcat \"ccx:GetArea: النوع \" typ \" ملوش مساحة\")))))\n  )\n)\n\n;;; آخر حل: أمر AREA. القيمة بتتقرا مرة واحدة بس ومش بنسيبها معتمدة على getvar.\n(defun ccx:GetAreaByCommand (e / a)\n  (if (ccx:ValidEntity e)\n    (progn\n      (command \"_.AREA\" \"_O\" e \"\")\n      (setq a (getvar \"AREA\"))\n      a\n    )\n  )\n)\n\n;;; ---- ٥) مجموعات الاختيار والبلوكات ------------------------------\n(defun ccx:SelectionCount (ss) (if ss (sslength ss) 0))\n\n(defun ccx:First (ss)\n  (if (and ss (> (sslength ss) 0)) (ssname ss 0))\n)\n\n(defun ccx:GetInsertPoint (e / typ)\n  (setq typ (ccx:GetType e))\n  (if (or (= typ \"INSERT\") (= typ \"TEXT\") (= typ \"MTEXT\")) (ccx:GetDXF e 10))\n)\n\n(defun ccx:GetBlockName (e)\n  (if (= (ccx:GetType e) \"INSERT\") (ccx:GetDXF e 2))\n)\n\n;;; فلتر واحد بدل المرور على كل بلوك في الرسمة.\n(defun ccx:CountBlocks (name / ss)\n  (setq ss (ssget \"_X\" (list (cons 0 \"INSERT\") (cons 2 name))))\n  (if ss (sslength ss) 0)\n)\n\n;;; ---- ٦) إدخال المستخدم ------------------------------------------\n(defun ccx:GetPoint (msg) (getpoint msg))\n(defun ccx:GetString (msg) (getstring T msg))\n(defun ccx:GetNumber (msg) (getreal msg))\n\n;;; ---- ٧) الصندوق المحيط — هندسي بالكامل من entget ------------------\n;;; مفيش أي vla-* هنا بالقصد: الدالة دي بديل، فلازم متعتمدش على اللي بتحل محله.\n(defun ccx:BoxAdd (b p)\n  (if (null p)\n    b\n    (if (null b)\n      (list (car p) (cadr p) (car p) (cadr p))\n      (list (min (car b) (car p)) (min (cadr b) (cadr p))\n            (max (caddr b) (car p)) (max (nth 3 b) (cadr p)))\n    )\n  )\n)\n\n(defun ccx:SetNth (lst n val / out i)\n  (setq out nil i 0)\n  (foreach x lst (setq out (append out (list (if (= i n) val x)))) (setq i (1+ i)))\n  out\n)\n\n;;; هل الزاوية a (راديان) واقعة جوه القوس من a0 لـ a1 (عكس عقارب الساعة)؟\n(defun ccx:AngIn (a a0 a1 / sw t2)\n  (setq sw (rem (+ (- a1 a0) (* 2.0 pi)) (* 2.0 pi)))\n  (setq t2 (rem (+ (- a a0) (* 2.0 pi)) (* 2.0 pi)))\n  (<= t2 (+ sw 1e-9))\n)\n\n;;; صندوق قوس: البداية والنهاية + أي ربع دايرة واقع جوه المدى\n(defun ccx:ArcBoxAdd (b c r a0 a1 / k ang)\n  (setq b (ccx:BoxAdd b (list (+ (car c) (* r (cos a0))) (+ (cadr c) (* r (sin a0))))))\n  (setq b (ccx:BoxAdd b (list (+ (car c) (* r (cos a1))) (+ (cadr c) (* r (sin a1))))))\n  (setq k 0)\n  (while (< k 4)\n    (setq ang (* k (/ pi 2.0)))\n    (if (ccx:AngIn ang a0 a1)\n      (setq b (ccx:BoxAdd b (list (+ (car c) (* r (cos ang))) (+ (cadr c) (* r (sin ang)))))))\n    (setq k (1+ k)))\n  b\n)\n\n;;; مركز ونصف قطر قوس من bulge بين نقطتين -> (centre radius a0 a1) أو nil\n(defun ccx:BulgeArc (p q bl / th d r mx my ux uy h want res a0 a1 sw)\n  (setq th (* 4.0 (atan bl)) d (distance p q))\n  (if (or (<= d 0.0) (< (abs (sin (/ th 2.0))) 1e-12))\n    nil\n    (progn\n      (setq r (/ d (* 2.0 (sin (/ (abs th) 2.0)))))\n      (setq mx (/ (+ (car p) (car q)) 2.0) my (/ (+ (cadr p) (cadr q)) 2.0))\n      (setq ux (/ (- (cadr p) (cadr q)) d) uy (/ (- (car q) (car p)) d))\n      (setq h (sqrt (max 0.0 (- (* r r) (* (/ d 2.0) (/ d 2.0))))))\n      (setq want (abs th) res nil)\n      (foreach c (list (list (+ mx (* ux h)) (+ my (* uy h)))\n                       (list (- mx (* ux h)) (- my (* uy h))))\n        (if (null res)\n          (progn\n            (setq a0 (atan (- (cadr p) (cadr c)) (- (car p) (car c))))\n            (setq a1 (atan (- (cadr q) (cadr c)) (- (car q) (car c))))\n            (setq sw (rem (+ (- a1 a0) (* 2.0 pi)) (* 2.0 pi)))\n            (if (if (> bl 0.0)\n                  (<= (abs (- sw want)) 1e-6)\n                  (<= (abs (- (- (* 2.0 pi) sw) want)) 1e-6))\n              (setq res (list c r a0 a1))))))\n      res\n    )\n  )\n)\n\n;;; بولي لاين: الرؤوس + الأقواس (bulge)\n(defun ccx:PlineBox (e / b i pts bul A p q)\n  (setq pts nil bul nil i -1 b nil)\n  (foreach x (entget e)\n    (cond\n      ((= (car x) 10) (setq i (1+ i)) (setq pts (append pts (list (cdr x)))) (setq bul (append bul (list 0.0))))\n      ((= (car x) 42) (if (>= i 0) (setq bul (ccx:SetNth bul i (cdr x)))))\n    )\n  )\n  (setq i 0)\n  (while (< i (length pts))\n    (setq p (nth i pts))\n    (setq q (nth (rem (1+ i) (length pts)) pts))\n    (setq b (ccx:BoxAdd b p))\n    (if (/= (nth i bul) 0.0)\n      (progn\n        (setq A (ccx:BulgeArc p q (nth i bul)))\n        (if A (setq b (ccx:ArcBoxAdd b (car A) (cadr A) (caddr A) (nth 3 A))))))\n    (setq i (1+ i)))\n  b\n)\n\n(defun ccx:EntBox (e / d ty b p h w a bb th ex ey)\n  (if (not (ccx:ValidEntity e))\n    nil\n    (progn\n      (setq d (entget e) ty (cdr (assoc 0 d)))\n      (cond\n        ((= ty \"LINE\") (ccx:BoxAdd (ccx:BoxAdd nil (cdr (assoc 10 d))) (cdr (assoc 11 d))))\n        ((= ty \"POINT\") (ccx:BoxAdd nil (cdr (assoc 10 d))))\n        ((= ty \"CIRCLE\")\n         (setq p (cdr (assoc 10 d)) w (cdr (assoc 40 d)))\n         (list (- (car p) w) (- (cadr p) w) (+ (car p) w) (+ (cadr p) w)))\n        ((= ty \"ARC\")\n         (setq p (cdr (assoc 10 d)))\n         (ccx:ArcBoxAdd nil p (cdr (assoc 40 d)) (cdr (assoc 50 d)) (cdr (assoc 51 d))))\n        ((= ty \"LWPOLYLINE\") (ccx:PlineBox e))\n        ((= ty \"TEXT\")\n         (setq p (cdr (assoc 10 d)) h (cdr (assoc 40 d)))\n         (setq w (* 0.6 h (strlen (if (cdr (assoc 1 d)) (cdr (assoc 1 d)) \"\"))))\n         (ccx:BoxAdd (ccx:BoxAdd nil p) (list (+ (car p) w) (+ (cadr p) h))))\n        ((= ty \"MTEXT\")\n         (setq p (cdr (assoc 10 d)) h (cdr (assoc 40 d)))\n         (setq w (if (cdr (assoc 41 d)) (cdr (assoc 41 d))\n                   (* 0.6 h (strlen (if (cdr (assoc 1 d)) (cdr (assoc 1 d)) \"\")))))\n         (ccx:BoxAdd (ccx:BoxAdd nil p) (list (+ (car p) w) (+ (cadr p) h))))\n        ((= ty \"INSERT\") (ccx:BoxAdd nil (cdr (assoc 10 d))))\n        ((= ty \"ELLIPSE\")\n         (setq p (cdr (assoc 10 d)) bb (cdr (assoc 11 d))\n               h (if (cdr (assoc 40 d)) (cdr (assoc 40 d)) 1.0))\n         (if (and p bb)\n           (progn\n             (setq a (sqrt (+ (* (car bb) (car bb)) (* (cadr bb) (cadr bb)))))\n             (setq th (atan (cadr bb) (car bb)))\n             (setq ex (sqrt (+ (* (cos th) (cos th) a a) (* (sin th) (sin th) (* a h) (* a h)))))\n             (setq ey (sqrt (+ (* (sin th) (sin th) a a) (* (cos th) (cos th) (* a h) (* a h)))))\n             (list (- (car p) ex) (- (cadr p) ey) (+ (car p) ex) (+ (cadr p) ey)))\n           nil))\n        ((= ty \"SPLINE\")\n         (setq b nil)\n         (foreach x (entget e)\n           (if (or (= (car x) 10) (= (car x) 11)) (setq b (ccx:BoxAdd b (cdr x)))))\n         b)\n        (T nil))\n    )\n  )\n)\n\n(defun ccx:BBox (ss / i e bx one)\n  (setq i 0 bx nil)\n  (while (< i (sslength ss))\n    (setq e (ssname ss i))\n    (setq one (ccx:EntBox e))\n    (if one\n      (setq bx (ccx:BoxAdd (ccx:BoxAdd bx (list (car one) (cadr one)))\n                           (list (caddr one) (nth 3 one)))))\n    (setq i (1+ i)))\n  (if bx (list (list (car bx) (cadr bx) 0.0) (list (caddr bx) (nth 3 bx) 0.0)))\n)\n\n;;; ---- ٨) بدائل vl-* لو المحرك مش لاقيها --------------------------\n;;; بنختبر وجودها بالتشغيل: مفيش دالة فحص دوال في AutoLISP.\n(if (vl-catch-all-error-p (vl-catch-all-apply 'vl-position (list 1 '(1 2))))\n  (defun vl-position (item lst / i r)\n    (setq i 0)\n    (while (and lst (null r))\n      (if (equal item (car lst)) (setq r i))\n      (setq lst (cdr lst) i (1+ i)))\n    r)\n)\n\n(if (vl-catch-all-error-p (vl-catch-all-apply 'vl-remove (list 1 '(1 2))))\n  (defun vl-remove (item lst)\n    (vl-remove-if (function (lambda (x) (equal item x))) lst))\n)\n\n(defun ccx:InsertSorted (lst x f / head tail done)\n  (if (null lst)\n    (list x)\n    (progn\n      (setq head nil tail lst done nil)\n      (while (and tail (not done))\n        (if (apply f (list x (car tail)))\n          (setq done T)\n          (setq head (append head (list (car tail))) tail (cdr tail))))\n      (append head (list x) tail))))\n\n(if (vl-catch-all-error-p (vl-catch-all-apply 'vl-sort (list '(2 1) '<)))\n  (defun vl-sort (lst f / out x)\n    (foreach x lst (setq out (ccx:InsertSorted out x f)))\n    out)\n)\n\n(if (vl-catch-all-error-p (vl-catch-all-apply 'vl-string-subst (list \"b\" \"a\" \"abc\")))\n  (defun vl-string-subst (new old str / i out)\n    (setq i 1 out \"\")\n    (while (<= i (strlen str))\n      (if (= (substr str i (strlen old)) old)\n        (setq out (strcat out new) i (+ i (strlen old)))\n        (setq out (strcat out (substr str i 1)) i (1+ i))))\n    out)\n)\n\n;;; ---- ٩) طبقة vla-* اللي ملفات أوتوكاد بتناديها --------------------\n;;; الكائنات عندنا بسيطة ومعلّمة:\n;;;   العنصر   = اسم العنصر نفسه (نفس اللي vlax-ename->vla-object بيرجّعه)\n;;;   المجموعة = (OSACAD-COLL LAYERS|BLOCKS|MODELSPACE)\n;;;   الطبقة   = (OSACAD-LAYER \"اسم\")\n;;;   البلوك   = (OSACAD-BLOCK \"اسم\")\n;;;   المستند  = (OSACAD-DOC)\n;;; أي حاجة مش ممكنة بترمي رسالة باسم الدالة — مفيش nil في هدوء.\n\n;;; الخطأ بيترمي كخطأ حقيقي (error) مش (exit)، فالرسالة بتوصل للمستخدم باسم الدالة\n;;; واللي بيقراها في سطر خطأ LISP، مش «quit / exit abort».\n(defun ccx:Fail (msg) (error (strcat \"[ccx] \" msg)))\n\n(defun ccx:IsDoc (o) (and (listp o) (= (car o) 'OSACAD-DOC)))\n(defun ccx:IsColl (o) (and (listp o) (= (car o) 'OSACAD-COLL)))\n(defun ccx:IsLayerObj (o) (and (listp o) (= (car o) 'OSACAD-LAYER)))\n(defun ccx:IsBlockObj (o) (and (listp o) (= (car o) 'OSACAD-BLOCK)))\n(defun ccx:IsEnt (o) (= (type o) 'ENAME))\n\n;;; ---- ٨-ب) موديل المستند: كائن التطبيق والمستند والمجموعات ----\n;;; أوتوكاد بيرجّع كائن تطبيق، والمستند بيتجاب منه. الملفات بتقرا الاسم والإصدار\n;;; والعنوان عشان تختار فرع، فالكائن لازم يجاوب على التلاتة بدل ما يوقف الملف.\n(defun ccx:IsApp (o) (and (listp o) (= (car o) 'OSACAD-APP)))\n;;; الإصدار: 19.0 = جيل أوتوكاد 2013. أقدم من أي حاجة إحنا مش منفذينها،\n;;; وأحدث من المسارات القديمة اللي بتشتغل قبل ActiveX.\n(defun ccx:AppVersion () \"19.0s (LMS Tech)\")\n(defun vlax-get-acad-object () (list 'OSACAD-APP))\n(defun ccx:DocName () (if (and (= (type (getvar \"DWGNAME\")) 'STR) (> (strlen (getvar \"DWGNAME\")) 0)) (getvar \"DWGNAME\") \"Drawing1.dwg\"))\n;;; 0.31.339: the document object is a LIST whose car is the symbol OSACAD-DOC, so anything that evaluates it\n;;; (eval, apply, a program that treats its argument as a form) used to stop with \"no function definition:\n;;; OSACAD-DOC\". Six corpus files stop exactly there. Defining the name makes the object callable and changes\n;;; nothing else: the list is still what every other function recognises.\n(defun osacad-doc () (list 'OSACAD-DOC))\n(defun vla-get-activedocument (app) (if (or (ccx:IsApp app) (ccx:IsDoc app)) (list 'OSACAD-DOC) (ccx:Fail \"vla-get-activedocument: not an application object\")))\n(defun vla-get-modelspace (doc) (if (or (ccx:IsDoc doc) (ccx:IsApp doc)) (list 'OSACAD-COLL 'MODELSPACE) (ccx:Fail \"vla-get-modelspace: not a document\")))\n(defun vla-get-blocks (doc) (if (or (ccx:IsDoc doc) (ccx:IsApp doc)) (list 'OSACAD-COLL 'BLOCKS) (ccx:Fail \"vla-get-blocks: not a document\")))\n(defun vla-get-layers (doc) (if (or (ccx:IsDoc doc) (ccx:IsApp doc)) (list 'OSACAD-COLL 'LAYERS) (ccx:Fail \"vla-get-layers: not a document\")))\n\n;;; vla-get-name بيختلف حسب اللي بيتبعتله: العنصر ملهوش «اسم» في أوتوكاد،\n;;; اللي ليه هو الـhandle (DXF 5). الطبقة/البلوك ليهم اسم، والمجموعة اسمها نوعها.\n(defun vla-get-name (o / h)\n  (cond\n    ((ccx:IsApp o) \"OSACAD\")\n    ((ccx:IsDoc o) (ccx:DocName))\n    ((ccx:IsEnt o)\n     (setq h (ccx:GetDXF o 5))\n     (if h h (ccx:Fail \"vla-get-name: this entity carries no handle, so it has no name to return\")))\n    ((ccx:IsLayerObj o) (cadr o))\n    ((ccx:IsBlockObj o) (cadr o))\n    ((ccx:IsColl o) (vl-symbol-name (cadr o)))\n    (T (ccx:Fail \"vla-get-name: cannot read a name from this object (entities give their handle; layers, blocks and collections give their name)\"))))\n\n(defun vla-get-version (o) (if (ccx:IsApp o) (ccx:AppVersion) (ccx:Fail \"vla-get-version: only the application object has a version\")))\n(defun vla-get-caption (o) (if (ccx:IsApp o) \"OSACAD\" (ccx:Fail \"vla-get-caption: only the application object has a caption\")))\n(defun vla-get-fullname (o) (if (ccx:IsDoc o) (ccx:DocName) (ccx:Fail \"vla-get-fullname: not a document\")))\n(defun vla-get-count (coll)\n  (cond ((ccx:IsColl coll) (osacad-collcount coll))\n        ((ccx:IsDict coll) (ccx:DictCount coll))\n        (T (ccx:Fail \"vla-get-count: not a collection\"))))\n(defun vla-get-dictionary (d name / v)\n  (if (not (ccx:IsDict d)) (ccx:Fail \"vla-get-dictionary: the first argument is not a dictionary\"))\n  (setq v (dictsearch d name))\n  (if v v (ccx:Fail (strcat \"vla-get-dictionary: no dictionary named \" name))))\n(defun vla-get-objectname (o)\n  (cond ((ccx:IsApp o) \"AcApplication\")\n        ((ccx:IsEnt o) (ccx:GetType o))\n        ((ccx:IsLayerObj o) \"AcDbLayerTableRecord\")\n        ((ccx:IsBlockObj o) \"AcDbBlockTableRecord\")\n        ((ccx:IsColl o) \"AcDbSymbolTable\")\n        ((ccx:IsDoc o) \"AcDbDatabase\")\n        (T (ccx:Fail \"vla-get-objectname: unknown object\"))))\n\n;;; vla-item: طبقة بالاسم، بلوك بالاسم، وموديل سبيس بالرقم\n(defun vla-item (coll key)\n  (cond\n    ((not (ccx:IsColl coll)) (ccx:Fail \"vla-item: the first argument is not a collection\"))\n    ((= (cadr coll) 'LAYERS)\n     (if (numberp key)\n       (ccx:Fail \"vla-item: the integer index for layers is not implemented yet (use the layer name)\")\n       (if (tblsearch \"LAYER\" key)\n       (list 'OSACAD-LAYER key)\n         (ccx:Fail (strcat \"vla-item: no layer named \" key)))))\n    ((= (cadr coll) 'BLOCKS)\n     (if (numberp key)\n       (ccx:Fail \"vla-item: the integer index for blocks is not implemented yet (use the block name)\")\n       (list 'OSACAD-BLOCK key)))\n    ((= (cadr coll) 'MODELSPACE)\n     (if (and (numberp key) (>= key 0) (< key (if (ssget \"_X\") (sslength (ssget \"_X\")) 0)))\n       (ssname (ssget \"_X\") key)\n       (ccx:Fail \"vla-item: modelspace takes a number from 0 to the count of entities\")))\n    (T (ccx:Fail \"vla-item: unknown collection\"))))\n\n(defun vla-get-layer (o) (if (ccx:IsEnt o) (ccx:GetLayer o) (ccx:Fail \"vla-get-layer: not an entity\")))\n(defun vla-put-layer (o lay) (if (ccx:IsEnt o) (progn (ccx:SetLayer o lay) nil) (ccx:Fail \"vla-put-layer: not an entity\")))\n\n(defun vla-get-textstring (o)\n  (if (ccx:IsEnt o) (ccx:GetText o) (ccx:Fail \"vla-get-textstring: not an entity\")))\n(defun vla-put-textstring (o s)\n  (if (ccx:IsEnt o) (progn (ccx:SetText o s) nil) (ccx:Fail \"vla-put-textstring: not an entity\")))\n\n(defun vla-get-tagstring (o)\n  (if (ccx:IsEnt o)\n    (if (member (ccx:GetType o) '(\"ATTRIB\" \"ATTDEF\"))\n      (ccx:GetDXF o 2)\n      (ccx:Fail \"vla-get-tagstring: this entity has no tag\"))\n    (ccx:Fail \"vla-get-tagstring: not an entity\")))\n\n(defun vla-get-effectivename (o)\n  (cond ((ccx:IsBlockObj o) (cadr o))\n        ((ccx:IsEnt o) (if (= (ccx:GetType o) \"INSERT\") (ccx:GetDXF o 2) (ccx:GetType o)))\n        (T (ccx:Fail \"vla-get-effectivename: not a block or an insert\"))))\n\n(defun vla-delete (o) (if (ccx:IsEnt o) (progn (entdel o) nil) (ccx:Fail \"vla-delete: not an entity\")))\n\n(defun vla-regen (doc) (command \"_.REGEN\") nil)\n\n;;; vla-put-lock: الطبقة بتتقفل/تتفتح من جدول الطبقات نفسه (:VLR 1 = مقفول)\n(defun vla-put-lock (o flag / nm)\n  (setq nm (cond ((ccx:IsLayerObj o) (cadr o))\n                 ((= (type o) 'STR) o)\n                 (T (ccx:Fail \"vla-put-lock: pass a layer object or a layer name\"))))\n  (if (not (tblsearch \"LAYER\" nm)) (ccx:Fail (strcat \"vla-put-lock: no layer named \" nm)))\n  (command \"_.-LAYER\" (if flag \"_LO\" \"_U\") nm \"\")\n  nil)\n\n;;; علامات التراجع: مفيش أثر حقيقي عندنا — التطبيق بيعمل خطوة تراجع واحدة لكل تشغيل.\n;;; متعمّد إنهم no-op ومكتوبين كده، مش صامتين بالغلط.\n(defun vla-startundomark (doc)\n  (if (not ccx:__undoWarned)\n    (progn\n      (setq ccx:__undoWarned T)\n      (princ \"\\n[ccx] تنبيه: التراجع المتعدد الخطوات من الليسب مش مدعوم في OSACAD. اللي موجود تراجع على مستوى التشغيل كله (كل تشغيل = خطوة واحدة). العلامات بتتجاهل.\")\n    )\n  )\n  nil\n)\n(defun vla-endundomark (doc) nil)\n\n;;; الحفظ من الليسب مش مدعوم: الملف بيتحفظ من التطبيق نفسه.\n;;; ---- ٩-ب) القواميس بأسماء أوتوكاد ----\n;;; namedobjdict / dictadd / dictsearch / dictremove، وعلى جانب vla: vla-addobject وvla-getobject.\n;;; القاموس كائن معلّم (OSACAD-DICT \"اسم\")، والتخزين في قائمة عامة: (اسم القاموس المفتاح القيمة).\n;;; قراءة مفتاح غير موجود ترجع nil، والإضافة لقاموس غير صالح أو بمفتاح غير نصي ترمي.\n(setq *OSACAD-DICT* nil)\n(defun ccx:IsDict (o) (and (listp o) (= (car o) 'OSACAD-DICT)))\n(defun ccx:DictName (o) (if (ccx:IsDict o) (cadr o) (ccx:Fail \"not a dictionary object\")))\n;;; مفتاح تخزين ثابت لكل قاموس: القاموس المسمّى باسمه، وقاموس الامتداد بصاحبه.\n;;; الشكل اللي اتفقنا عليه مع المطوّر: (OSACAD-DICT <الكائن صاحب القاموس>).\n(defun ccx:OwnerKey (d / o)\n  (setq o (ccx:DictName d))\n  (cond ((= (type o) 'STR) (strcase o))\n        ((ccx:IsLayerObj o) (strcat \"LAYER:\" (strcase (cadr o))))\n        ((ccx:IsBlockObj o) (strcat \"BLOCK:\" (strcase (cadr o))))\n        ((ccx:IsEnt o) (strcat \"ENT:\" (strcase (ccx:GetDXF o 5))))\n        (T \"NAMEDOBJ\")))\n(defun vla-get-extensiondictionary (o)\n  (cond ((or (ccx:IsLayerObj o) (ccx:IsBlockObj o) (ccx:IsEnt o)) (list 'OSACAD-DICT o))\n        ((ccx:IsDoc o) (list 'OSACAD-DICT \"NAMEDOBJ\"))\n        (T (ccx:Fail \"vla-get-extensiondictionary: this object has no extension dictionary\"))))\n(defun ccx:DictCount (d / rest n)\n  (setq rest *OSACAD-DICT* n 0)\n  (while rest (if (= (car (car rest)) (ccx:OwnerKey d)) (setq n (1+ n))) (setq rest (cdr rest)))\n  n)\n(defun ccx:DictKey (k) (if (and (= (type k) 'STR) (> (strlen k) 0)) k (ccx:Fail \"the dictionary key must be a non-empty string\")))\n(defun namedobjdict () (list 'OSACAD-DICT \"NAMEDOBJ\"))\n(defun dictadd (d key en)\n  (setq key (ccx:DictKey key))\n  (if (not (ccx:IsDict d)) (ccx:Fail \"dictadd: the first argument is not a dictionary\"))\n  (setq *OSACAD-DICT* (cons (list (ccx:OwnerKey d) key en) *OSACAD-DICT*))\n  en)\n;;; بيرجّع نفس الكائن المخزَّن، مش نسخة: فـ (eq (dictsearch d k) (dictsearch d k)) ترجع T،\n;;; وده الفرق بين eq (هوية) و= (أرقام).\n(defun dictsearch (d key / nm rest hit)\n  (setq key (ccx:DictKey key))\n  (if (not (ccx:IsDict d)) (ccx:Fail \"dictsearch: the first argument is not a dictionary\"))\n  (setq nm (ccx:OwnerKey d) rest *OSACAD-DICT* hit nil)\n  (while (and rest (not hit))\n    (if (and (= (car (car rest)) nm) (= (cadr (car rest)) key)) (setq hit (caddr (car rest))))\n    (setq rest (cdr rest)))\n  hit)\n(defun dictremove (d key / old hit)\n  (setq key (ccx:DictKey key))\n  (if (not (ccx:IsDict d)) (ccx:Fail \"dictremove: the first argument is not a dictionary\"))\n  (setq hit (dictsearch d key))\n  (setq *OSACAD-DICT* (vl-remove-if '(lambda (x) (and (= (car x) (ccx:OwnerKey d)) (= (cadr x) key))) *OSACAD-DICT*))\n  hit)\n(defun vla-addobject (d key typ / o)\n  (setq key (ccx:DictKey key))\n  (if (not (ccx:IsDict d)) (ccx:Fail \"vla-addobject: the first argument is not a dictionary\"))\n  (setq o (list 'OSACAD-DICT key))\n  (dictadd d key o)\n  o)\n(defun vla-getobject (d key / v)\n  (setq v (dictsearch d key))\n  (if v v (ccx:Fail (strcat \"vla-getobject: no entry named \" key))))\n\n;;; ---- ٩-ج) أسماء vlax اللي بتوقف أكبر عدد ملفات ----\n;;; الترتيب بمقياس «كام ملف بيتوقف عند الاسم ده»، مش بالترتيب الأبجدي.\n;;; vlax-get = vlax-get-property (نفس المعنى في أوتوكاد).\n(defun vlax-get (o p) (vlax-get-property o p))\n;;; الكائن عندنا إما ENAME أصلًا (كيانات مساحة الموديل) أو كائن معلّم ملهوش ENAME\n;;; (طبقة/بلوك/قاموس/مستند) — والتاني بيرمي، مش بيرجع nil.\n(defun vlax-vla-object->ename (o)\n  (cond ((ccx:IsEnt o) o)\n        ((or (ccx:IsLayerObj o) (ccx:IsBlockObj o) (ccx:IsDict o) (ccx:IsDoc o) (ccx:IsApp o) (ccx:IsColl o))\n         (ccx:Fail \"vlax-vla-object->ename: this object has no ENAME (only entities do)\"))\n        (T (ccx:Fail \"vlax-vla-object->ename: not an object\"))))\n;;; مفيش variants على الموبايل: القيمة بترجع زي ما هي، وده بيغطي الاستخدام الشائع\n;;; (vlax-variant-value (vlax-3d-point ...)). أي نوع مش معروف بيرمي.\n(defun vlax-variant-value (v) v)\n(defun vlax-variant-type (v / t0)\n  (setq t0 (type v))\n  (cond ((= t0 'INT) 2) ((= t0 'REAL) 5) ((= t0 'STR) 8) ((= t0 'LIST) 9) ((null v) 1) (T 0)))\n(defun vlax-3d-point (x y z)\n  (cond ((and (numberp x) (numberp y)) (list x y (if (numberp z) z 0.0)))\n        ((and (listp x) (numberp (car x))) x)\n        (T (ccx:Fail \"vlax-3d-point: needs a point or two numbers\"))))\n;;; ---- ٩-د) vlax-curve-*: طول ومسافة على منحنى ----\n;;; البارامتر عند أوتوكاد مش زاوية ولا نسبة: للخط هو المسافة من البداية،\n;;; وللبولي لاين المسافة على طوله، وللدائرة والقوس زاوية بالتقدير الدائري.\n;;; اللي مش من الأنواع دي بيرمي برسالة بتسمّي النوع.\n(defun ccx:CurveType (e / ty)\n  (setq ty (ccx:GetType e))\n  (if (member ty '(\"LINE\" \"LWPOLYLINE\" \"PLINE\" \"POLYLINE\" \"CIRCLE\" \"ARC\")) ty\n    (ccx:Fail (strcat \"vlax-curve-*: curve type \" ty \" is not supported here (LINE, LWPOLYLINE, CIRCLE, ARC)\"))))\n(defun ccx:CurveLen (e / ty p r a0 a1)\n  (setq ty (ccx:CurveType e))\n  (cond ((= ty \"LINE\") (distance (ccx:GetDXF e 10) (ccx:GetDXF e 11)))\n        ((= ty \"CIRCLE\") (* 2.0 pi (ccx:GetDXF e 40)))\n        ((= ty \"ARC\") (progn (setq r (ccx:GetDXF e 40) a0 (ccx:GetDXF e 50) a1 (ccx:GetDXF e 51))\n                             (* r (rem (+ (* 2.0 pi) (- a1 a0)) (* 2.0 pi)))))\n        ((member ty '(\"LWPOLYLINE\" \"PLINE\" \"POLYLINE\")) (ccx:PolyLen e))\n        (T (ccx:Fail \"vlax-curve-*: unsupported curve\"))))\n(defun vlax-curve-getdistatparam (e p)\n  (ccx:CurveType e)\n  (if (not (numberp p)) (ccx:Fail \"vlax-curve-getdistatparam: the parameter must be a number\"))\n  (ccx:CurveDistAt e p))\n;;; القوس: البارامتر زاوية بالتقدير الدائري من مركز القوس، من محور X عكس عقارب الساعة.\n;;; لو القوس بيعدي اتجاه الصفر، نهاية البارامتر = زاوية النهاية + 2π، لأن البارامتر لازم يزيد.\n(defun ccx:ArcAngles (e / a0 a1)\n  (setq a0 (ccx:GetDXF e 50) a1 (ccx:GetDXF e 51))\n  (if (< a1 a0) (setq a1 (+ a1 (* 2.0 pi))))\n  (list a0 a1))\n;;; بارامتر البولي لاين = رقم الرأس + كسر المقطع (مش المسافة)، زي أوتوكاد.\n(defun vlax-curve-getstartparam (e)\n  (ccx:CurveType e)\n  (if (= (ccx:GetType e) \"ARC\") (car (ccx:ArcAngles e)) 0.0))\n(defun vlax-curve-getendparam (e / ty)\n  (setq ty (ccx:CurveType e))\n  (cond ((= ty \"ARC\") (cadr (ccx:ArcAngles e)))\n        ((= ty \"CIRCLE\") (* 2.0 pi))\n        ((= ty \"LINE\") (ccx:CurveLen e))\n        (T (float (length (ccx:Segs e))))))\n(defun ccx:CheckRange (fn v lo hi)\n  (if (not (numberp v)) (ccx:Fail (strcat fn \": a number is required\")))\n  (if (or (< v (- lo 1e-8)) (> v (+ hi 1e-8))) (ccx:Fail (strcat fn \": the value is outside the curve\")))\n  (max lo (min hi v)))\n(defun ccx:IsPoly (ty) (if (member ty '(\"LWPOLYLINE\" \"PLINE\" \"POLYLINE\")) T nil))\n(defun vlax-curve-getdistatpoint (e pt) (vlax-curve-getdistatparam e (vlax-curve-getparamatpoint e pt)))\n(defun vlax-curve-getpointatdist (e d) (vlax-curve-getpointatparam e (vlax-curve-getparamatdist e d)))\n(defun vlax-curve-getparamatdist (e d / ty i f segs n)\n  (setq ty (ccx:CurveType e) d (ccx:CheckRange \"vlax-curve-getparamatdist\" d 0.0 (ccx:CurveLen e)))\n  (cond ((= ty \"LINE\") d)\n        ((= ty \"CIRCLE\") (/ d (ccx:GetDXF e 40)))\n        ((= ty \"ARC\") (+ (car (ccx:ArcAngles e)) (/ d (ccx:GetDXF e 40))))\n        (T (setq segs (ccx:Segs e) n (length segs) i 0)\n           (while (and (< i (1- n)) (> d (ccx:SegLen (nth i segs))))\n             (setq d (- d (ccx:SegLen (nth i segs))) i (1+ i)))\n           (setq f (ccx:SegLen (nth i segs)))\n           (+ i (if (> f 0) (min 1.0 (/ d f)) 0.0)))))\n(defun vlax-curve-getpointatparam (e p)\n  (ccx:CurveType e)\n  (setq p (ccx:CheckRange \"vlax-curve-getpointatparam\" p (vlax-curve-getstartparam e) (vlax-curve-getendparam e)))\n  (ccx:CurvePointAt e p))\n(defun ccx:CurveDistAt (e p / ty segs i d)\n  (setq ty (ccx:GetType e)\n        p (ccx:CheckRange \"vlax-curve-getdistatparam\" p (vlax-curve-getstartparam e) (vlax-curve-getendparam e)))\n  (cond ((= ty \"LINE\") p)\n        ((= ty \"CIRCLE\") (* (ccx:GetDXF e 40) p))\n        ((= ty \"ARC\") (* (ccx:GetDXF e 40) (- p (car (ccx:ArcAngles e)))))\n        (T (setq segs (ccx:Segs e) i 0 d 0.0)\n           (while (> p 0)\n             (setq d (+ d (* (if (< p 1.0) p 1.0) (ccx:SegLen (nth i segs)))) p (- p 1.0) i (1+ i)))\n           d)))\n;;; كل مقطع = (من إلى bulge). بنقرا entget بالترتيب لأن الكود 42 بيتحذف لما يكون صفر.\n(defun ccx:Segs (e / d pts buls n i out)\n  (setq d (entget e))\n  (foreach x d\n    (cond ((= (car x) 10) (setq pts (cons (cdr x) pts) buls (cons 0.0 buls)))\n          ((and (= (car x) 42) buls) (setq buls (cons (cdr x) (cdr buls))))))\n  (setq pts (reverse pts) buls (reverse buls) n (length pts) i 0)\n  (if (< n 2) (ccx:Fail \"vlax-curve-*: a polyline needs two or more vertices\"))\n  (while (< i (1- n))\n    (setq out (cons (list (nth i pts) (nth (1+ i) pts) (nth i buls)) out) i (1+ i)))\n  (if (= (logand (ccx:GetDXF e 70) 1) 1)\n    (setq out (cons (list (nth (1- n) pts) (car pts) (nth (1- n) buls)) out)))\n  (reverse out))\n(defun ccx:SegLen (s) (ccx:BulgeLen (car s) (cadr s) (caddr s)))\n;;; مركز ونصف قطر مقطع مقوّس، وزاوية البداية والزاوية المحصورة بإشارتها\n(defun ccx:SegArc (s / p q b th c r h a cen)\n  (setq p (car s) q (cadr s) b (caddr s) th (* 4.0 (atan b)) c (distance p q)\n        r (/ c (* 2.0 (sin (/ th 2.0)))) h (* r (cos (/ th 2.0))) a (+ (angle p q) (/ pi 2.0))\n        cen (list (+ (/ (+ (car p) (car q)) 2.0) (* h (cos a))) (+ (/ (+ (cadr p) (cadr q)) 2.0) (* h (sin a)))))\n  (list cen (abs r) (angle cen p) th))\n(defun ccx:SegPoint (s f / p q g a)\n  (setq p (car s) q (cadr s))\n  (if (equal (caddr s) 0.0 1e-12)\n    (list (+ (car p) (* f (- (car q) (car p)))) (+ (cadr p) (* f (- (cadr q) (cadr p)))) 0.0)\n    (progn (setq g (ccx:SegArc s) a (+ (caddr g) (* f (cadddr g))))\n           (list (+ (car (car g)) (* (cadr g) (cos a))) (+ (cadr (car g)) (* (cadr g) (sin a))) 0.0))))\n(defun ccx:CurvePointAt (e p / ty c r segs i)\n  (setq ty (ccx:GetType e))\n  (cond ((= ty \"LINE\")\n         (setq c (ccx:GetDXF e 10))\n         (list (+ (car c) (* (cos (angle c (ccx:GetDXF e 11))) p))\n               (+ (cadr c) (* (sin (angle c (ccx:GetDXF e 11))) p)) 0.0))\n        ((member ty '(\"CIRCLE\" \"ARC\"))\n         (setq c (ccx:GetDXF e 10) r (ccx:GetDXF e 40))\n         (list (+ (car c) (* r (cos p))) (+ (cadr c) (* r (sin p))) 0.0))\n        (T (setq segs (ccx:Segs e) i (fix p))\n           (if (>= i (length segs)) (setq i (1- (length segs))))\n           (ccx:SegPoint (nth i segs) (- p i)))))\n(defun vlax-curve-getparamatpoint (e pt / ty a)\n  (setq ty (ccx:CurveType e))\n  (cond ((= ty \"LINE\") (distance (ccx:GetDXF e 10) pt))\n        ((= ty \"CIRCLE\") (angle (ccx:GetDXF e 10) pt))\n        ((= ty \"ARC\") (setq a (angle (ccx:GetDXF e 10) pt))\n                      (if (< a (- (car (ccx:ArcAngles e)) 1e-8)) (setq a (+ a (* 2.0 pi))))\n                      a)\n        (T (ccx:Fail \"vlax-curve-getparamatpoint: only LINE, CIRCLE and ARC here\"))))\n\n;;; ---- ٩-د٢) أقرب نقطة على المنحنى. معاملين فقط: extend مش منفّذ. ----\n(defun ccx:OnLine (p q pt / dx dy len f)\n  (setq dx (- (car q) (car p)) dy (- (cadr q) (cadr p)) len (+ (* dx dx) (* dy dy))\n        f (if (> len 0) (/ (+ (* (- (car pt) (car p)) dx) (* (- (cadr pt) (cadr p)) dy)) (float len)) 0.0)\n        f (max 0.0 (min 1.0 f)))\n  (list (+ (car p) (* f dx)) (+ (cadr p) (* f dy)) 0.0))\n(defun ccx:Nearest (pt a b) (if (<= (distance pt a) (distance pt b)) a b))\n;;; القوس من زاوية start بمقدار sweep (موجب = عكس عقارب الساعة)\n(defun ccx:OnArc (cen r start sweep pt / a rel)\n  (setq a (angle cen pt)\n        rel (rem (- a start) (* 2.0 pi)))\n  (if (< rel 0) (setq rel (+ rel (* 2.0 pi))))\n  (if (< sweep 0) (setq rel (rem (- (* 2.0 pi) rel) (* 2.0 pi))))\n  (if (<= rel (abs sweep))\n    (list (+ (car cen) (* r (cos a))) (+ (cadr cen) (* r (sin a))) 0.0)\n    (ccx:Nearest pt\n      (list (+ (car cen) (* r (cos start))) (+ (cadr cen) (* r (sin start))) 0.0)\n      (list (+ (car cen) (* r (cos (+ start sweep)))) (+ (cadr cen) (* r (sin (+ start sweep)))) 0.0))))\n(defun vlax-curve-getclosestpointto (e pt / ty p2 a g best hit)\n  (setq ty (ccx:CurveType e))\n  (if (not (and (listp pt) (numberp (car pt)) (numberp (cadr pt))))\n    (ccx:Fail \"vlax-curve-getclosestpointto: a point is required\"))\n  (setq p2 (list (car pt) (cadr pt) 0.0))\n  (cond ((= ty \"LINE\") (ccx:OnLine (ccx:GetDXF e 10) (ccx:GetDXF e 11) p2))\n        ((= ty \"CIRCLE\") (ccx:OnArc (ccx:GetDXF e 10) (ccx:GetDXF e 40) 0.0 (* 2.0 pi) p2))\n        ((= ty \"ARC\") (setq a (ccx:ArcAngles e))\n                      (ccx:OnArc (ccx:GetDXF e 10) (ccx:GetDXF e 40) (car a) (- (cadr a) (car a)) p2))\n        (T (foreach s (ccx:Segs e)\n             (if (equal (caddr s) 0.0 1e-12)\n               (setq hit (ccx:OnLine (car s) (cadr s) p2))\n               (progn (setq g (ccx:SegArc s))\n                      (setq hit (ccx:OnArc (car g) (cadr g) (caddr g) (cadddr g) p2))))\n             (setq best (if best (ccx:Nearest p2 best hit) hit)))\n           best)))\n\n;;; ---- ٩-هـ) الدفعة اللي بعد العشرة: أسماء بتوقف ١٤–٣٢ ملف ----\n(defun vlax-curve-getstartpoint (e) (vlax-curve-getpointatparam e (vlax-curve-getstartparam e)))\n(defun vlax-curve-getendpoint (e) (vlax-curve-getpointatparam e (vlax-curve-getendparam e)))\n;;; مفيش COM: مفيش كائنات بتتحرر ولا ميثودز على كائنات COM، فالإجابة nil صح\n;;; ومش تخمين — لكن أي اسم مش معروف بيرجع nil مش T.\n(defun vlax-object-released-p (o) nil)\n(defun vlax-erased-p (o)\n  (cond ((ccx:IsEnt o) (if (entget o) nil T))\n        (T nil)))\n(defun vlax-method-applicable-p (o m / n)\n  (setq n (ccx:PropName m))\n  (if (member n '(\"DELETE\" \"UPDATE\" \"REGEN\" \"GETBOUNDINGBOX\" \"ITEM\" \"GETNAME\" \"ADDITEM\" \"ADDOBJECT\" \"GETOBJECT\"))\n    T nil))\n(defun vlax-invoke-method (o m args) (vlax-invoke o m args))\n(defun vla-get-dictionaries (o / d)\n  (if (not (ccx:IsDoc o)) (ccx:Fail \"vla-get-dictionaries: not a document\"))\n  (setq d (namedobjdict))\n  d)\n\n;;; ---- ٩-و) reactors: no-op بتحذير واحد لكل ملف ----\n;;; الملف اللي بيبلّغ بس مش المفروض يموت بسبب الإشعار. بنسجّل الطلب وبنقول\n;;; مرة واحدة في السجل إن الإشعارات مش منفّذة، وبعدها بنسكت.\n(setq *OSACAD-VLR-WARNED* nil)\n(defun ccx:VlrNoop (name)\n  (if (not *OSACAD-VLR-WARNED*)\n    (progn (setq *OSACAD-VLR-WARNED* T)\n           (princ (strcat \"\\n[ccx] note: reactors are not implemented in OSACAD; \" name \" and the others are accepted and ignored (one warning per run)\"))))\n  nil)\n(defun vlr-command-reactor (data callbacks) (ccx:VlrNoop \"vlr-command-reactor\"))\n(defun vlr-object-reactor (objs data callbacks) (ccx:VlrNoop \"vlr-object-reactor\"))\n(defun vlr-dwg-reactor (data callbacks) (ccx:VlrNoop \"vlr-dwg-reactor\"))\n(defun vlr-editor-reactor (data callbacks) (ccx:VlrNoop \"vlr-editor-reactor\"))\n(defun vlr-remove (r) nil)\n(defun vlr-remove-all () nil)\n(defun vlr-reactors (k) nil)\n\n;;; ---- ٩-ز) طول البولي لاين بالقوسات (bulge) ----\n;;; مش مجموع أطوال مستقيمة: القوس اللي في المقطع بيتحسب قوس حقيقي.\n;;; bulge b: الزاوية المحصورة = 4*atan(b)، نصف القطر = الوتر/(2 sin(θ/2))،\n;;; والطول = r*θ. b = 0 يعني مقطع مستقيم.\n(defun ccx:AllDXF (e k / L out)\n  (setq L (entget e) out nil)\n  (foreach p L (if (and (listp p) (= (car p) k)) (setq out (cons (cdr p) out))))\n  (reverse out))\n(defun ccx:BulgeLen (p1 p2 b / c th r)\n  (if (or (null b) (equal b 0.0 1e-12))\n    (distance p1 p2)\n    (progn (setq c (distance p1 p2)\n                 th (* 4.0 (atan b))\n                 r (/ c (* 2.0 (sin (/ th 2.0)))))\n           (abs (* r th)))))\n(defun ccx:PolyLen (e) (apply '+ (mapcar 'ccx:SegLen (ccx:Segs e))))\n\n;;; ---- ٩-ح) safe arrays: قوائم عادية عندنا ----\n;;; مفيش COM، فالـsafearray قائمة LISP عادية. الأبعاد بتتحفظ كأول عنصر\n;;; في القائمة عشان get-dimension ترجّع الصح. القيم بتتخزّن وتتقرأ زي ما هي.\n(defun ccx:Nils (n / i out) (setq i 0 out nil) (while (< i n) (setq out (cons nil out) i (1+ i))) out)\n(defun ccx:IsSA (a) (and (listp a) (= (car a) 'OSACAD-SA)))\n;;; القيم في جدول عام برقم المصفوفة، عشان fill و put يغيّروا نفس المصفوفة زي أوتوكاد.\n(setq *OSACAD-SA* nil *OSACAD-SA-N* 0)\n(setq vlax-vbEmpty 0 vlax-vbNull 1 vlax-vbInteger 2 vlax-vbLong 3 vlax-vbSingle 4 vlax-vbDouble 5\n      vlax-vbString 8 vlax-vbObject 9 vlax-vbBoolean 11 vlax-vbVariant 12)\n(defun ccx:SANew (typ bs vals)\n  (setq *OSACAD-SA-N* (1+ *OSACAD-SA-N*))\n  (setq *OSACAD-SA* (cons (cons *OSACAD-SA-N* vals) *OSACAD-SA*))\n  (list 'OSACAD-SA typ (car bs) *OSACAD-SA-N* bs))\n(defun ccx:SASet (a vals / id)\n  (setq id (cadddr a))\n  (setq *OSACAD-SA* (mapcar '(lambda (x) (if (= (car x) id) (cons id vals) x)) *OSACAD-SA*))\n  vals)\n;;; (gap 5.4): up to four dimensions. The header is (OSACAD-SA type (lo hi) id bounds): (caddr a) is still the first\n;;; dimension's pair, and bounds is the list of every dimension's (lo hi). Values are one flat list in row-major order (the last\n;;; index runs fastest); vlax-safearray->list hands them back nested, one list per row, and fill takes the same nesting.\n(defun ccx:SABound (b)\n  (cond ((and (listp b) (numberp (car b)) (numberp (cdr b))) (list (car b) (cdr b)))\n        ((and (listp b) (numberp (car b)) (numberp (cadr b))) (list (car b) (cadr b)))\n        (T (ccx:Fail \"vlax-make-safearray: each bound must be (lower . upper)\"))))\n(defun ccx:SACount (bs / n)\n  (setq n 1)\n  (foreach b bs (setq n (* n (1+ (- (cadr b) (car b))))))\n  n)\n(defun vlax-make-safearray (typ dims dims2 dims3 dims4 / bs b n)\n  (setq bs nil)\n  (foreach d (list dims dims2 dims3 dims4)\n    (if d\n      (progn (setq b (ccx:SABound d))\n             (if (< (1+ (- (cadr b) (car b))) 0) (ccx:Fail \"vlax-make-safearray: the upper bound is below the lower bound\"))\n             (setq bs (append bs (list b))))))\n  (if (null bs) (ccx:Fail \"vlax-make-safearray: the bounds must be a list or (lower . upper)\"))\n  (setq n (ccx:SACount bs))\n  (if (> n 1000000) (ccx:Fail \"vlax-make-safearray: the array would hold more than 1000000 elements\"))\n  (ccx:SANew typ bs (ccx:Nils n)))\n(defun ccx:SADims (a) (if (nth 4 a) (nth 4 a) (list (caddr a))))\n(defun ccx:SAValues (a)\n  (cond ((ccx:IsSA a) (cdr (assoc (cadddr a) *OSACAD-SA*)))\n        ((and (listp a) (numberp (car a))) a)   ; النقط اللي المحرك بيرجّعها قوائم عادية\n        (T (ccx:Fail \"not a safearray\"))))\n(defun ccx:SAFlat (vals bs / out n0)\n  (if (null (cdr bs))\n    (progn (if (/= (length vals) (ccx:SACount bs)) (ccx:Fail \"vlax-safearray-fill: the number of values does not match the bounds\")) vals)\n    (progn\n      (setq n0 (1+ (- (cadr (car bs)) (car (car bs)))) out nil)\n      (if (/= (length vals) n0) (ccx:Fail \"vlax-safearray-fill: the number of values does not match the bounds\"))\n      (foreach v vals (foreach x (ccx:SAFlat v (cdr bs)) (setq out (cons x out))))\n      (reverse out))))\n(defun vlax-safearray-fill (a vals)\n  (if (not (ccx:IsSA a)) (ccx:Fail \"vlax-safearray-fill: not a safearray\"))\n  (ccx:SASet a (ccx:SAFlat vals (ccx:SADims a)))\n  a)\n;;; the first n of the given indexes, and an error when the count is not n (a missing index is nil, so counting non-nil is exact)\n(defun ccx:SAIdxs (fn lst n / c out)\n  (setq c 0 out nil)\n  (foreach x lst (if (and x (< c n)) (setq out (cons x out) c (1+ c))))\n  (if (/= c n) (ccx:Fail (strcat fn \": this array has \" (itoa n) \" dimension(s); give exactly that many indexes\")))\n  (reverse out))\n(defun ccx:SAIndex (fn a idxs / bs k d i)\n  (if (not (ccx:IsSA a)) (ccx:Fail (strcat fn \": not a safearray\")))\n  (setq bs (ccx:SADims a))\n  (setq idxs (ccx:SAIdxs fn idxs (length bs)))\n  (setq k 0 d 0)\n  (foreach b bs\n    (setq i (nth d idxs))\n    (if (not (numberp i)) (ccx:Fail (strcat fn \": an index must be a number\")))\n    (if (or (< i (car b)) (> i (cadr b))) (ccx:Fail (strcat fn \": index out of range (dimension \" (itoa (1+ d)) \")\")))\n    (setq k (+ (* k (1+ (- (cadr b) (car b)))) (- i (car b))) d (1+ d)))\n  k)\n(defun vlax-safearray-get-element (a i j k l)\n  (nth (ccx:SAIndex \"vlax-safearray-get-element\" a (list i j k l)) (ccx:SAValues a)))\n;;; (vlax-safearray-put-element array index... value): the value comes right after the indexes, so its place depends on the dimension count\n(defun vlax-safearray-put-element (a p1 p2 p3 p4 p5 / n all v)\n  (if (not (ccx:IsSA a)) (ccx:Fail \"vlax-safearray-put-element: not a safearray\"))\n  (setq n (length (ccx:SADims a)) all (list p1 p2 p3 p4 p5) v (nth n all))\n  (ccx:SASet a (ccx:SAReplace (ccx:SAValues a) (ccx:SAIndex \"vlax-safearray-put-element\" a (ccx:SATake all n)) v))\n  v)\n(defun ccx:SATake (L n / out)\n  (setq out nil)\n  (while (and L (> n 0)) (setq out (cons (car L) out) L (cdr L) n (1- n)))\n  (reverse out))\n(defun ccx:SAReplace (L i v / n out)\n  (setq n 0 out nil)\n  (foreach x L (setq out (cons (if (= n i) v x) out) n (1+ n)))\n  (reverse out))\n(defun ccx:SADimOf (fn a d)\n  (if (not (ccx:IsSA a)) (ccx:Fail (strcat fn \": not a safearray\")))\n  (if (or (not (numberp d)) (< d 1) (> d (length (ccx:SADims a)))) (ccx:Fail (strcat fn \": the dimension must be 1 to \" (itoa (length (ccx:SADims a))))))\n  (nth (1- d) (ccx:SADims a)))\n(defun vlax-safearray-get-dim (a) (if (ccx:IsSA a) (length (ccx:SADims a)) (ccx:Fail \"vlax-safearray-get-dim: not a safearray\")))\n(defun vlax-safearray-get-l-bound (a d) (car (ccx:SADimOf \"vlax-safearray-get-l-bound\" a d)))\n(defun vlax-safearray-get-u-bound (a d) (cadr (ccx:SADimOf \"vlax-safearray-get-u-bound\" a d)))\n(defun vlax-safearray-type (a) (if (ccx:IsSA a) (cadr a) (ccx:Fail \"vlax-safearray-type: not a safearray\")))\n(defun ccx:SANest (vals bs / n0 sz out i chunk j)\n  (if (null (cdr bs))\n    vals\n    (progn\n      (setq n0 (1+ (- (cadr (car bs)) (car (car bs)))) sz (ccx:SACount (cdr bs)) out nil i 0)\n      (while (< i n0)\n        (setq chunk nil j 0)\n        (while (< j sz) (setq chunk (cons (car vals) chunk) vals (cdr vals) j (1+ j)))\n        (setq out (cons (ccx:SANest (reverse chunk) (cdr bs)) out) i (1+ i)))\n      (reverse out))))\n(defun vlax-safearray->list (a) (if (ccx:IsSA a) (ccx:SANest (ccx:SAValues a) (ccx:SADims a)) (ccx:SAValues a)))\n(defun vlax-list->safearray (typ vals) (ccx:SANew typ (list (list 0 (+ (length vals) -1))) vals))\n\n;;; ---- ٩-ط) الدفعة الثالثة: أسماء بتقفل ملفات كتير ----\n(defun vlax-put (o p v) (vlax-put-property o p v))\n(defun vla-get-isxref (o) nil)\n(defun vlax-write-enabled-p (o) (if (ccx:IsDoc o) T (if (ccx:IsEnt o) T T)))\n(defun vlax-make-variant (v typ) v)\n(defun vla-get-length (e) (if (ccx:IsEnt e) (ccx:CurveLen e) (ccx:Fail \"vla-get-length: not an entity\")))\n(defun vla-get-lock (o) (if (ccx:IsLayerObj o) (if (= (logand (ccx:LayerFlags (cadr o)) 4) 4) T nil)\n                            (ccx:Fail \"vla-get-lock: only layers have a lock flag here\")))\n(defun vla-put-lock (o v) (if (ccx:IsLayerObj o) nil (ccx:Fail \"vla-put-lock: only layers have a lock flag here\")))\n(defun ccx:LayerColor (nm / L c)\n  (setq L (tblsearch \"LAYER\" nm))\n  (setq c (if L (cdr (assoc 62 L)) nil))\n  (if c (abs c) 7))\n(defun ccx:LayerFlags (nm / L)\n  (setq L (tblsearch \"LAYER\" nm))\n  (if L (cdr (assoc 70 L)) 0))\n(defun vla-get-color (o / c)\n  (cond ((ccx:IsEnt o) (setq c (ccx:GetDXF o 62)) (if c c 256))\n        ((ccx:IsLayerObj o) (setq c (ccx:LayerColor (cadr o))) (if c c 7))\n        (T (ccx:Fail \"vla-get-color: not an entity or a layer\"))))\n(defun vla-put-color (o v) (if (ccx:IsEnt o) (progn (ccx:SetColor o v) nil) (ccx:Fail \"vla-put-color: not an entity\")))\n\n;;; ---- ١٠) توصيلات vlax-* (get-acad-object / invoke / get-property / ...) ----\n;;; دول أسماء التوصيل اللي الكوربس بيستخدمها: app object، استدعاء ميثود، قراءة/كتابة\n;;; خاصية، وسؤال «الخاصية دي موجودة؟». اللي مش ممكن بترمي رسالة باسمه.\n\n(defun vlax-release-object (o) nil)   ; مفيش كائنات COM عندنا، فالإفراج مالهوش أثر\n\n;; 0.31.318: الخاصية بتتكتب سترينج أو رمز، زي أوتوكاد: (vlax-get-property o \"Layer\") و (vlax-get-property o 'Layer)\n;; الاتنين صح. قبل كده الرمز كان بيترفض، و13 ملف من الكوربس ماتوا على الرسالة دي.\n(defun ccx:PropName (p)\n  (cond ((= (type p) 'STR) (strcase p))\n        ((= (type p) 'SYM) (strcase (vl-symbol-name p)))\n        (T (ccx:Fail \"vlax: property name must be a string or a symbol\"))))\n\n(defun vlax-get-property (o p / n)\n  (setq n (ccx:PropName p))\n  (cond\n    ((= n \"NAME\") (vla-get-name o))\n    ((= n \"OBJECTNAME\") (vla-get-objectname o))\n    ((= n \"LAYER\") (vla-get-layer o))\n    ((= n \"TEXTSTRING\") (vla-get-textstring o))\n    ((= n \"TAGSTRING\") (vla-get-tagstring o))\n    ((= n \"EFFECTIVENAME\") (vla-get-effectivename o))\n    ((= n \"HANDLE\") (if (ccx:IsEnt o) (ccx:GetDXF o 5) (ccx:Fail \"vlax-get-property: Handle needs an entity\")))\n    ((= n \"AREA\") (if (ccx:IsEnt o) (ccx:GetArea o) (ccx:Fail \"vlax-get-property: Area needs an entity\")))\n    ((= n \"DOCUMENT\") (vlax-get-acad-object))\n    ((= n \"MODELSPACE\") (vla-get-modelspace o))\n    ((= n \"BLOCKS\") (vla-get-blocks o))\n    ((= n \"LAYERS\") (vla-get-layers o))\n    ((= n \"VERSION\") (vla-get-version o))\n    ((= n \"CAPTION\") (vla-get-caption o))\n    ((= n \"FULLNAME\") (vla-get-fullname o))\n    ((= n \"COUNT\") (if (ccx:IsColl o) (vla-get-count o) (ccx:Fail \"vlax-get-property: Count needs a collection\")))\n    (T (ccx:Fail (strcat \"vlax-get-property: property \" n \" is not supported by this engine\")))))\n\n(defun vlax-put-property (o p v / n)\n  (setq n (ccx:PropName p))\n  (cond\n    ((= n \"LAYER\") (vla-put-layer o v))\n    ((= n \"TEXTSTRING\") (vla-put-textstring o v))\n    ((= n \"LOCK\") (vla-put-lock o v))\n    (T (ccx:Fail (strcat \"vlax-put-property: property \" n \" is not supported by this engine\")))))\n\n;;; تلات حالات، زي ما اتقرر: موجود ومنفذ = T، موجود في أوتوكاد ومش منفذ هنا = nil\n;;; مع تحذير في السجل، مش موجود خالص = nil في هدوء.\n(defun ccx:PropImplemented (n)\n  (member n '(\"NAME\" \"OBJECTNAME\" \"LAYER\" \"TEXTSTRING\" \"TAGSTRING\" \"EFFECTIVENAME\"\n              \"HANDLE\" \"AREA\" \"DOCUMENT\" \"MODELSPACE\" \"BLOCKS\" \"LAYERS\" \"COUNT\"\n              \"VERSION\" \"CAPTION\" \"FULLNAME\")))\n(defun ccx:PropKnownInAcad (n)\n  (member n '(\"AREA\" \"COLOR\" \"LINETYPE\" \"LINEWEIGHT\" \"PLOTSTYLE\" \"THICKNESS\" \"ELEVATION\"\n              \"CENTER\" \"RADIUS\" \"STARTANGLE\" \"ENDANGLE\" \"STARTTANGENT\" \"ENDTANGENT\"\n              \"LENGTH\" \"NORMAL\" \"COORDINATES\" \"VERTICES\" \"CLOSED\" \"CONSTANT\"\n              \"INSERTIONPOINT\" \"ROTATION\" \"SCALEFACTOR\" \"HEIGHT\" \"WIDTH\" \"JUSTIFICATION\"\n              \"ALIGNMENT\" \"STYLE\" \"PATTERNNAME\" \"PATTERNSCALE\" \"PATTERNANGLE\"\n              \"TRUECOLOR\" \"VISIBLE\" \"FREZEN\" \"LOCKED\" \"PLOTABLE\" \"VIEWPORTDEFAULT\"\n              \"PAPERSPACE\" \"ACTIVELAYOUT\" \"LAYOUTS\" \"DICTIONARY\" \"GROUPS\" \"PREFERENCES\"\n              \"WINDOWSTATE\" \"ACTIVE\" \"APPLICATION\" \"DATABASE\")))\n(defun vlax-property-available-p (o p / n)\n  (setq n (ccx:PropName p))\n  (cond ((ccx:PropImplemented n) T)\n        ((ccx:PropKnownInAcad n)\n         (princ (strcat \"\\n[ccx] note: property \" n \" exists in AutoCAD but is not implemented in OSACAD yet\"))\n         nil)\n        (T nil)))\n\n;;; vlax-get-or-create-object: \"AutoCAD.Application\" وأي نسخة منه بترجع كائن التطبيق\n;;; اللي عندنا، وأي اسم تاني بيرمي برسالة واضحة (مفيش COM على الموبايل).\n(defun ccx:IsAcadProgId (n)\n  (or (= n \"AUTOCAD.APPLICATION\")\n      (and (wcmatch n \"AUTOCAD.APPLICATION.*\") T)\n      (= n \"AUTOCAD.APPLICATION.19\") (= n \"AUTOCAD.APPLICATION.19.0\")))\n(defun vlax-get-or-create-object (prog / n)\n  (setq n (strcase (if (= (type prog) 'STR) prog (ccx:Fail \"vlax-get-or-create-object: the program id must be a string\"))))\n  (cond ((ccx:IsAcadProgId n) (vlax-get-acad-object))\n        (T (ccx:Fail (strcat \"vlax-get-or-create-object: \" n \" is not available in OSACAD (no COM on mobile); only AutoCAD.Application is answered\")))))\n\n;;; vlax-invoke: الميثودز اللي بنعرفها بتروح على الدوال المقابلة، وأي اسم تاني بيرمي\n(defun vlax-invoke (o m args / n a)\n  (setq n (ccx:PropName m))\n  (setq a (if args args nil))\n  (cond\n    ((= n \"DELETE\") (vla-delete o))\n    ((= n \"UPDATE\") nil)\n    ((= n \"REGEN\") (vla-regen o))\n    ((= n \"GETBOUNDINGBOX\") (vla-getboundingbox o))\n    ((= n \"ITEM\") (vla-item o (car a)))\n    ((= n \"GETNAME\") (vla-get-name o))\n    (T (ccx:Fail (strcat \"vlax-invoke: method \" n \" is not supported by this engine\")))))\n\n;;; ---- ٩) أمر المساعدة --------------------------------------------\n(defun c:CCXHELP ()\n  (princ \"\\n=== CNR Mobile Compatibility Layer v2 ===\")\n  (princ \"\\nccx:GetLayer / ccx:SetLayer / ccx:GetType / ccx:GetDXF / ccx:SetDXF\")\n  (princ \"\\nccx:GetText / ccx:SetText / ccx:GetColor / ccx:SetColor\")\n  (princ \"\\nccx:GetArea / ccx:GetAreaByCommand / ccx:PlArea\")\n  (princ \"\\nccx:CountBlocks / ccx:SelectionCount / ccx:First / ccx:BBox\")\n  (princ \"\\nccx:AddLine / ccx:AddText / ccx:Move / ccx:Delete\")\n  (princ \"\\nccx:GetPoint / ccx:GetString / ccx:GetNumber\")\n  (princ \"\\nccx:EntBox / ccx:BBox (هندسي بالكامل، بدون vla)\")\n  (princ \"\\nvla-: activedocument, modelspace, blocks, layers, item, get-name, objectname,\")\n  (princ \"\\n      get-layer, put-layer, get-textstring, put-textstring, get-tagstring,\")\n  (princ \"\\n      get-effectivename, delete, regen, put-lock, startundomark, endundomark\")\n  (princ \"\\nكل الدوال دي بدائل عملية، مش ActiveX حقيقي.\")\n  (princ)\n)\n\n";
  function create(host0) {
    /* 0.31.328 (audit F9): (osacad-cmd "...") used to forward whatever text it was given to the app's command
       parser. The app's typed commands are a closed set (the switch in cadcore.js cmd()), so the engine checks
       the verb against that same set before anything is forwarded, and refuses an empty line. A verb this app
       does not run is an error here, not a message for the app to ignore. */
    const APPCMDS = new Set(["LINE","PLINE","CIRCLE","ARC","TEXT","ELLIPSE","HATCHLINES","SPLINEFLAT","BLOCK","INSERT","EXPLODE","ERASE","MATCHPROP","LEVEL","TOLEVEL","LEVELLEGEND","JOIN","STRETCH","FILLET","CHAMFER","ARRAY","MOVE","COPY","ROTATE","SCALE","MIRROR","OFFSET","TRIM","EXTEND","WINDOW","DIMRAD","DIMDIA","DIMLIN","DIM","HATCH","LAYOFF","LAYON","LAYCOLOR","CHLAYER","LAYER","RECTANG","POLYGON","BREAK","DIST","AREA","LIST","POLARRAY","LENGTHEN","PATHARRAY","PURGE","SELECTSIMILAR","ALIGN","U","UNDO","REDO"]);
    /* the app writes into its own folder, so it is given a file NAME and never a path: a path that tries to leave
       (a .. segment), or an absolute device path the app cannot honour, is refused rather than silently redirected
       into app storage. A Windows drive path is reduced to its file name, which is what the app did with it anyway. */
    /* 0.31.329 (audit F9, second pass): the command list is asked for, not assumed. A host that declares its
       typed commands (docHost does, from cadcore commands()) is authoritative for anything it adds; the
       built-in list stays as the fallback so an older host that exposes nothing still works. Asking is the
       point: a hardcoded copy would refuse a command the app had just gained, and the user would see a LISP
       error on something that works. The path refusals below stay in the engine and never depend on the host. */
    const hostCmds = () => { if (!host.commands) return APPCMDS; try { const l = host.commands(); if (!l) return APPCMDS; const s2 = new Set(APPCMDS); (Array.isArray(l) ? l : String(l).split(/[\s,]+/)).forEach(v => { const u = String(v == null ? "" : v).trim().toUpperCase(); if (u) s2.add(u); }); return s2; } catch (e) { return APPCMDS; } };
    let cmdAllow = null;
    const fileBase = (given) => {
      const raw = String(given == null ? "" : given).trim();
      if (!raw) err("open: a file name is required");
      if (raw.length > 120) err("open: the file name is longer than 120 characters");
      if (raw === "." || raw === "..") err("open: " + raw + " is not a file name");
      if (raw.charAt(0) === "/") err("open: " + raw + " is a device path this app cannot write to");
      if (raw.split(/[\\\/]+/).some(seg => seg === "..")) err("open: " + raw + " tries to leave the app folder");
      const base = raw.split(/[\\\/]+/).filter(Boolean).pop() || "";
      if (!base || base === "." || base === "..") err("open: " + raw + " is not a file name");
      return base;
    };
    const host = host0 || {}; const g = new Map(), cmds = {}; let steps = 0, LIM = host.stepLimit || 30000000, t0 = Date.now(); const TLIM = host.timeLimitMs || 8000, TOTAL = host.totalLimitMs || 600000; let asyncMode = false, tA = 0; /* RC72: async runs hand control back to the screen about every 150 ms of work, so the 8 s limit applies to sync runs; async runs keep the step limit and a 10 minute total cap, and the Cancel button works at every hand-back */ const MAXD = host.maxDepth || 1000, MAXL = 100000, MAXS = 1000000, out = [];
    let ini = { bits: 0, kw: "" }, lastPt = [0, 0, 0], lastSS = null, ssCount = 0;
    const print = s => { out.push(s); if (host.print) host.print(s); };
    const err = m => { throw new LErr(m); }; const charge = n => { steps += n; if (steps > LIM) throw new Fatal("stopped: the program ran too long (step limit)"); };
    const num = (x, w) => { if (!isNum(x)) err("bad argument type: numberp: " + fmt(x, 1)); return uv(x); };
    const int = (x, w) => { if (typeof x !== "number" || !Number.isInteger(x)) err("bad argument type: integerp: " + fmt(x, 1)); return x; };
    const S = x => { if (!isStr(x)) err("bad argument type: stringp: " + fmt(x, 1)); return x.str; };
    /* 0.31.310: a variable name may be written as a string or as a quoted symbol.
       Real routines use both forms: (getvar "CMDECHO") and (getvar 'CMDECHO).
       Anything that is neither a string nor a symbol still fails as a string, so
       (getvar nil) keeps AutoCAD's own error. */
    /* 0.31.312: two kinds of system variable, answered differently on purpose.
       INFORMATIONAL - they only describe the program, so a documented default is safe.
       BEHAVIOURAL  - they change what a routine draws. A constant invented here would make a
       routine produce different geometry than it does in AutoCAD, so each of these must be the
       app's real state. Where the app has a setting, getvar reads it: OSMODE comes from
       host.getOsmode (the app's running snaps), CLAYER/CTAB/INSUNITS from the open drawing, DIM*
       from the drawing's DIMSTYLE. Where the app genuinely has no such setting, the value below is
       OUR documented behaviour, and it equals AutoCAD's own initial value, taken from Autodesk's
       reference page for that variable (POLARANG initial 90, PLINEWID 0.0000, OFFSETDIST -1.0000,
       OFFSETGAPTYPE 0, PDMODE 0; pages fetched 2026-12-17, listed in README_HANDOVER_ar.md).
       Nothing here is presented as AutoCAD's setting when it is only ours. */
    /* 0.31.341: UNDOCTL answered nil, so Lee Mac's LM:ENDUNDO - (logand 8 (getvar 'undoctl)) - died with
       "bad argument type: integerp: nil" in six corpus files. AutoCAD answers a bitmask; bit 8 means a command
       group is open. Our undo group belongs to the run (rule 1 in HANDOVER_STATE) and a program can neither open
       nor close it, so we answer 1 - undo is available, no group is open - and the loop ends at once. */
    const SYSINFO = { UNDOCTL: 1, ACADVER: "19.0s (LMS Tech)", PROGRAM: "OSACAD", LOGINNAME: "", CMDACTIVE: 0,
      BLOCKEDITOR: 0, REFEDITNAME: "", EXPERT: 0, CVPORT: 2, QAFLAGS: 0,
      /* 0.31.316: added from the names the corpus actually set and we refused. Types and initial values
         from Autodesk's own pages (fetched 2026-12-17): ERRNO Integer 0, SECURELOAD Integer 1. */
      ERRNO: 0, SECURELOAD: 1 };
    const SYSBEHAVIOUR = { CMDECHO: 1, INSNAME: "", ATTDIA: 0, ATTREQ: 1, PEDITACCEPT: 0, BLIPMODE: 0,
      TEXTSTYLE: "Standard", POLARANG: mk(Math.PI / 2, true), OFFSETDIST: mk(-1, true), SETBYLAYERMODE: 255,
      CELWEIGHT: -1, PLINEWID: mk(0, true), CECOLOR: "BYLAYER", CELTYPE: "BYLAYER", CETRANSPARENCY: 0,
      UCSFOLLOW: 0, WORLDUCS: 1, OFFSETGAPTYPE: 0, ORTHOMODE: 0, SNAPMODE: 0, PDMODE: 0,
      /* 0.31.316: same source. ANGBASE Real 0.0000, ANGDIR Integer 0, HPGAPTOL Real 0.0000,
         DIMLWD Enum -2. ANGBASE and ANGDIR change the geometry a routine draws, so they are here
         rather than in the informational table; a value the drawing carries still wins for DIMLWD. */
      ANGBASE: mk(0, true), ANGDIR: 0, HPGAPTOL: mk(0, true), DIMLWD: -2 };
    const SYSDEF = Object.assign({}, SYSINFO, SYSBEHAVIOUR);
    const sysDef = n => { if (!(n in SYSDEF)) return undefined; const v = SYSDEF[n]; return typeof v === "string" ? str(v) : v; };
    const vname = x => (x && typeof x === "object" && !isStr(x) && typeof x.s === "string") ? x.s : S(x);
    /* (gap 5.6, decision A): integer results WRAP to 32 bits, as AutoLISP does, instead of raising. One rule, here; + - * 1+ 1- go through it (multiplication via Math.imul so the low bits stay exact above 2^53). Reals are untouched. */
    const chkInt = (v, r) => { if (!r && (v > I32 || v < -I32 - 1)) { const w = ((v % 4294967296) + 4294967296) % 4294967296; return w >= 2147483648 ? w - 4294967296 : w; } return v; };
    const truthy = x => !isNil(x) && x !== false;
    const toPt = (p0, w, keep3) => { const p = Array.isArray(p0) ? p0.map(uv) : p0; if (!Array.isArray(p) || p.length < 2 || p.length > 3 || p.some(v => typeof v !== "number" || !isFinite(v))) err("bad point argument: " + fmt(p0, 1)); if (!keep3 && p.length === 3 && Math.abs(p[2]) > 1e-12) err((w || "function") + ": 3D point not supported (z must be 0)"); return keep3 ? [p[0], p[1], p[2] || 0] : [p[0], p[1]]; };
    const P3 = p => [mk(p[0], true), mk(p[1], true), { real: 0 }];
    const B = {}; const def = (names, f) => names.split(" ").forEach(n => B[n.toUpperCase()] = f); const defg = (names, f) => { f.gen = true; def(names, f); };
    const mkfn = (name, params, body) => ({ fn: true, name, params, body });
    /* ----- evaluation (dynamic scoping, as in AutoLISP: no closures) ----- */
    const evAtom = x => { if (isSym(x)) { const s = x.s; if (g.has(s)) return g.get(s); if (s === "NIL") return NIL; if (s === "T") return true; if (s === "PI") return { real: Math.PI }; if (B[s]) return B[s]; return NIL; } return x; };
    /* 0.31.309: reserved names are registered through defstub(name, reason) instead of being
       recognised by their error text. The registry generator reads this table, so a name is a
       stub by construction, and a real definition (compat layer or builtin) always wins. */
    const STUBS = new Map();
    const defstub = (n, why) => { STUBS.set(String(n).toUpperCase(), why); };
    defstub("VLA-SAVEAS", "saving a file from LISP is not supported in OSACAD; use the app's save/export");
    defstub("VLAX-CREATE-OBJECT", "creating COM objects is not available in OSACAD (no COM on mobile)");
    defstub("VLA-GETINTERFACEOBJECT", "COM interfaces are not available in OSACAD (no COM on mobile)");
    defstub("VLA-IMPORT", "importing a file from LISP is not supported in OSACAD; use the app's open");
    defstub("VLA-EXPORT", "exporting a file from LISP is not supported in OSACAD; use the app's export");
    /* A gap is fixable but not implemented yet: it throws, it counts as MISSING, and it never makes a file unachievable. */
    const GAPS = new Map();
    const defgap = (n, why) => { GAPS.set(String(n).toUpperCase(), why); };
    defgap("VLA-GETATTRIBUTES", "block attributes are not implemented in OSACAD yet (fixable gap)");
    defgap("VLA-ADD", "adding objects to a collection is not implemented yet (fixable gap)");
    defgap("VLAX-CURVE-GETFIRSTDERIV", "first derivative is not implemented yet (fixable gap)");
    defgap("VLA-COPY", "copying an object is not implemented yet (fixable gap)");

    const lookupFn = h => { const v = g.get(h.s); if (isFn(v)) return v; if (B[h.s]) return B[h.s]; if (STUBS.has(h.s.toUpperCase())) err(h.s + ": " + STUBS.get(h.s.toUpperCase()));
      if (GAPS.has(h.s.toUpperCase())) err(h.s + ": " + GAPS.get(h.s.toUpperCase()));
      if (/^(VLA|VLAX|VLR|VLAX-)-/.test(h.s)) err(h.s + " is not supported (ActiveX/reactor functions are not available)"); err("no function definition: " + h.s); };
    function* ev(x, d) { if (++steps > LIM) throw new Fatal("stopped: the program ran too long (step limit)"); if ((steps & 2047) === 0) { const nw = Date.now(); if (asyncMode) { if (nw - tA > TOTAL) throw new Fatal("stopped: the program ran too long without a break (time limit)"); if (nw - t0 > 150) { const ans = yield { kind: "tick", n: cmdN, work: true }; if (ans && ans.cancel) err("Function cancelled"); t0 = Date.now(); } } else if (nw - t0 > TLIM) throw new Fatal("stopped: the program ran too long without a break (time limit)"); } if (d > MAXD) throw new Fatal("stopped: recursion too deep");
      if (!Array.isArray(x)) return evAtom(x); if (!x.length) return NIL; curForm = x; const h = x[0];
      if (isSym(h)) { switch (h.s) {
        case "QUOTE": return x[1]; case "FUNCTION": { const a = x[1]; return (Array.isArray(a) && isSym(a[0]) && a[0].s === "LAMBDA") ? mkfn("", lp(a[1]), a.slice(2)) : a; }
        case "LAMBDA": return mkfn("", lp(x[1]), x.slice(2));
        case "SETQ": { let v = NIL; for (let i = 1; i < x.length; i += 2) { if (!isSym(x[i])) err("bad argument type: symbolp: " + fmt(x[i], 1)); if (x[i].s === "T" || x[i].s === "NIL") err("cannot assign to " + x[i].s); v = i + 1 < x.length ? yield* ev(x[i + 1], d + 1) : NIL; g.set(x[i].s, v); } return v; }
        case "IF": return truthy(yield* ev(x[1], d + 1)) ? yield* ev(x[2], d + 1) : (x.length > 3 ? yield* ev(x[3], d + 1) : NIL);
        case "COND": { for (let i = 1; i < x.length; i++) { const c = x[i]; if (!Array.isArray(c)) err("bad argument type: listp: " + fmt(c, 1)); const t = c.length ? yield* ev(c[0], d + 1) : NIL; if (truthy(t)) { let r = t; for (let j = 1; j < c.length; j++) r = yield* ev(c[j], d + 1); return r; } } return NIL; }
        case "PROGN": { let r = NIL; for (let i = 1; i < x.length; i++) r = yield* ev(x[i], d + 1); return r; }
        case "AND": { for (let i = 1; i < x.length; i++) if (!truthy(yield* ev(x[i], d + 1))) return NIL; return true; }
        case "OR": { for (let i = 1; i < x.length; i++) if (truthy(yield* ev(x[i], d + 1))) return true; return NIL; }
        case "WHILE": { let r = NIL; while (truthy(yield* ev(x[1], d + 1))) { charge(1); for (let i = 2; i < x.length; i++) r = yield* ev(x[i], d + 1); } return NIL; }
        case "REPEAT": { const n = int(yield* ev(x[1], d + 1), "repeat"); let r = NIL; for (let k = 0; k < n; k++) { charge(1); for (let i = 2; i < x.length; i++) r = yield* ev(x[i], d + 1); } return r; }
        /* 0.31.309 (corpus: the vlax plumbing names): (vlax-for sym coll body...) walks a collection the shim hands back. */
        case "VLAX-FOR": { if (!isSym(x[1])) err("bad argument type: symbolp: " + fmt(x[1], 1)); const coll0 = yield* ev(x[2], d + 1); const items = collItems(coll0); const nm0 = x[1].s, had0 = g.has(nm0), old0 = g.get(nm0); let r0 = NIL;
          try { for (const it of items) { charge(1); g.set(nm0, it); for (let i = 3; i < x.length; i++) r0 = yield* ev(x[i], d + 1); } } finally { if (had0) g.set(nm0, old0); else g.delete(nm0); } return r0; }
        case "FOREACH": { if (!isSym(x[1])) err("bad argument type: symbolp: " + fmt(x[1], 1)); const l = lstOf(yield* ev(x[2], d + 1)).slice(); const nm = x[1].s, had = g.has(nm), old = g.get(nm); let r = NIL;
          try { for (const it of l) { charge(1); g.set(nm, it); for (let i = 3; i < x.length; i++) r = yield* ev(x[i], d + 1); } } finally { if (had) g.set(nm, old); else g.delete(nm); } return r; }
        case "DEFUN": { if (!isSym(x[1])) err("bad argument type: symbolp: " + fmt(x[1], 1)); const ps = (x[2] === undefined || (isSym(x[2]) && String(x[2].s).toUpperCase() === "NIL")) ? [] : x[2]; if (!Array.isArray(ps) || ps.some(p => !isSym(p))) err("defun: bad argument list");
        /* 0.31.327 (audit F7, second half): the audit asked for duplicate parameter names to be rejected. I tried
           it and a real corpus library broke on it - dtgoitia's "0 - Function library.lsp" defines a function with
           PC listed twice and is used in production, which is evidence that AutoCAD accepts it. Rejecting it would
           refuse files that work today, so the check is NOT here. Left for the parent to decide with that evidence
           in hand rather than enforced on a guess. */ const nm = x[1].s; const fnv = mkfn(nm, ps, x.slice(3)); g.set(nm, fnv); if (nm.startsWith("C:")) cmds[nm.slice(2)] = fnv; return x[1]; }
      } }
      let f; if (isSym(h)) f = lookupFn(h); else f = yield* ev(h, d + 1);
      const args = []; for (let i = 1; i < x.length; i++) { const a = x[i]; args.push(Array.isArray(a) ? yield* ev(a, d + 1) : evAtom(a)); }
      curForm = x; return yield* call(f, args, d); }
    /* 0.31.309: AutoLISP allows a bare nil where the parameter list goes - (lambda nil 3), (defun f nil 3). */
    const lp = v => (v === undefined || (isSym(v) && String(v.s).toUpperCase() === "NIL")) ? [] : v;
    /* 0.31.325 (audit F5, second half): a runtime error names the function it happened in, the line, the failing
       expression and a short LISP stack. The other engine reports positions for syntax errors only; this is the
       piece where we can be visibly better. The first error to pass through here keeps its context, so the report
       names the innermost function rather than the outermost caller. */
    let callStack = [], curForm = null;
    /* 0.31.362 (audit F5): the innermost form being evaluated when the error was raised, not the form the function
       was entered with. A command started from the command bar has no calling form at all, which is why the report
       used to say "expression nil" and name no line. */
    const formInfo = () => { const f = curForm; if (!f) return { line: null, expr: "", src: "" }; let expr = ""; try { expr = fmt(f, 1).slice(0, 80); } catch (e) { if (typeof __sw === "function") __sw(e); } return { line: FORM_LINE.get(f) || null, expr, src: FORM_SRC.get(f) || "" }; };
    const decorate = e => {
      if (!e || !e.__ctx || e.__decorated) return e;
      /* a cancel is a control signal, not a defect: AutoLISP reports exactly "Function cancelled" and code that
         tests for it must keep working, so it is the one message that stays bare */
      if (/^Function cancelled$/.test(e.message)) return e;
      e.__decorated = 1;
      const c = e.__ctx;
      e.message = e.message + " [in " + c.fn + (c.line ? " at line " + c.line : "") + (c.src ? " of " + c.src : "") + (c.expr ? ", expression " + c.expr : "") +
        (c.stack.length > 1 ? ", stack: " + c.stack.join(" <- ") : "") + "]";
      return e;
    };
    function* call(f, args, d) { if (isSym(f)) f = lookupFn(f); else if (Array.isArray(f) && f.length >= 2 && isSym(f[0]) && f[0].s === "LAMBDA") f = mkfn("", lp(f[1]), f.slice(2));
      if (typeof f === "function") { if (f.gen) return yield* f(args, d); return f(args); }
      if (!isFn(f)) err("bad function: " + fmt(f, 1));
      const saved = []; let loc = false, k = 0; for (const p of f.params) { if (p.s === "/") { loc = true; continue; } saved.push([p.s, g.has(p.s), g.get(p.s)]); if (loc) g.set(p.s, NIL); else { g.set(p.s, k < args.length ? args[k] : NIL); k++; } }
      /* 0.31.340: F7 made a missing argument an error. That was wrong, and the evidence is the corpus: twenty files
         stopped on it, and the parent's rule for this case is to accept the call when AutoCAD's behaviour cannot be
         established - a missing argument binds to nil, which is what every one of those programs was relying on.
         Too MANY arguments stays an error: that one is not ambiguous. */
      if (args.length > k) { saved.reverse().forEach(([n, h, v]) => h ? g.set(n, v) : g.delete(n)); err("too many arguments"); }
      const frame = { name: (f.name && String(f.name)) || "lambda" };
      callStack.push(frame);
      let r = NIL;
      try { for (const b of f.body) r = yield* ev(b, (d || 0) + 1); }
      catch (e) { if (e && !e.__ctx) { const fi = formInfo(); e.__ctx = { fn: frame.name, line: fi.line, expr: fi.expr, src: fi.src, stack: callStack.map(x => x.name) }; } throw e; }
      finally { callStack.pop(); for (let i = saved.length - 1; i >= 0; i--) { const [n, h, v] = saved[i]; if (h) g.set(n, v); else g.delete(n); } }
      return r; }
    /* ----- numbers ----- */
    def("+", a => { if (!a.length) return 0; const r = anyReal(a); return mk(chkInt(a.reduce((s, x) => s + num(x), 0), r), r); });
    def("*", a => { if (!a.length) return 0; const r = anyReal(a); return mk(r ? a.reduce((s, x) => s * num(x), 1) : a.reduce((s, x) => Math.imul(s, num(x)), 1), r); });
    def("-", a => { if (!a.length) return 0; const r = anyReal(a); if (a.length === 1) return mk(chkInt(-num(a[0]), r), r); return mk(chkInt(a.slice(1).reduce((s, x) => s - num(x), num(a[0])), r), r); });
    def("/", a => { if (!a.length) return 0; const r = anyReal(a); if (a.length === 1) return mk(num(a[0]), r); const pr = a.slice(1).reduce((s, x) => s * num(x), 1); if (pr === 0) err("divide by zero"); const q = num(a[0]) / pr; return mk(r ? q : Math.trunc(q), r); });
    def("1+", a => { const r = anyReal(a); return mk(chkInt(num(a[0]) + 1, r), r); }); def("1-", a => { const r = anyReal(a); return mk(chkInt(num(a[0]) - 1, r), r); });
    def("abs", a => mk(Math.abs(num(a[0])), anyReal(a))); def("sqrt", a => { const v = num(a[0]); if (v < 0) err("sqrt: argument must not be negative (AutoLISP behaviour for this case is not documented; refused)"); return mk(Math.sqrt(v), true); });
    def("sin", a => mk(Math.sin(num(a[0])), true)); def("cos", a => mk(Math.cos(num(a[0])), true)); def("atan", a => mk(a.length > 1 ? Math.atan2(num(a[0]), num(a[1])) : Math.atan(num(a[0])), true));
    def("exp", a => mk(Math.exp(num(a[0])), true)); def("log", a => { const v = num(a[0]); if (v <= 0) err("log: argument must be positive"); return mk(Math.log(v), true); });
    def("expt", a => { const r = !(Number.isInteger(num(a[0])) && Number.isInteger(num(a[1])) && !anyReal(a)); const v = Math.pow(num(a[0]), num(a[1])); if (!isFinite(v)) err("expt: result is not a finite number"); return mk(r ? v : chkInt(v, false), r); });
    def("fix", a => { const v = Math.trunc(num(a[0])); return (v > I32 || v < -I32 - 1) ? mk(v, true) : v; }); def("float", a => mk(num(a[0]), true));
    def("min", a => { if (!a.length) return 0; const r = anyReal(a); return mk(Math.min(...a.map(x => num(x))), r); }); def("max", a => { if (!a.length) return 0; const r = anyReal(a); return mk(Math.max(...a.map(x => num(x))), r); });
    def("rem", a => { if (!a.length) return 0; const r = anyReal(a); let v = num(a[0]); for (const x of a.slice(1)) { if (num(x) === 0) err("divide by zero"); v = v % uv(x); } return mk(v, r); });
    def("gcd", a => { let x = Math.abs(int(a[0])), y = Math.abs(int(a[1])); while (y) { [x, y] = [y, x % y]; } return x; }); def("lcm", a => { const x = Math.abs(int(a[0])), y = Math.abs(int(a[1])); if (!x || !y) return 0; let p = x, q = y; while (q) { [p, q] = [q, p % q]; } return chkInt(x / p * y, false); });
    const i32 = v => v | 0; def("logand", a => a.length ? a.reduce((s, x) => s & int(x), -1) : 0); def("logior", a => a.length ? a.reduce((s, x) => s | int(x), 0) : 0); def("~", a => ~int(a[0]));
    def("lsh", a => { if (!a.length) return 0; const v = int(a[0]), n = int(a[1]); return n >= 0 ? i32(v << (n & 31)) : (n === 0 ? v : i32(v >> (-n & 31)) /* arithmetic shift for negatives is not AutoLISP-exact: see comparison doc */); });
    def("zerop", a => num(a[0]) === 0 ? true : NIL); def("minusp", a => num(a[0]) < 0 ? true : NIL);
    const cmp = f => a => { if (a.length < 1) err("too few arguments"); for (let i = 0; i + 1 < a.length; i++) { const x = a[i], y = a[i + 1]; const ok = isNum(x) && isNum(y) ? f(uv(x), uv(y)) : isStr(x) && isStr(y) ? f(x.str, y.str) : err("bad argument type: numberp: " + fmt(isNum(x) || isStr(x) ? y : x, 1)); if (!ok) return NIL; } return true; };
    def("=", a => { if (a.length === 1) return true; for (let i = 0; i + 1 < a.length; i++) { const x = a[i], y = a[i + 1]; if (isNum(x) && isNum(y)) { if (uv(x) !== uv(y)) return NIL; } else if (isStr(x) && isStr(y)) { if (x.str !== y.str) return NIL; } else if (isNil(x) && isNil(y)) { } else if (x === y) { } else if (isEn(x) && isEn(y)) { if (x.en !== y.en) return NIL; } else if (isSym(x) && isSym(y)) { if (x !== y) return NIL; } else return NIL; } return true; });
    def("/=", a => { if (a.length === 1) return true; for (let i = 0; i + 1 < a.length; i++) { const x = a[i], y = a[i + 1]; if (isNum(x) && isNum(y)) { if (uv(x) === uv(y)) return NIL; } else if (isStr(x) && isStr(y)) { if (x.str === y.str) return NIL; } else if (isNil(x) && isNil(y)) return NIL; else if (x === y) return NIL; } return true; });
    def("<", cmp((x, y) => x < y)); def(">", cmp((x, y) => x > y)); def("<=", cmp((x, y) => x <= y)); def(">=", cmp((x, y) => x >= y));
    def("equal", a => eqv(a[0], a[1], a.length > 2 ? num(a[2]) : 0) ? true : NIL);
    def("eq", a => { const x = a[0], y = a[1]; return (isNil(x) && isNil(y)) || x === y || (typeof x === "number" && typeof y === "number" && x === y) || (isEn(x) && isEn(y) && x.en === y.en) ? true : NIL; });
    def("not", a => truthy(a[0]) ? NIL : true); def("null", a => isNil(a[0]) ? true : NIL); def("atom", a => isList(a[0]) && !isNil(a[0]) ? NIL : true); def("listp", a => isList(a[0]) || isNil(a[0]) ? true : NIL); def("numberp", a => isNum(a[0]) ? true : NIL);
    def("boundp", a => (isSym(a[0]) && g.has(a[0].s) && !isNil(g.get(a[0].s))) ? true : NIL);
    def("type", a => { const x = a[0]; if (isNil(x)) return NIL; if (typeof x === "number") return sym(Number.isInteger(x) ? "INT" : "REAL"); if (isReal(x)) return sym("REAL"); if (isStr(x)) return sym("STR"); if (isSym(x) || x === true) return sym(x === true ? "SYM" : "SYM"); if (isList(x)) return sym("LIST"); if (isEn(x)) return sym("ENAME"); if (isSS(x)) return sym("PICKSET"); if (isFn(x)) return sym("USUBR"); if (typeof x === "function") return sym("SUBR"); return NIL; });
    /* ----- lists ----- */
    def("list", a => a);
    def("cons", a => { const t = a[1]; if (isNil(t)) return [a[0]]; if (Array.isArray(t)) { charge(1 + (t.length >> 5)); if (t.length >= MAXL) err("list too long (limit " + MAXL + " items)"); return [a[0], ...t]; } if (isDl(t)) return { dl: [a[0], ...t.dl], tail: t.tail }; return { dl: [a[0]], tail: t }; });
    const car = x => { if (isNil(x)) return NIL; if (Array.isArray(x)) return x[0]; if (isDl(x)) return x.dl[0]; return err("bad argument type: listp: " + fmt(x, 1)); };
    const cdr = x => { if (isNil(x)) return NIL; if (Array.isArray(x)) return x.slice(1); if (isDl(x)) return x.dl.length > 1 ? { dl: x.dl.slice(1), tail: x.tail } : x.tail; return err("bad argument type: listp: " + fmt(x, 1)); };
    def("car", a => car(a[0])); def("cdr", a => cdr(a[0])); ["aa", "ad", "da", "dd", "aaa", "aad", "ada", "add", "daa", "dad", "dda", "ddd", "aaaa", "aaad", "aada", "aadd", "adaa", "adad", "adda", "addd", "daaa", "daad", "dada", "dadd", "ddaa", "ddad", "ddda", "dddd"].forEach(p => def("c" + p + "r", a => { let v = a[0]; for (let i = p.length - 1; i >= 0; i--) v = p[i] === "a" ? car(v) : cdr(v); return v; }));
    def("nth", a => { const n = int(a[0]); const l = lstOf(a[1]); return n >= 0 && n < l.length ? l[n] : NIL; }); /* 0.31.331 (parent, first item on the measured list): (trans pt from to [disp]) was refused, and it is the
       name the most corpus files call. 0 is the world and 1 is the user's own system; this app has no UCS, so
       the two are the same point, and an entity's own system is the same too because every entity we hold is
       planar with a +Z extrusion. The view and paper-space systems (2 and 3) need a viewport transform we do not
       have, so they are refused with a message naming them rather than answered with a wrong point. */
    def("trans", a => {
      const p = toPt(a[0], "trans", true);
      /* 0.31.412: AutoCAD's trans also accepts a 3D extrusion vector where a coordinate-system code goes - Lee Mac's
         MIDLEN/RL open with (trans (getvar 'ucsxdir) 0 ocs t), where ocs is the drawing's normal vector. That argument
         was read as an entity name and the whole file died with "bad argument type: enamep". A vector is now the OCS
         it defines, using the arbitrary axis algorithm from the DXF reference, so the answer is the real one and not
         an assumption that OCS equals WCS. */
      const sys = v => { if (v === undefined || isNil(v)) return 0; if (isNum(v)) return int(v);
        if (Array.isArray(v) && v.length >= 2 && v.length <= 3) return { ocs: toPt(v, "trans", true) };
        return { ent: asEn(v, "trans") }; };
      const from = sys(a[1]), to = sys(a[2]);
      if (typeof from === "number" && (from < 0 || from > 3)) err("trans: unknown coordinate system: " + from);
      if (typeof to === "number" && (to < 0 || to > 3)) err("trans: unknown coordinate system: " + to);
      const bad = k => typeof k === "number" && (k === 2 || k === 3);
      if (bad(from) || bad(to)) err("trans: view and paper-space coordinates are not available in this app");
      const ent = k => k && typeof k === "object" && "ent" in k;
      if (ent(from) || ent(to)) { if (!host.get) err("trans: an entity coordinate system needs a drawing"); const id = (ent(from) ? from : to).ent; if (!host.get(id)) err("trans: entity not found"); }
      const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const axes = v => { const n = v, len = Math.hypot(n[0], n[1], n[2]);
        if (!(len > 0)) err("trans: an extrusion vector of zero length is not a coordinate system");
        const N = [n[0] / len, n[1] / len, n[2] / len];
        let Ax = (Math.abs(N[0]) < 1 / 64 && Math.abs(N[1]) < 1 / 64) ? cross([0, 1, 0], N) : cross([0, 0, 1], N);
        const al = Math.hypot(Ax[0], Ax[1], Ax[2]); if (!(al > 0)) err("trans: that extrusion vector has no usable axis");
        Ax = [Ax[0] / al, Ax[1] / al, Ax[2] / al]; const Ay = cross(N, Ax);
        return { N, Ax, Ay }; };
      const P = [p[0], p[1], p[2] === undefined ? 0 : p[2]];
      const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
      let q = P;
      if (from && from.ocs) { const A = axes(from.ocs); q = [A.Ax[0] * P[0] + A.Ay[0] * P[1] + A.N[0] * P[2], A.Ax[1] * P[0] + A.Ay[1] * P[1] + A.N[1] * P[2], A.Ax[2] * P[0] + A.Ay[2] * P[1] + A.N[2] * P[2]]; }
      if (to && to.ocs) { const A = axes(to.ocs); q = [dot(q, A.Ax), dot(q, A.Ay), dot(q, A.N)]; }
      return [mk(q[0], true), mk(q[1], true), mk(q[2], true)];
    });
        /* 0.31.332 (parent, file-access group): a program that checks whether a file is there before loading it used to
       stop on a refused call. The app can enumerate the files it has saved, so findfile and vl-directory-files ask
       the host and answer nil / an empty list when the host offers nothing - a program's own "not found" branch is
       the honest answer, not an error. The vl-filename-* family is string work and needs no host. Deleting a saved
       file has no route in the app yet, so it says so instead of pretending; this app has no folders, so
       vl-file-directory-p answers nil. */
    def("findfile", a => { const nm = fileBase(S(a[0])); if (!host.findfile) return NIL; let r = null; try { r = host.findfile(nm); } catch (e) { r = null; } return r ? str(fileBase(String(r))) : NIL; });
    /* AutoLISP order is (vl-directory-files directory pattern [mode]); this app has no folders, so the directory
       argument is ignored and the pattern is the second one. */
    def("vl-directory-files", a => { const pat = a.length > 1 && !isNil(a[1]) ? String(S(a[1])) : "*"; const mode = a.length > 2 && isNum(a[2]) ? int(a[2]) : 1; if (!host.directoryFiles) return NIL; let l = null; try { l = host.directoryFiles(pat, mode); } catch (e) { l = null; } return Array.isArray(l) ? l.map(x => str(String(x))) : NIL; });
    def("vl-filename-base", a => { const b = String(S(a[0])).split(/[\\\/]/).pop(); const i = b.lastIndexOf("."); return str(i > 0 ? b.slice(0, i) : b); });
    def("vl-filename-extension", a => { const b = String(S(a[0])).split(/[\\\/]/).pop(); const i = b.lastIndexOf("."); return i > 0 ? str(b.slice(i)) : NIL; });
    def("vl-filename-directory", a => { const s = String(S(a[0])); const i = Math.max(s.lastIndexOf("/"), s.lastIndexOf("\\")); return str(i >= 0 ? s.slice(0, i + 1) : ""); });
    let mktempN = 0;
    def("vl-filename-mktemp", a => { const pre = a.length > 0 && !isNil(a[0]) ? String(S(a[0])).replace(/[^\w.-]/g, "") || "osacad" : "osacad"; return str(fileBase(pre + "_" + (++mktempN) + "_" + Date.now().toString(36) + ".tmp")); });
    def("vl-file-delete", () => err("vl-file-delete: deleting a saved file is not available in this app"));
    def("vl-file-directory-p", () => NIL);
/* 0.31.336 (parent's decision): getdir answered "no function definition" and 38 corpus files call it. A phone has
   no folders to pick, so the folder it answers is the one the app actually saves into - a program that builds a
   path from it keeps working and the file lands where every other saved file lands. open() still reduces the
   path to a bare file name, so nothing can be written outside that folder. A host that names no folder answers
   nil, which is the program's own cancelled branch. */
    def("getdir", () => { if (!host.getdir) return NIL; let d = null; try { d = host.getdir(); } catch (e) { d = null; } return d ? str(String(d)) : NIL; });
    def("osacad-dims", () => { needH("osacad-dims"); const out = []; const ids = host.list ? host.list() : []; ids.forEach(id => { const e = host.get(id); if (!e || e.t !== "DIM") return; const pts = e.lastResolved && e.lastResolved.points; if (!pts || pts.length !== 2) return; const m = e.lastResolved.measurement != null ? +e.lastResolved.measurement : Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]); out.push([+pts[0][0], +pts[0][1], +pts[1][0], +pts[1][1], m]); }); return out; }); def("length", a => lstOf(a[0]).length); def("last", a => { const l = lstOf(a[0]); return l.length ? l[l.length - 1] : NIL; });
    def("append", a => { const ls = a.map((x, i) => (i === a.length - 1 && !isList(x) && !isNil(x)) ? null : lstOf(x)); const n = ls.reduce((q, l) => q + (l ? l.length : 0), 0); charge(n); if (n > MAXL) err("list too long (limit " + MAXL + " items)"); const lastAtom = ls.length && ls[ls.length - 1] === null; const r = [].concat(...ls.map(l => l || [])); if (lastAtom) return r.length ? { dl: r, tail: a[a.length - 1] } : a[a.length - 1]; return r; });
    def("reverse", a => lstOf(a[0]).slice().reverse()); def("member", a => { const l = lstOf(a[1]); for (let i = 0; i < l.length; i++) if (eqv(a[0], l[i])) return l.slice(i); return NIL; });
    def("assoc", a => { const l = lstOf(a[1]); for (const e of l) { if (isList(e) && !isNil(e) && eqv(a[0], car(e))) return e; } return NIL; });
    def("subst", a => { const l = lstOf(a[2]); charge(l.length); return l.map(e => eqv(a[1], e) ? a[0] : e); });
    def("vl-position", a => { const l = lstOf(a[1]); for (let i = 0; i < l.length; i++) if (eqv(a[0], l[i])) return i; return NIL; }); def("vl-remove", a => lstOf(a[1]).filter(e => !eqv(a[0], e))); def("vl-list-length", a => Array.isArray(a[0]) ? a[0].length : NIL); def("vl-consp", a => Array.isArray(a[0]) && a[0].length || isDl(a[0]) ? true : NIL);
    def("acad_strlsort", a => lstOf(a[0]).map(S0 => S(S0)).sort((p, q) => p < q ? -1 : p > q ? 1 : 0).map(str));
    defg("mapcar", function* (a, d) { if (a.length < 2) err("too few arguments"); const ls = a.slice(1).map(l => lstOf(l)); const n = Math.min(...ls.map(l => l.length)); if (n > MAXL) err("list too long (limit " + MAXL + " items)"); const r = []; for (let i = 0; i < n; i++) { charge(1); r.push(yield* call(a[0], ls.map(l => l[i]), d)); } return r; });
    defg("apply", function* (a, d) { return yield* call(a[0], lstOf(a[1]).slice(), d); });
    defg("funcall", function* (a, d) { return yield* call(a[0], a.slice(1), d); });
    defg("vl-remove-if", function* (a, d) { const r = []; for (const e of lstOf(a[1])) { charge(1); if (!truthy(yield* call(a[0], [e], d))) r.push(e); } return r; });
    defg("vl-remove-if-not", function* (a, d) { const r = []; for (const e of lstOf(a[1])) { charge(1); if (truthy(yield* call(a[0], [e], d))) r.push(e); } return r; });
    defg("vl-member-if", function* (a, d) { const l = lstOf(a[1]); for (let i = 0; i < l.length; i++) { charge(1); if (truthy(yield* call(a[0], [l[i]], d))) return l.slice(i); } return NIL; });
    defg("vl-some", function* (a, d) { const ls = a.slice(1).map(l => lstOf(l)); const n = Math.min(...ls.map(l => l.length)); for (let i = 0; i < n; i++) { charge(1); const v = yield* call(a[0], ls.map(l => l[i]), d); if (truthy(v)) return v; } return NIL; });

    /* RC96: the small Visual LISP surface SCAF uses. vlax-ename->vla-object is the identity here because an entity
       name already identifies the entity; vla-get-area measures the closed polyline the app holds. */
    def("vlax-ename->vla-object", a => a[0]);
    /* ----- 0.31.305: the three ActiveX calls a shim cannot fake, done with real geometry -----
       vla-GetBoundingBox and vla-Explode ask the drawing, which already knows both. vla-IntersectWith is computed here:
       straight segments and circles/arcs are solved exactly, a polyline is taken segment by segment, and a block insert is
       flattened to the entities inside it. Splines, ellipses and hatches are refused by name rather than guessed. */
    const P2 = p => [p[0], p[1]];
    const MOD = (x, m) => ((x % m) + m) % m;
    function bulgeArc(p, q, b) {            /* a polyline bulge -> centre, radius and the angular range it covers */
      const th = 4 * Math.atan(b), d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (!(d > 0) || Math.abs(Math.sin(th / 2)) < 1e-12) return null;
      const r = d / (2 * Math.sin(Math.abs(th) / 2));
      const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
      const ux = -(q[1] - p[1]) / d, uy = (q[0] - p[0]) / d, h = Math.sqrt(Math.max(0, r * r - (d / 2) * (d / 2)));
      const cand = [[mx + ux * h, my + uy * h], [mx - ux * h, my - uy * h]];
      const want = Math.abs(th);
      for (const c of cand) {
        const a0 = Math.atan2(p[1] - c[1], p[0] - c[0]), a1 = Math.atan2(q[1] - c[1], q[0] - c[0]);
        const ccw = MOD(a1 - a0, 2 * Math.PI);
        if (Math.abs((b > 0 ? ccw : 2 * Math.PI - ccw) - want) < 1e-6) return { c, r, a0: a0 * 180 / Math.PI, a1: a1 * 180 / Math.PI };
      }
      return null;
    }
    function curvesOf(e, depth) {
      const out = [];
      if (!e) return out;
      if (e.t === "LINE") out.push({ k: "s", a: P2(e.a), b: P2(e.b) });
      else if (e.t === "CIRCLE") out.push({ k: "c", c: P2(e.c), r: e.r, full: true });
      else if (e.t === "ARC") out.push({ k: "c", c: P2(e.c), r: e.r, a0: e.a0, a1: e.a1 });
      else if (e.t === "PLINE") { const n = e.pts.length; const last = e.closed ? n : n - 1; for (let i = 0; i < last; i++) { const p = P2(e.pts[i]), q = P2(e.pts[(i + 1) % n]), b = (e.bul && e.bul[i]) || 0; if (!b) out.push({ k: "s", a: p, b: q }); else { const A = bulgeArc(p, q, b); if (A) out.push({ k: "c", c: A.c, r: A.r, a0: A.a0, a1: A.a1 }); else out.push({ k: "s", a: p, b: q }); } } }
      else if (e.t === "INSERT" && depth < 4) { const flat = host.explodeFlat ? host.explodeFlat(e.id) : null; if (flat) flat.forEach(f => curvesOf(f, depth + 1).forEach(x => out.push(x))); }
      return out;
    }
    const onArc = (cv, p) => { if (cv.full) return true; const a = Math.atan2(p[1] - cv.c[1], p[0] - cv.c[0]) * 180 / Math.PI; const s = MOD(cv.a1 - cv.a0, 360), t = MOD(a - cv.a0, 360); return t <= s + 1e-7; };
    function segSeg(A, B) {
      const d1 = [A.b[0] - A.a[0], A.b[1] - A.a[1]], d2 = [B.b[0] - B.a[0], B.b[1] - B.a[1]];
      const den = d1[0] * d2[1] - d1[1] * d2[0]; if (Math.abs(den) < 1e-14) return [];
      const t = ((B.a[0] - A.a[0]) * d2[1] - (B.a[1] - A.a[1]) * d2[0]) / den;
      const u = ((B.a[0] - A.a[0]) * d1[1] - (B.a[1] - A.a[1]) * d1[0]) / den;
      if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return [];
      return [[A.a[0] + t * d1[0], A.a[1] + t * d1[1]]];
    }
    function segCirc(S, C) {
      const dx = S.b[0] - S.a[0], dy = S.b[1] - S.a[1], fx = S.a[0] - C.c[0], fy = S.a[1] - C.c[1];
      const A = dx * dx + dy * dy, B = 2 * (fx * dx + fy * dy), K = fx * fx + fy * fy - C.r * C.r;
      const disc = B * B - 4 * A * K; if (A < 1e-18 || disc < -1e-12) return [];
      const sq = Math.sqrt(Math.max(0, disc)), out = [];
      [-B - sq, -B + sq].forEach(nb => { const t = nb / (2 * A); if (t >= -1e-9 && t <= 1 + 1e-9) { const p = [S.a[0] + t * dx, S.a[1] + t * dy]; if (onArc(C, p)) out.push(p); } });
      return out;
    }
    function circCirc(A, B) {
      const dx = B.c[0] - A.c[0], dy = B.c[1] - A.c[1], d = Math.hypot(dx, dy);
      if (d < 1e-12) return [];
      if (d > A.r + B.r + 1e-9 || d < Math.abs(A.r - B.r) - 1e-9) return [];
      const a = (A.r * A.r - B.r * B.r + d * d) / (2 * d), h2 = A.r * A.r - a * a, h = Math.sqrt(Math.max(0, h2));
      const mx = A.c[0] + a * dx / d, my = A.c[1] + a * dy / d, rx = -dy * h / d, ry = dx * h / d;
      const out = [[mx + rx, my + ry]]; if (h > 1e-9) out.push([mx - rx, my - ry]);
      return out.filter(p => onArc(A, p) && onArc(B, p));
    }
    function interPts(ea, eb) {
      const A = curvesOf(ea, 0), B = curvesOf(eb, 0);
      if (!A.length || !B.length) err("vla-IntersectWith: only lines, arcs, circles, polylines and block inserts are supported");
      const out = [];
      A.forEach(x => B.forEach(y => {
        let r = [];
        if (x.k === "s" && y.k === "s") r = segSeg(x, y);
        else if (x.k === "s") r = segCirc(x, y); else if (y.k === "s") r = segCirc(y, x);
        else r = circCirc(x, y);
        r.forEach(p => { if (!out.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-7)) out.push(p); });
      }));
      return out;
    }
    def("vla-intersectwith", a => { needH("vla-intersectwith"); if (!host.raw) err("vla-IntersectWith: no drawing is available in this context");
      const ea = host.raw(asEn(a[0])), eb = host.raw(asEn(a[1])); if (!ea || !eb) err("vla-IntersectWith: entity not found");
      const pts = interPts(ea, eb); if (!pts.length) return NIL;
      return pts.map(p => [mk(p[0], true), mk(p[1], true), { real: 0 }]); });
    def("vla-getboundingbox", a => { needH("vla-getboundingbox"); if (!host.bbox) err("vla-GetBoundingBox: no drawing is available in this context");
      const id = asEn(a[0]), b = host.bbox(id); if (!b) err("vla-GetBoundingBox: entity not found");
      const mn = [mk(b[0], true), mk(b[1], true), { real: 0 }], mx = [mk(b[2], true), mk(b[3], true), { real: 0 }];
      if (a.length >= 3 && isSym(a[1]) && isSym(a[2])) { g.set(a[1].s, mn); g.set(a[2].s, mx); return true; }
      return [mn, mx]; });
    def("vla-explode", a => { needH("vla-explode"); if (!host.explode) err("vla-Explode: no drawing is available in this context");
      const ids = host.explode(asEn(a[0])); if (!ids || !ids.length) err("vla-Explode: nothing to explode (block inserts and polylines only)");
      return ssFrom(ids); });
    def("vlax-safearray->list", a => a[0]);   /* the engine hands back plain lists, so this is the list itself */
    def("vlax-3d-point", a => [mk(num(a[0]), true), mk(num(a[1]), true), { real: 0 }]);
    def("vla-get-area", a => { needH("vla-get-area"); const e = host.get(asEn(a[0])); if (!e) err("vla-get-area: entity not found"); const pts = e.pts || e.p || e.vertices || []; if (e.t === "CIRCLE") return Math.PI * (+e.r || 0) * (+e.r || 0); if (pts.length < 3) return 0; let s2 = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; s2 += (+p[0]) * (+q[1]) - (+q[0]) * (+p[1]); } return Math.abs(s2) / 2; });
    def("vl-filename-base", a => { const n = S(a[0]).split(/[\\/]/).pop(); return str(n.replace(/\.[^.]*$/, "")); });
    defg("vl-every", function* (a, d) { const ls = a.slice(1).map(l => lstOf(l)); const n = Math.min(...ls.map(l => l.length)); let v = true; for (let i = 0; i < n; i++) { charge(1); v = yield* call(a[0], ls.map(l => l[i]), d); if (!truthy(v)) return NIL; } return v; });
    const msort = function* (l, f, d) { if (l.length < 2) return l; const m = l.length >> 1, A = yield* msort(l.slice(0, m), f, d), Bq = yield* msort(l.slice(m), f, d), o = []; let i = 0, j = 0; while (i < A.length && j < Bq.length) { charge(1); if (truthy(yield* call(f, [Bq[j], A[i]], d))) o.push(Bq[j++]); else o.push(A[i++]); } while (i < A.length) o.push(A[i++]); while (j < Bq.length) o.push(Bq[j++]); return o; };
    defg("vl-sort", function* (a, d) { const l = lstOf(a[0]); if (l.length > 20000) err("vl-sort: list too long (limit 20000)"); return yield* msort(l, a[1], d); });
    defg("vl-sort-i", function* (a, d) { const l = lstOf(a[0]); if (l.length > 20000) err("vl-sort-i: list too long (limit 20000)"); const idx = l.map((v, i) => ({ v, i })); const wrap = { fn: true, name: "", params: [], body: [] }; const fnv = a[1]; const o = []; // sort pairs through the user function
      const ms = function* (q) { if (q.length < 2) return q; const m = q.length >> 1, A = yield* ms(q.slice(0, m)), Bq = yield* ms(q.slice(m)), r = []; let i = 0, j = 0; while (i < A.length && j < Bq.length) { charge(1); if (truthy(yield* call(fnv, [Bq[j].v, A[i].v], d))) r.push(Bq[j++]); else r.push(A[i++]); } while (i < A.length) r.push(A[i++]); while (j < Bq.length) r.push(Bq[j++]); return r; }; return (yield* ms(idx)).map(e => e.i); });
    /* ----- strings ----- */
    def("strcat", a => { const r = a.map(x => S(x)).join(""); charge(r.length >> 4); if (r.length > MAXS) err("string too long"); return str(r); }); def("strlen", a => a.reduce((s, x) => s + S(x).length, 0));
    def("itoa", a => str(String(int(a[0])))); def("atoi", a => { const m = /^\s*[-+]?\d+/.exec(S(a[0])); return m ? chkInt(parseInt(m[0], 10), false) : 0; }); def("atof", a => { const m = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/.exec(S(a[0])); return mk(m ? parseFloat(m[0]) : 0, true); });
    def("substr", a => { const s = S(a[0]), st = int(a[1]); if (st < 1) err("substr: start must be 1 or more"); const ch = Array.from(s); if (a.length > 2) { const n = int(a[2]); if (n < 0) err("substr: length must not be negative"); return str(ch.slice(st - 1, st - 1 + n).join("")); } return str(ch.slice(st - 1).join("")); });
    def("strcase", a => str(truthy(a[1]) ? S(a[0]).toLowerCase() : S(a[0]).toUpperCase())); def("ascii", a => { const s = S(a[0]); if (!s.length) err("ascii: empty string"); return s.codePointAt(0); }); def("chr", a => { const n = int(a[0]); if (n < 1 || n > 65535) err("chr: code must be 1 to 65535"); return str(String.fromCharCode(n)); });
    def("rtos", a => { const v = num(a[0]); return str(rtos(v, a.length > 1 && !isNil(a[1]) ? int(a[1]) : undefined, a.length > 2 && !isNil(a[2]) ? int(a[2]) : undefined)); }); def("angtos", a => str(angtos(num(a[0]), a.length > 1 && !isNil(a[1]) ? int(a[1]) : undefined, a.length > 2 && !isNil(a[2]) ? int(a[2]) : undefined)));
    def("wcmatch", a => wcmatch(S(a[0]), S(a[1])) ? true : NIL);
    def("read", a => { if (!a.length) return NIL; const s = S(a[0]).trim(); if (!s) return NIL; return read(s, true); });
    def("vl-string-search", a => { const p = S(a[0]), s = S(a[1]), st = a.length > 2 ? int(a[2]) : 0; if (st < 0) err("vl-string-search: bad start"); const i = s.indexOf(p, st); return i < 0 ? NIL : i; });
    def("vl-string-position", a => { const c = int(a[0]), s = S(a[1]), st = a.length > 2 && !isNil(a[2]) ? int(a[2]) : 0; const fe = a.length > 3 && truthy(a[3]); const ch = String.fromCharCode(c); const i = fe ? s.lastIndexOf(ch) : s.indexOf(ch, st); return i < 0 || i < st ? NIL : i; });
    def("vl-string-subst", a => { const nw = S(a[0]), p = S(a[1]), s = S(a[2]), st = a.length > 3 ? int(a[3]) : 0; if (!p.length) return str(s); const i = s.indexOf(p, st); return str(i < 0 ? s : s.slice(0, i) + nw + s.slice(i + p.length)); });
    const trimSet = (c, s, l, r) => { const cs = Array.from(c); const ch = Array.from(s); let i = 0, j = ch.length; if (l) while (i < j && cs.includes(ch[i])) i++; if (r) while (j > i && cs.includes(ch[j - 1])) j--; return str(ch.slice(i, j).join("")); };
    def("vl-string-trim", a => trimSet(S(a[0]), S(a[1]), 1, 1)); def("vl-string-left-trim", a => trimSet(S(a[0]), S(a[1]), 1, 0)); def("vl-string-right-trim", a => trimSet(S(a[0]), S(a[1]), 0, 1));
    def("vl-string->list", a => Array.from(S(a[0])).map(c => c.codePointAt(0))); def("vl-list->string", a => str(lstOf(a[0]).map(n => String.fromCharCode(int(n))).join("")));
    def("vl-princ-to-string", a => str(fmt(a[0], false))); def("vl-prin1-to-string", a => str(fmt(a[0], true))); def("vl-symbol-name", a => { if (!isSym(a[0])) err("bad argument type: symbolp: " + fmt(a[0], 1)); return str(a[0].s); }); def("vl-load-com", () => true); def("vl-string-elt", a => { const s = S(a[0]), i = int(a[1]); if (i < 0 || i >= s.length) err("vl-string-elt: index out of range"); return s.charCodeAt(i); });
    def("eval", () => err("eval needs the evaluator"));
    defg("eval", function* (a, d) { return yield* ev(a[0], (d || 0) + 1); });
    /* ----- geometry ----- */
    const pt = (p, w) => toPt(p, w, false);
    def("distance", a => { const p = toPt(a[0], "distance", true), q = toPt(a[1], "distance", true); return mk(Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), true); });
    def("polar", a => { const p = toPt(a[0], "polar", true); const ang = num(a[1]), dd = num(a[2]); return [mk(p[0] + dd * Math.cos(ang), true), mk(p[1] + dd * Math.sin(ang), true), mk(p[2], true)]; });
    def("angle", a => { const p = pt(a[0], "angle"), q = pt(a[1], "angle"); let r = Math.atan2(q[1] - p[1], q[0] - p[0]); if (r < 0) r += 2 * Math.PI; return mk(r, true); });
    def("inters", a => { const p1 = pt(a[0], "inters"), p2 = pt(a[1], "inters"), p3 = pt(a[2], "inters"), p4 = pt(a[3], "inters"); const onseg = a.length < 5 || truthy(a[4]); const d1 = [p2[0] - p1[0], p2[1] - p1[1]], d2 = [p4[0] - p3[0], p4[1] - p3[1]]; const den = d1[0] * d2[1] - d1[1] * d2[0]; if (Math.abs(den) < 1e-14 * (Math.hypot(...d1) * Math.hypot(...d2) || 1)) return NIL;
      const t = ((p3[0] - p1[0]) * d2[1] - (p3[1] - p1[1]) * d2[0]) / den, u = ((p3[0] - p1[0]) * d1[1] - (p3[1] - p1[1]) * d1[0]) / den; const E = 1e-12; if (onseg && (t < -E || t > 1 + E || u < -E || u > 1 + E)) return NIL; return [mk(p1[0] + t * d1[0], true), mk(p1[1] + t * d1[1], true)]; });
    /* ----- output ----- */
    def("princ", a => { if (a.length) print(fmt(a[0], false)); return a.length ? a[0] : NIL; }); def("prin1", a => { if (a.length) print(fmt(a[0], true)); return a.length ? a[0] : NIL; }); def("print", a => { print("\n" + (a.length ? fmt(a[0], true) : "") + " "); return a.length ? a[0] : NIL; });
    def("prompt", a => { print(S(a[0])); return NIL; }); def("terpri", () => { print("\n"); return NIL; }); def("write-line", a => { /* 0.31.322 (audit F1): AutoLISP is (write-line "text" file-handle). The arguments were the
        other way round, so a routine exporting CSV wrote a file holding only a newline and printed the text to the
        screen, with no error - silent data loss. The text comes first now, a handle that is not an open file is an
        error, and a file opened for reading is refused rather than silently accepted. */
        if (!a.length) err("too few arguments"); const txt = S(a[0]);
        /* with no file the text goes to the display, which is AutoLISP's own documented form: (write-line "w") */
        if (a.length < 2) { print(txt + "\n"); return str(txt); }
        const k = S(a[1]), f = OSF.get(k);
        if (!f) err("write-line: not an open file: " + k);
        if (!/^[wa]/i.test(f.mode)) err("write-line: file is not open for writing: " + f.path);
        f.lines.push(txt); return str(txt); }); def("alert", a => { if (host.alert) host.alert(S(a[0])); else print(S(a[0])); return NIL; });

    /* RC96: (open "path" "w") / write-line / close are how routines like SCAF produce a CSV. The text is kept in
       memory and handed to the app on close, which saves it through the same bridge the DXF export uses. */
    const OSF = new Map(); let osfN = 0;
    def("open", a => { const path = fileBase(S(a[0])), mode = a.length > 1 && isStr(a[1]) ? S(a[1]) : "r"; const k = "__osafile" + (++osfN); OSF.set(k, { path, mode, lines: [] }); return str(k); });
    /* 0.31.330 (parent, from the second programmer's finding): a program that picks its save name used to stop here
       after the user had already answered every other question. The name is asked for now: the host supplies one
       (docHost derives it from the default name and extension, and the app's own save dialog asks at close), a host
       that declines answers nil so (if fn ...) takes its own branch, and with no host support the default name is
       used. Whatever comes back is held to the same rule as open: a bare file name, never a path. */
    def("getfiled", a => {
      const title = a.length > 0 ? S(a[0]) : "", nm = a.length > 1 ? S(a[1]) : "", ext = a.length > 2 ? S(a[2]) : "", flag = a.length > 3 ? int(a[3]) : 0;
      let got = null; if (host.getfiled) { try { got = host.getfiled(title, nm, ext, flag); } catch (e) { got = null; } }
      if (got === null || got === undefined) { if (host.getfiled) return NIL; got = String(nm || "drawing") + (ext ? "." + ext : ""); }
      return str(fileBase(got));
    });
    def("close", a => { const k = S(a[0]); const f = OSF.get(k); if (!f) err("close: not an open file"); OSF.delete(k); if (/^w/i.test(f.mode) && host.fileDone) { try { host.fileDone(f.path, f.lines.join("\n") + "\n"); } catch (e) { if (typeof __sw === "function") __sw(e); } } return NIL; });
    def("error", a => err(S(a[0]))); def("exit", () => err("quit / exit abort")); def("quit", () => err("quit / exit abort"));
    defg("vl-catch-all-apply", function* (a, d) { try { return yield* call(a[0], lstOf(a[1]).slice(), d); } catch (e) { if (catchable(e)) return { eo: e.message }; throw e; } });
    def("vl-catch-all-error-p", a => isEO(a[0]) ? true : NIL); def("vl-catch-all-error-message", a => isEO(a[0]) ? str(a[0].eo) : NIL);
    /* ----- system variables (a small, fixed set; see the comparison doc) ----- */
    const SV = { LUNITS: 2, LUPREC: 4, AUNITS: 0, AUPREC: 0, ANGBASE: { real: 0 }, ANGDIR: 0 };
    /* RC57: OSMODE reads/writes the app's running snaps through host.getOsmode/setOsmode (AutoCAD bit values, Autodesk OSMODE help page); the other names below are STORED values only (a program can set and read them back, the app does not apply them). A name never set reads as nil. */
    const STORE = new Set(["DIMSCALE", "DIMTXT", "DIMASZ", "DIMEXO", "DIMEXE", "DIMGAP", "DIMDEC", "DIMLUNIT", "DIMZIN", "DIMCLRD", "DIMCLRE", "DIMCLRT", "DIMTAD", "DIMTIH", "DIMTOH", "DIMSTYLE", "DIMBLK", "DIMLFAC", "ORTHOMODE", "CMDECHO", "BLIPMODE", "PICKFIRST", "OSNAPCOORD", "AUTOSNAP", "APERTURE", "PICKBOX", "TEXTSIZE", "LTSCALE", "FILLETRAD", "CHAMFERA", "CHAMFERB", "PDMODE", "PDSIZE", "ATTREQ", "ATTDIA", "FILEDIA", "HIGHLIGHT", "OFFSETDIST", "ELEVATION", "THICKNESS", "TEXTSTYLE", "CECOLOR", "CELTYPE", "REGENMODE", "UCSFOLLOW", "SNAPMODE", "GRIDMODE", "MIRRTEXT", "TRIMMODE", "PLINEWID", "DISPSILH", "ZOOMFACTOR", "USERI1", "USERI2", "USERI3", "USERR1", "USERR2", "USERR3", "USERS1", "USERS2", "USERS3", "CMDECHO", "ATTREQ", "ATTDIA", "EXPERT", "HIGHLIGHT", "PICKBOX", "PICKADD", "PICKAUTO", "GRIDMODE", "ORTHOMODE", "SNAPMODE", "TEXTSIZE", "LTSCALE", "CELTYPE", "CELWEIGHT", "CECOLOR", "FILEDIA", "CMDDIA", "MEASUREMENT", "TILEMODE", "REGENMODE", "BLIPMODE", "MIRRTEXT", "DRAGMODE", "UCSFOLLOW", "DIMASSOC", "PDMODE", "PDSIZE", "THICKNESS", "ELEVATION", "FILLMODE", "QPMODE", "LWDISPLAY", "SAVETIME", "ISAVEPERCENT", "TOOLTIPS", "SHORTCUTMENU", "DYNMODE", "MSLTSCALE", "ANNOALLVISIBLE", "PROXYGRAPHICS", "XLOADCTL", "DEMANDLOAD", "LAYEREVAL"]);
    let osLocal = 4133;
    def("getvar", a => { const n = vname(a[0]).toUpperCase(); if (n === "AREA") return SVX.AREA != null ? SVX.AREA : 0; if (n === "PERIMETER") return SVX.PERIMETER != null ? SVX.PERIMETER : 0; if (n === "DWGPREFIX") return str(""); if (n === "DWGNAME") return str(host.fname ? String(host.fname()) : ""); if (n === "OSALANG") { const v = g.get("*OSALANG*"); return isNil(v) ? NIL : v; } if (n === "CLAYER") return host.getLayer ? str(host.getLayer()) : NIL; if (n === "LASTPOINT") return P3(lastPt); /* 0.31.412: UCSXDIR/UCSYDIR/UCSORG answered nil, so Lee Mac's (trans (getvar (quote UCSXDIR)) 0 ocs t) - the first
       line of the MIDLEN/RL length tools - died with "bad point argument: nil". The app has no user coordinate system
       (WORLDUCS is 1 and nothing can change it), so these are the world axes, not a guess. */
    if (n === "UCSXDIR") return P3([1, 0, 0]); if (n === "UCSYDIR") return P3([0, 1, 0]); if (n === "UCSORG") return P3([0, 0, 0]);
    if (n === "CTAB") return str("Model"); if (n === "TILEMODE") return 1; if (n === "INSUNITS") return host.getInsunits ? host.getInsunits() : NIL; if (n === "OSMODE") return host.getOsmode ? host.getOsmode() : osLocal; if (n in SV) return SV[n]; if (STORE.has(n) && n in SVX) return SVX[n]; /* 0.31.255: a DIM* variable the script did not set itself comes from the drawing's own DIMSTYLE table (the same resolver the app's DIM command uses). Read only: setvar still wins, and a variable the drawing does not carry still answers nil, so a routine keeps its own fallback. */ if (n.slice(0, 3) === "DIM" && host.dimVar) { const v = host.dimVar(n); if (v !== null && v !== undefined) return typeof v === "string" ? str(v) : v; } { const d = sysDef(n); if (d !== undefined) return d; } return NIL; });
    const SVX = {};
    def("setvar", a => { const n = vname(a[0]).toUpperCase(), v = a[1]; if (n === "CLAYER") { if (!host.setLayer) err("setvar: CLAYER is not available"); host.setLayer(S(a[1])); return a[1]; }
      if (n === "OSMODE") { if (isNil(v)) return v; if (!isNum(v)) err("bad argument type: numberp: " + fmt(v, 1)); const k = Math.trunc(uv(v)); if (k < 0 || k > 32767) err("setvar: OSMODE must be 0 to 32767"); osLocal = k; if (host.setOsmode) host.setOsmode(k); return k; }
      if (n === "INSUNITS") { if (isNil(v)) return v; if (!isNum(v)) err("bad argument type: numberp: " + fmt(v, 1)); const k = Math.trunc(uv(v)); if (k < 0 || k > 20) err("setvar: INSUNITS must be an integer 0 to 20"); if (host.setInsunits) host.setInsunits(k); return k; }
      if (STORE.has(n)) { if (isNil(v)) return v;
        const d2 = SYSDEF[n];
        if (typeof d2 === "string" && !isStr(v)) err("bad argument type: stringp: " + fmt(v, 1));
        if (d2 !== undefined && typeof d2 !== "string" && !isNum(v)) err("bad argument type: numberp: " + fmt(v, 1));
        SVX[n] = v; return v; }
      /* 0.31.314: if getvar answers a name, setvar must be able to store it. A routine that saves a
         variable and restores it later is the commonest pattern in these files, and it used to die
         on the restore with "setvar: X is not supported" - our refusal, not the phone's limit.
         The stored value keeps the type of the variable: a string variable refuses a number and a
         numeric one refuses a string, the way AutoCAD does. */
      { const d = SYSDEF[n]; if (d !== undefined) {
          if (isNil(v)) return v;
          const wantStr = typeof d === "string";
          if (wantStr && !isStr(v)) err("bad argument type: stringp: " + fmt(v, 1));
          if (!wantStr && !isNum(v)) err("bad argument type: numberp: " + fmt(v, 1));
          SV[n] = v; return v; } }
      err("setvar: " + n + " is not supported (CLAYER, OSMODE, INSUNITS, the DIM* and system variables in the guide can be set)"); });
    /* ----- user input (through the app's own prompt; resumable) ----- */
    const takeIni = () => { const i = ini; ini = { bits: 0, kw: "" }; return i; };
    /* 0.31.319: menucmd drives the desktop menu bar ("P0=ACAD.DIM", "S=OSNAP"). There is no menu bar
       on a phone and none of those calls changes drawing output, so this is a documented no-op that
       returns nil, as AutoCAD does. 13 corpus files call it before running a command that is already
       loaded here; they used to stop on "menucmd is not supported". The argument is still type-checked,
       so a call with a number is still a bad argument type. */
    /* 0.31.337: it answers a string, as AutoCAD does. It returned nil, and a program that strcat-ed or compared
       the answer died with "bad argument type: stringp: nil" - fifteen corpus files stop exactly there. */
    def("menucmd", a => { if (a.length && !isStr(a[0])) err("bad argument type: stringp: " + fmt(a[0], 1)); return str(""); });
    def("initget", a => { let bits = 0, kw = ""; let k = 0; if (a.length && isNum(a[0])) { bits = int(a[0]); k = 1; } if (a.length > k && isStr(a[k])) kw = a[k].str; else if (a.length > k && !isNil(a[k])) err("bad argument type: stringp: " + fmt(a[k], 1)); ini = { bits, kw }; return NIL; });
    function* askLoop(kind, msg, base, parse, I) { // asks until the answer is acceptable; keywords as for AutoCAD
      let note = ""; for (let tries = 0; ; tries++) { if (tries > 200) throw new Fatal("stopped: too many invalid answers"); charge(1);
        if (!host.ask) err("no input is available in this context (" + kind + ")");
        const ans = yield { kind, msg: (note ? note + " " : "") + msg, base, bits: I.bits, kw: I.kw }; // answer: {enter} | {text} | {pt} | {ent,pt} | {cancel}
        if (!ans || ans.cancel) err("Function cancelled"); if (ans.enter) { if (I.bits & 1) { note = "Requires a value."; continue; }
        /* 0.31.389 (his DALL): Enter at "Offset distance <1.0>:" means 1.0, not nil. The routine received nil and
           stopped, which reads on screen as the prompt freezing. The default in the angle brackets is the answer. */
        /* 0.31.431 (his screenshot: «DALL: Offset distance <<1.0»): a prompt whose default is written with a doubled or
           unclosed bracket - <<1.0 or <<1.0>> - was not read, so Enter returned nil, the routine stopped, and the prompt
           looked frozen with a button that did nothing. The reader now accepts <1.0>, <<1.0, <<1.0>> and <1.0>> alike. */
        const dm = (String(msg).match(/<+\s*([^<>]+?)\s*>*/) || [])[1];
        if (dm != null) { const r2 = parse({ text: dm }); if (r2 && r2.ok !== undefined) return r2.ok; }
        return NIL; }
        const r = parse(ans); if (r && r.ok !== undefined) return r.ok; note = (r && r.msg) || "Invalid input."; } }
    const kwOr = (I, txt) => { if (!I.kw) return null; const k = kwMatch(I.kw, txt); return k === null ? null : str(k); };
    const parsePt = (txt) => { const t = txt.trim(); let rel = false, s = t; if (s[0] === "@") { rel = true; s = s.slice(1); } const m = s.split(","); if (m.length < 2 || m.length > 3 || !m.every(v => NUMRE.test(v.trim()))) return null; const v = m.map(Number); const z = v[2] || 0; return rel ? [lastPt[0] + v[0], lastPt[1] + v[1], lastPt[2] + z] : [v[0], v[1], z]; };
    const msgBase = a => { let base = null, msg = ""; a.forEach(x => { if (isStr(x)) msg = x.str; else if (Array.isArray(x)) base = toPt(x, "get", true); else if (isNum(x)) base = null; }); return [base, msg.replace(/^\n+/, "")]; };
    const ptAns = (ans, I) => { if (ans.pt) { const p = ans.pt; return [p[0], p[1], p[2] || 0]; } if (ans.text !== undefined) { const p = parsePt(ans.text); if (p) return p; } return null; };
    const ptRet = (p) => { lastPt = p; return P3(p); };
    defg("getpoint", function* (a) { const I = takeIni(), [base, msg] = msgBase(a); return yield* askLoop("point", msg, base, ans => { const p = ptAns(ans, I); if (p) return { ok: ptRet(p) }; if (ans.text !== undefined) { const k = kwOr(I, ans.text); if (k) return { ok: k }; if (I.bits & 128) return { ok: str(ans.text) }; } return { msg: "Invalid point." }; }, I); });
    defg("getcorner", function* (a) { const I = takeIni(); if (!Array.isArray(a[0])) err("getcorner: base point required"); const [base, msg] = msgBase(a); return yield* askLoop("corner", msg, base, ans => { const p = ptAns(ans, I); if (p) return { ok: ptRet([p[0], p[1], base[2]]) }; if (ans.text !== undefined) { const k = kwOr(I, ans.text); if (k) return { ok: k }; if (I.bits & 128) return { ok: str(ans.text) }; } return { msg: "Invalid point." }; }, I); });
    const chkNumBits = (v, I, isInt) => { if ((I.bits & 2) && v === 0) return "Value must be nonzero."; if ((I.bits & 4) && v < 0) return "Value must be positive."; return null; };
    defg("getint", function* (a) { const I = takeIni(), [, msg] = msgBase(a.filter(isStr)); return yield* askLoop("int", msg, null, ans => { if (ans.text === undefined) return { msg: "Requires an integer value." }; const t = ans.text.trim(); if (/^[-+]?\d+$/.test(t)) { const v = parseInt(t, 10); if (v < -32768 || v > 32767) return { msg: "Requires an integer value." }; const m = chkNumBits(v, I, true); if (m) return { msg: m }; return { ok: v }; } const k = kwOr(I, t); if (k) return { ok: k }; if (I.bits & 128) return { ok: str(ans.text) }; return { msg: "Requires an integer value." }; }, I); });
    defg("getreal", function* (a) { const I = takeIni(), [, msg] = msgBase(a.filter(isStr)); return yield* askLoop("real", msg, null, ans => { if (ans.text === undefined) return { msg: "Requires numeric value." }; const t = ans.text.trim(); if (NUMRE.test(t)) { const v = Number(t); const m = chkNumBits(v, I); if (m) return { msg: m }; return { ok: mk(v, true) }; } const k = kwOr(I, t); if (k) return { ok: k }; if (I.bits & 128) return { ok: str(ans.text) }; return { msg: "Requires numeric value." }; }, I); });
    defg("getdist", function* (a) { const I = takeIni(), [base0, msg] = msgBase(a); let first = null; return yield* askLoop("dist", msg, base0, ans => { const base = base0 || first; if (ans.text !== undefined && NUMRE.test(ans.text.trim())) { const v = Number(ans.text.trim()); const m = chkNumBits(v, I); if (m) return { msg: m }; return { ok: mk(v, true) }; }
      const p = ptAns(ans, I); if (p) { if (base) { const dz = (I.bits & 64) ? 0 : p[2] - base[2]; return { ok: mk(Math.hypot(p[0] - base[0], p[1] - base[1], dz), true) }; } first = p; return { msg: "Second point:" }; } if (ans.text !== undefined) { const k = kwOr(I, ans.text); if (k) return { ok: k }; if (I.bits & 128) return { ok: str(ans.text) }; } return { msg: "Requires numeric distance or two points." }; }, I); });
    defg("getangle", function* (a) { const I = takeIni(), [base, msg] = msgBase(a); return yield* askLoop("angle", msg, base, ans => { if (ans.text !== undefined && NUMRE.test(ans.text.trim())) return { ok: mk(((Number(ans.text.trim()) % 360 + 360) % 360) * Math.PI / 180, true) };
      const p = ptAns(ans, I); if (p && base) { let r = Math.atan2(p[1] - base[1], p[0] - base[0]); if (r < 0) r += 2 * Math.PI; return { ok: mk(r, true) }; } if (p) return { msg: "Angle needs a base point: pass one to getangle, or type a number of degrees." }; if (ans.text !== undefined) { const k = kwOr(I, ans.text); if (k) return { ok: k }; if (I.bits & 128) return { ok: str(ans.text) }; } return { msg: "Requires an angle in degrees." }; }, I); });
    defg("getstring", function* (a) { const I = takeIni(); let cr = false, msg = ""; if (a.length && !isStr(a[0])) { cr = truthy(a[0]); msg = a.length > 1 && isStr(a[1]) ? a[1].str : ""; } else msg = a.length && isStr(a[0]) ? a[0].str : ""; msg = msg.replace(/^\n+/, "");
      return yield* askLoop("string", msg, null, ans => { if (ans.text === undefined) return { msg: "Enter text." }; let t = ans.text; if (!cr) t = t.split(/\s/)[0]; t = Array.from(t).slice(0, 132).join(""); return { ok: str(t.replace(/\\/g, "\\\\")) }; }, { bits: I.bits & 1, kw: "" }); });
    defg("getkword", function* (a) { const I = takeIni(), msg = a.length && isStr(a[0]) ? a[0].str.replace(/^\n+/, "") : ""; if (!I.kw) return NIL; return yield* askLoop("kword", msg, null, ans => { if (ans.text === undefined) return { msg: "Invalid option keyword." }; const k = kwOr(I, ans.text); if (k) return { ok: k }; if (I.bits & 128) return { ok: str(ans.text) }; return { msg: "Invalid option keyword." }; }, I); });
    /* ----- entities and selection sets (through the host: see docHost) ----- */
    const needH = (n) => { if (!host.get) err(n + ": no drawing is available in this context"); };
    const asEn = (x, w) => { if (!isEn(x)) err("bad argument type: enamep: " + fmt(x, 1)); return x.en; };
    const ptL = (p, z3) => z3 ? [mk(p[0], true), mk(p[1], true), mk(p[2] || 0, true)] : [mk(p[0], true), mk(p[1], true)];
    const DXFIGN = new Set([-1, 5, 100, 102, 330, 410, 67]);
    const toGroups = (id, e) => { const r = [[-1].concat([]) ]; const L = [{ dl: [-1], tail: ename(id) }]; const D = (k, v) => L.push({ dl: [k], tail: v }); const typ = { LINE: "LINE", CIRCLE: "CIRCLE", ARC: "ARC", TEXT: "TEXT", PLINE: "LWPOLYLINE" }[e.t] || e.t;
      D(0, str(typ)); /* 0.31.308: the handle is readable, so (cdr (assoc 5 (entget e))) and vla-get-name on an entity both work */ if (e.handle != null && String(e.handle) !== "") D(5, str(String(e.handle).toUpperCase())); D(8, str(e.layer || "0")); if (e.col != null) D(62, e.col);
      if (e.t === "LINE") { L.push([10, ...ptL(e.a, true)]); L.push([11, ...ptL(e.b, true)]); } else if (e.t === "CIRCLE") { L.push([10, ...ptL(e.c, true)]); D(40, mk(e.r, true)); } else if (e.t === "ARC") { L.push([10, ...ptL(e.c, true)]); D(40, mk(e.r, true)); D(50, mk(e.a0 * Math.PI / 180, true)); D(51, mk(e.a1 * Math.PI / 180, true)); }
      /* 0.31.307: a POINT and an ELLIPSE can be read now, so a routine can measure them (they were invisible to entget). */
      else if (e.t === "POINT") { L.push([10, ...ptL(e.p, true)]); }
      else if (e.t === "ELLIPSE") { L.push([10, ...ptL(e.c, true)]); L.push([11, ...ptL([e.c[0] + e.m[0], e.c[1] + e.m[1]], true)]); D(40, mk(e.ratio, true)); D(41, mk(e.p0, true)); D(42, mk(e.p1, true)); }
      else if (e.t === "INSERT") { D(2, str(e.name || "")); L.push([10, ...ptL(e.p || [0, 0], true)]); if (e.s != null && e.s !== 1) D(41, mk(e.s, true)); if (e.rot) D(50, mk(e.rot * Math.PI / 180, true)); }
      else if (e.t === "TEXT") { D(1, str(e.s)); L.push([10, ...ptL(e.p, true)]); D(40, mk(e.h, true)); if (e.rot) D(50, mk(e.rot * Math.PI / 180, true)); }
      else if (e.t === "PLINE") { D(90, e.pts.length); D(70, e.closed ? 1 : 0); e.pts.forEach((p, i) => { L.push([10, ...ptL(p, false)]); if (e.bul && e.bul[i]) D(42, mk(e.bul[i], true)); }); }
      return L; };
    const fromGroups = (L, old) => { // groups -> entity props; refuses what the app cannot hold exactly
      const g1 = k => { const e = L.find(x => (Array.isArray(x) ? x[0] : isDl(x) ? x.dl[0] : null) === k); return e; }; const all = k => L.filter(x => (Array.isArray(x) ? x[0] : isDl(x) ? x.dl[0] : null) === k);
      const val = e => e === undefined ? undefined : Array.isArray(e) ? (e.length === 2 ? e[1] : e.slice(1)) : e.tail; const P2 = v => { const p = toPt(v, "entity", false); return p; };
      const t0 = old ? old.t : null; const o = {}; const type = val(g1(0)); if (!isStr(type)) err("entity data: group 0 (type) is required");
      const T = { LINE: "LINE", CIRCLE: "CIRCLE", ARC: "ARC", TEXT: "TEXT", LWPOLYLINE: "PLINE" }[type.str.toUpperCase()]; if (!T) err("entity type " + type.str + " is not supported (LINE, CIRCLE, ARC, TEXT, LWPOLYLINE only)"); if (old && old.t !== T) err("entmod: the entity type cannot be changed"); o.t = T;
      const ly = val(g1(8)); if (ly !== undefined) { if (!isStr(ly)) err("entity data: group 8 must be a string"); o.layer = ly.str; }
      const col = val(g1(62)); if (col !== undefined) {
        if (col === 256 || col === 0) { } else if (typeof col !== "number" || col < 1 || col > 255) err("entity data: colour (group 62) must be 1 to 255, or 256 (BYLAYER) or 0 (BYBLOCK)"); else o.col = col; }
      const lt0 = val(g1(6)); if (lt0 !== undefined) { if (!isStr(lt0) || !lt0.str) err("entity data: group 6 (linetype) must be a string"); o.lt = lt0.str; }
      const allowed = { LINE: [0, 6, 8, 10, 11, 62], CIRCLE: [0, 6, 8, 10, 40, 62], ARC: [0, 6, 8, 10, 40, 50, 51, 62], TEXT: [0, 6, 8, 10, 40, 1, 50, 62], PLINE: [0, 6, 8, 10, 40, 42, 62, 70, 90] }[T];
      L.forEach(x => { const k = Array.isArray(x) ? x[0] : isDl(x) ? x.dl[0] : null; if (typeof k !== "number") err("entity data: each item must be a (group . value) pair"); if (DXFIGN.has(k)) return;
        /* 0.31.412: group 43 is the polyline's constant width. A routine that copies an entity's own data carries it,
           and "0 - Explode polyline" passes it even when the source has none, so a nil or zero width is the same
           drawing and is accepted. A real width is refused: this app draws polylines with no width, and quietly
           dropping it would draw a line where a wide band belongs. */
        if (T === "PLINE" && k === 43) { const wv = val(x); if (wv === undefined || isNil(wv)) return; if (num(wv) === 0) return; err("entity data: group 43 asks for a polyline width of " + fmt(wv, 1) + ", and this app draws polylines with no width"); }
        if (!allowed.includes(k) || (T === "PLINE" && k === 40)) err("entity data: group " + k + " is not supported for " + type.str); });
      const need = (k, w) => { const v = val(g1(k)); if (v === undefined) err("entity data: group " + k + " (" + w + ") is required"); return v; };
      if (T === "LINE") { o.a = P2(need(10, "start")); o.b = P2(need(11, "end")); } else if (T === "CIRCLE") { o.c = P2(need(10, "centre")); o.r = num(need(40, "radius")); if (!(o.r > 0)) err("entity data: radius must be > 0"); }
      else if (T === "ARC") { o.c = P2(need(10, "centre")); o.r = num(need(40, "radius")); if (!(o.r > 0)) err("entity data: radius must be > 0"); o.a0 = num(need(50, "start angle")) * 180 / Math.PI; o.a1 = num(need(51, "end angle")) * 180 / Math.PI; }
      else if (T === "TEXT") { o.p = P2(need(10, "position")); o.h = num(need(40, "height")); if (!(o.h > 0)) err("entity data: height must be > 0"); o.s = S(need(1, "text")).replace(/\\U\+([0-9A-Fa-f]{4})/g, (m, h) => { const c = parseInt(h, 16); return c >= 0x20 ? String.fromCharCode(c) : m; }); const r = val(g1(50)); o.rot = r === undefined ? 0 : num(r) * 180 / Math.PI; }
      else { const pts = []; const bul = []; let any = false; L.forEach(x => { const k = Array.isArray(x) ? x[0] : x.dl[0]; if (k === 10) { pts.push(P2(Array.isArray(x) ? x.slice(1) : x.tail)); bul.push(0); } else if (k === 42) { if (!pts.length) err("entity data: group 42 before any vertex"); bul[pts.length - 1] = num(val(x)); any = any || bul[pts.length - 1] !== 0; } });
        if (pts.length < 2) err("entity data: a polyline needs 2 or more vertices"); const n90 = val(g1(90)); if (n90 !== undefined && n90 !== pts.length) err("entity data: group 90 (vertex count) does not match the vertices"); o.pts = pts; o.closed = ((val(g1(70)) || 0) & 1) === 1; if (any) o.bul = bul; else if (old && old.bul) o.bul = undefined; }
      return o; };
    def("entlast", () => { needH("entlast"); const l = host.list(); return l.length ? ename(l[l.length - 1]) : NIL; });
    def("entnext", a => { needH("entnext"); const l = host.list(); if (!a.length || isNil(a[0])) return l.length ? ename(l[0]) : NIL; const id = asEn(a[0]), i = l.indexOf(id); if (i < 0) return NIL; return i + 1 < l.length ? ename(l[i + 1]) : NIL; });
    def("entget", a => { needH("entget"); const id = asEn(a[0]); const e = host.get(id); if (!e) err("entget: entity not found"); return toGroups(id, e); });
    def("entmod", a => { needH("entmod"); const L = lstOf(a[0]); const en = L.find(x => (Array.isArray(x) ? x[0] : isDl(x) ? x.dl[0] : null) === -1); if (!en) err("entmod: the list has no entity name (group -1)"); const id = asEn(isDl(en) ? en.tail : en[1]); const old = host.get(id); if (!old) err("entmod: entity not found"); const o = fromGroups(L, old); host.set(id, o); return a[0]; });
    def("entmake", a => { needH("entmake"); const L = lstOf(a[0]); const g1 = k => L.find(x => (Array.isArray(x) ? x[0] : isDl(x) ? x.dl[0] : null) === k); const val = e => e === undefined ? undefined : Array.isArray(e) ? (e.length === 2 ? e[1] : e.slice(1)) : e.tail;
      /* RC96: SCAF (and most real-world routines) create layers with (entmake '((0 . "LAYER") (2 . "name") (62 . colour))).
         The app keeps its own layer table, so a LAYER record goes there instead of failing as an unsupported entity. */
      const ty = val(g1(0)); const TS = isStr(ty) ? ty.str.toUpperCase() : "";
      if (TS === "LAYER") { const nm = val(g1(2)); if (!isStr(nm) || !nm.str) err("entmake LAYER: a layer name (group 2) is required"); const col = val(g1(62)); /* 0.31.305: creating a layer with entmake used to make it current, so a routine that only wanted the layer left CLAYER changed. The current layer is put back. */ const cur0 = host.getLayer ? host.getLayer() : null; host.layer(nm.str, typeof col === "number" ? Math.trunc(col) : undefined); if (cur0 != null && host.setLayer && host.getLayer() !== cur0) host.setLayer(cur0); return a[0]; }
      /* 0.31.318: entmake returns the new entity's name, as AutoCAD does, not the data list it was given.
         A routine that does (setq e (entmake ...)) then (entget e) or (vla-get-layer e) was handed a list
         and failed with "not an entity". The LAYER branch above still returns the data it was given. */
      const o = fromGroups(L, null); const madeId = host.make(o); return madeId == null ? NIL : ename(madeId); });
    /* 0.31.412: entmakex was missing, so "0 - Explode polyline" drew nothing and stopped on its first segment.
       In AutoCAD entmakex differs from entmake only in ownership bookkeeping, which this app has no notion of:
       the entity goes into the drawing and the new name comes back. That is what entmake already does here. */
    def("entmakex", a => B["ENTMAKE"](a));
    def("entupd", a => { needH("entupd"); const id = asEn(a[0]); if (!host.get(id)) err("entupd: entity not found"); return a[0]; });
    def("entdel", a => { needH("entdel"); const id = asEn(a[0]); if (!host.get(id)) err("entdel: entity not found"); host.erase([id]); return a[0]; });
    const ssFrom = (ids, picks, code) => { if (!ids.length) return NIL; const s = { ss: ids.slice(), n: ++ssCount, code: code != null ? code : (picks ? 1 : 0) }; /* code = AutoCAD selection method ID for ssnamex: 0 not specific, 1 pick, 2 window, 3 crossing */
      if (picks) s.picks = Object.assign({}, picks); lastSS = s; return s; };
    /* 0.31.338 (parent's pick after the measured pass): ssget refused every (-4 . ...) filter group, so a filter
       AutoCAD accepts either errored or selected the wrong things - and a wrong selection is worse than an error,
       because the program carries on and edits the wrong entities. <OR, <AND and <NOT now nest, the relational
       operators (=, /=, <, >, <=, >=) apply to the group code before them, and everything is case-insensitive.
       Extended data (-3) and a bare entity name (-1) are still refused, with a message that says which. */
    const FLT_GROUPS = [0, 8, 62, 1, 410, 2, 6, 7, 70, 39, 5, 40]; /* 5 (handle) and 40 (radius / text height) added - toGroups reports both; a code it cannot report is still refused */
    const NE = o => o === "/=" || o === "!=" || o === "<>";
    const cmpNum = (a, op, b) => { const x = +a, y = +b; if (!isFinite(x) || !isFinite(y)) return false;
      if (op === ">=") return x >= y; if (op === "<=") return x <= y; if (op === ">") return x > y; if (op === "<") return x < y;
      if (NE(op)) return x !== y; return x === y; };
    const flt = (filter) => {
      if (isNil(filter)) return () => true;
      const L = lstOf(filter); let i = 0;
      const parse = (stopAt) => {
        const items = []; let pending = null;
        while (i < L.length) {
          const x = L[i]; const k = Array.isArray(x) ? x[0] : isDl(x) ? x.dl[0] : null; const v = Array.isArray(x) ? x[1] : isDl(x) ? x.tail : null;
          if (k === -4) {
            const op = String(isStr(v) ? v.str : fmt(v, 1)).trim().toUpperCase();
            if (op === "<OR" || op === "<AND" || op === "<NOT") { i++; items.push({ type: op.slice(1).toLowerCase(), items: parse(op.slice(1) + ">") }); continue; }
            if (op === "OR>" || op === "AND>" || op === "NOT>") { if (stopAt === op) { i++; return items; } err("ssget: filter group " + op + " was closed without being opened"); }
            if (["=", "/=", "!=", "<>", "<", ">", "<=", ">=", "*", "&", "&="].indexOf(op) >= 0) { pending = op; i++; continue; }
            err("ssget: filter operator " + op + " is not supported");
          }
          if (k === -3) err("ssget: extended data filters (-3) are not supported by this engine");
          if (k === -1) err("ssget: a filter on the entity name (-1) is not supported; select by type instead");
          if (FLT_GROUPS.indexOf(k) < 0) err("ssget: filter group " + k + " is not supported (" + FLT_GROUPS.slice().sort((a, b) => a - b).join(", ") + " only)");
          items.push({ type: "cond", k, op: pending, v }); pending = null; i++;
        }
        if (stopAt) err("ssget: filter group " + stopAt + " is never closed");
        return items;
      };
      const tree = parse(null);
      const cond = (c, e) => {
        /* "&" was tested as "every bit of the mask is set", which is what "&=" means; AutoCAD's "&" is "value AND mask is not zero". With (70 . 80) the old test
           said an entity with only bit 16 did NOT match, where AutoCAD says it does - a wrong selection that looks right. Both are exact now, on 32-bit integers; the mask must be an integer. */
        if (c.op === "&" || c.op === "&=") {
          if (typeof c.v !== "number" || !Number.isInteger(c.v)) err("ssget: operator " + c.op + " needs an integer mask (got " + fmt(c.v, 1) + ")");
          const ev1 = c.k === 62 ? e.col : (() => { const x1 = toGroups(0, e).find(q => (Array.isArray(q) ? q[0] : q.dl[0]) === c.k); return x1 ? (isDl(x1) ? x1.tail : x1[1]) : undefined; })();
          if (typeof ev1 !== "number" || !Number.isInteger(ev1)) return false;
          const bits = (ev1 | 0) & (c.v | 0); return c.op === "&" ? bits !== 0 : bits === (c.v | 0);
        }
        if (c.k === 62) return cmpNum(e.col, c.op || "=", c.v);
        if (c.k === 410) { const m0 = isStr(c.v) && wcmatch("MODEL", c.v.str.toUpperCase()); return NE(c.op) ? !m0 : m0; }
        const eg = toGroups(0, e); const x = eg.find(q => (Array.isArray(q) ? q[0] : q.dl[0]) === c.k);
        if (!x) return false;
        const ev0 = isDl(x) ? x.tail : x[1];
        if (c.op) {
          if (isNum(ev0) && isNum(c.v)) return cmpNum(uv(ev0), c.op, uv(c.v));
          if (isStr(ev0) && isStr(c.v)) { const m0 = wcmatch(ev0.str.toUpperCase(), c.v.str.toUpperCase()); return NE(c.op) ? !m0 : m0; }
          return false;
        }
        if (isNum(ev0) && isNum(c.v)) return cmpNum(uv(ev0), "=", uv(c.v)); /* a number with no operator means "equal"; it was only tested for strings, so (70 . 1) alone selected nothing */
        return isStr(ev0) && isStr(c.v) && wcmatch(ev0.str.toUpperCase(), c.v.str.toUpperCase());
      };
      const walk = (nodes, e) => nodes.every(nd => {
        if (nd.type === "cond") return cond(nd, e);
        if (nd.type === "and") return walk(nd.items, e);
        if (nd.type === "not") return !walk(nd.items, e);
        return nd.items.some(inner => (inner.type === "cond" ? cond(inner, e) : walk([inner], e)));
      });
      return e => walk(tree, e);
    };
    const bb = e => { const pts = []; if (e.t === "LINE") pts.push(e.a, e.b); else if (e.t === "CIRCLE" || e.t === "ARC") pts.push([e.c[0] - e.r, e.c[1] - e.r], [e.c[0] + e.r, e.c[1] + e.r]); else if (e.t === "TEXT") pts.push(e.p, [e.p[0] + e.h * 0.6 * (e.s || "").length, e.p[1] + e.h]); else if (e.t === "PLINE") pts.push(...e.pts); else return null; const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
    defg("ssget", function* (a) { needH("ssget"); let mode = null, filter = NIL, p = []; a.forEach((x, i) => { if (isStr(x)) { if (i === 0) mode = x.str.replace(/^_/, "").toUpperCase(); else err("ssget: unsupported argument"); } else if (Array.isArray(x) && x.length && Array.isArray(x[0]) === false && isNum(x[0]) && x.length <= 3 && i !== a.length - 1 && !(mode === null)) p.push(toPt(x, "ssget")); else if (Array.isArray(x) && x.length && (Array.isArray(x[0]) || isDl(x[0]))) filter = x; else if (Array.isArray(x) && isNum(x[0])) p.push(toPt(x, "ssget")); else if (isNil(x)) { } else err("ssget: unsupported argument"); });
      const F = flt(filter); const visible = id => { const e = host.get(id); return e && !(host.layerOff && host.layerOff(e.layer)) ? e : null; };
      if (mode === null && host.implied && host.implied().length) { const im = host.implied().filter(id => { const e = visible(id); return e && F(e); }); if (im.length) return ssFrom(im); } /* RC55: like AutoCAD pickfirst, a selection made before the command is used without asking again */
      if (mode === null) { const ids = [], picks = {}; for (;;) { const ans = yield* askOnce("entsel", "Select objects:", null); if (!ans || ans.cancel) err("Function cancelled"); if (ans.enter) break; if (ans.ent !== undefined) { const e = visible(ans.ent); if (e && F(e) && !ids.includes(ans.ent)) { ids.push(ans.ent); if (ans.pt) picks[ans.ent] = ans.pt; } } } return ssFrom(ids, picks); }
      if (mode === "X") return ssFrom(host.list().filter(id => { const e = visible(id); return e && F(e); }));
      if (mode === "L") { const l = host.list(); const id = l[l.length - 1]; const e = id === undefined ? null : visible(id); return e && F(e) ? ssFrom([id]) : NIL; }
      if (mode === "I") return ssFrom((host.implied ? host.implied() : []).filter(id => { const e = visible(id); return e && F(e); }));
      if (mode === "P") return lastSS && lastSS.ss.length ? (() => { const ids = lastSS.ss.filter(id => host.get(id)); return ssFrom(ids, lastSS.picks, lastSS.code); })() : NIL;
      if (mode === "W" || mode === "C") { if (p.length !== 2) err("ssget: window needs two corner points"); const x0 = Math.min(p[0][0], p[1][0]), x1 = Math.max(p[0][0], p[1][0]), y0 = Math.min(p[0][1], p[1][1]), y1 = Math.max(p[0][1], p[1][1]);
        return ssFrom(host.list().filter(id => { const e = visible(id); if (!e || !F(e)) return false; const b = bb(e); if (!b) return false; return mode === "W" ? (b[0] >= x0 && b[2] <= x1 && b[1] >= y0 && b[3] <= y1) : (b[2] >= x0 && b[0] <= x1 && b[3] >= y0 && b[1] <= y1); }), undefined, mode === "W" ? 2 : 3); }
      return err("ssget: mode \"" + mode + "\" is not supported (use X, W, C, L, I, P, or no mode to pick on screen)"); });
    function* askOnce(kind, msg, base) { if (!host.ask) err("no input is available in this context (" + kind + ")"); charge(1); return yield { kind, msg, base, bits: 0, kw: "" }; }
    defg("entsel", function* (a) { needH("entsel"); const I = takeIni(); const msg = a.length && isStr(a[0]) ? a[0].str.replace(/^\n+/, "") : ""; let note = "";
      for (let tries = 0; tries < 200; tries++) { const ans = yield* askOnce("entsel", (note ? note + " " : "") + msg, null); if (!ans || ans.cancel) err("Function cancelled"); if (ans.enter) { if (I.bits & 1) { note = "Requires a value."; continue; } return NIL; }
        if (ans.ent !== undefined) { const e = host.get(ans.ent); if (e && !(host.layerOff && host.layerOff(e.layer))) { const p = ans.pt || [0, 0, 0]; lastPt = [p[0], p[1], p[2] || 0]; return [ename(ans.ent), P3(lastPt)]; } note = "Nothing selected."; continue; }
        if (ans.text !== undefined) { const k = kwOr(I, ans.text); if (k) return k; } note = "Nothing selected."; } throw new Fatal("stopped: too many invalid answers"); });
    def("ssadd", a => { if (!a.length) return { ss: [], n: ++ssCount }; const id = asEn(a[0]); if (a.length === 1) return { ss: [id], n: ++ssCount }; if (!isSS(a[1])) err("bad argument type: lselsetp: " + fmt(a[1], 1)); if (!a[1].ss.includes(id)) { if (a[1].ss.length >= MAXL) err("selection set too large"); a[1].ss.push(id); } return a[1]; });
    def("ssdel", a => { const id = asEn(a[0]); if (!isSS(a[1])) err("bad argument type: lselsetp: " + fmt(a[1], 1)); const i = a[1].ss.indexOf(id); if (i < 0) return NIL; a[1].ss.splice(i, 1); return a[1]; });
    def("sslength", a => { if (!isSS(a[0])) err("bad argument type: lselsetp: " + fmt(a[0], 1)); return a[0].ss.length; }); def("ssname", a => { if (!isSS(a[0])) err("bad argument type: lselsetp: " + fmt(a[0], 1)); const i = int(a[1]); return i >= 0 && i < a[0].ss.length ? ename(a[0].ss[i]) : NIL; });
    /* (ssnamex ss [index]) as Autodesk documents it: a list of (method ename 0 data). The method was a REAL (1.0) and the record had no sub-index,
       so (= 1 (car rec)) was false and the pick data sat one place off. Method 0 not specific (X, L, I, P, ssadd), 1 pick - data (0 (x y z)), 2 window, 3 crossing - data -1.
       Not represented: the polygon records AutoCAD appends after a window/crossing, fences, nested attribute picks. With an index: a list holding that one record; out of range: nil. */
    def("ssnamex", a => { if (a.length < 1 || a.length > 2) err("ssnamex: use (ssnamex selection-set [index])"); if (!isSS(a[0])) err("bad argument type: lselsetp: " + fmt(a[0], 1)); const s = a[0], m = s.code || 0;
      const rec = id => { const r = [m, ename(id), 0]; const pk = s.picks && s.picks[id]; if (m === 1 && pk) r.push([0, P3([pk[0], pk[1], pk[2] || 0])]); else if (m === 2 || m === 3) r.push(-1); return r; };
      if (a.length === 2) { if (!isNum(a[1])) err("ssnamex: the index must be a number"); const k = Math.trunc(uv(a[1])); return k >= 0 && k < s.ss.length ? [rec(s.ss[k])] : NIL; }
      return s.ss.length ? s.ss.map(rec) : NIL; });
    def("ssmemb", a => { const id = asEn(a[0]); if (!isSS(a[1])) err("bad argument type: lselsetp: " + fmt(a[1], 1)); return a[1].ss.includes(id) ? a[0] : NIL; });
    def("tblsearch", a => { needH("tblsearch"); if (S(a[0]).toUpperCase() !== "LAYER") err("tblsearch: only the LAYER table is supported"); const nm = S(a[1]); const L = host.layers ? host.layers() : {}; const key = Object.keys(L).find(k => k.toUpperCase() === nm.toUpperCase()); if (!key) return NIL; const l = L[key];
      const D = (k, v) => ({ dl: [k], tail: v }); return [D(0, str("LAYER")), D(2, str(key)), D(70, (l.frz ? 1 : 0) | (l.lock ? 4 : 0)), D(62, (l.off ? -1 : 1) * (l.color || 7)), D(6, str(l.lt || "Continuous"))]; });
    /* (gap 5.3): (load "name" [onfailure]). The engine has no file system, so the text comes from the host:
       host.loadFile(name, fromFile) returns the file's text or null, where fromFile is the file being loaded right now
       (so the host can look next to it first and then in its own library). The file runs in THIS environment - same globals,
       same functions - which is what AutoCAD does and what programs rely on. Not found: the onfailure argument is returned
       if one was given, otherwise an error that names the file. An error inside the loaded file is never turned into onfailure.
       A file that loads itself, directly or through others, stops with the chain printed. SECURELOAD is reported by
       getvar but NOT enforced: the host decides which files exist at all, so there is no path that could be untrusted. */
    const LOAD_MAX = 12; const loadStack = [];
    defg("load", function* (a) {
      if (a.length < 1 || a.length > 2 || !isStr(a[0])) err("load: use (load \"file\" [on-failure])");
      if (!host.loadFile) err("load: this host has no file library (host.loadFile is not provided), so (load \"" + a[0].str + "\") cannot be read");
      const given = a[0].str; const base0 = fileBase(given); const hasExt = /\.[A-Za-z0-9]+$/.test(base0);
      const tries = []; [given, base0].forEach(n => { if (n && !tries.includes(n)) tries.push(n); if (n && !/\.[A-Za-z0-9]+$/.test(fileBase(n)) && !tries.includes(n + ".lsp")) tries.push(n + ".lsp"); });
      let txt = null, found = null;
      for (const nm of tries) { let r = null; try { r = host.loadFile(nm, curSrc || ""); } catch (e) { err("load: reading \"" + nm + "\" failed: " + ((e && e.message) || e)); } if (r !== null && r !== undefined) { txt = r; found = nm; break; } }
      if (txt === null) { if (a.length === 2) return a[1]; err("load: file not found: " + given); }
      if (typeof txt !== "string") err("load: the host returned something that is not text for \"" + found + "\"");
      const key = fileBase(found).toUpperCase();
      if (loadStack.includes(key)) err("load: circular load: " + loadStack.concat(key).join(" -> "));
      if (loadStack.length >= LOAD_MAX) err("load: files load each other more than " + LOAD_MAX + " deep: " + loadStack.concat(key).join(" -> "));
      const prev = curSrc; curSrc = fileBase(found); loadStack.push(key); let forms, r = NIL;
      try { forms = read(txt); for (const f of forms) r = yield* ev(f, 0); }
      finally { loadStack.pop(); curSrc = prev; }
      return r; });
    /* ----- unsupported on purpose (named, so a program gets a clear message) ----- */
    ["nentsel", "nentselp", "getorient", "read-line", "write-char", "read-char", "startapp", "vl-file-copy", "vl-mkdir", "setenv", "textscr", "graphscr", "grread", "osnap", "tblnext", "tblobjname", "dictsearch", "dictadd", "namedobjdict", "handent", "vports", "regapp", "xdata", "vlax-get-acad-object", "autoload", "vl-registry-read", "vl-registry-write", "acad_colordlg", "getfield", "setfunhelp", "mapcar-unsupported"].forEach(n => B[n.toUpperCase()] = () => err(n + " is not supported (file access, system access, complex entities and ActiveX are not available)"));
    /* 0.31.412: getenv was refused outright, so Lee Mac's LM:OBJECTID - the handle helper at the top of MIDLEN/RL - died
       on (getenv "PROCESSOR_ARCHITECTURE") before the file drew anything. A phone has no AutoCAD environment to read, so
       the honest answer is nil, which is exactly what AutoCAD returns for a variable that is not set: the program takes
       its own fallback instead of being stopped. Nothing about the device is disclosed. */
    def("getenv", a => { if (a.length && isStr(a[0])) S(a[0]); return NIL; });
    const requireDraw = () => { if (!host.line) err("command: no drawing is available in this context"); };
    const getSet = x => { if (isEn(x)) return [x.en]; if (isSS(x)) return x.ss.slice(); if (isStr(x) && /^l$/i.test(x.str)) { const l = host.list(); if (!l.length) err("command: no last entity"); return [l[l.length - 1]]; } if (isStr(x) && /^p$/i.test(x.str)) { if (!lastSS || !lastSS.ss.length) err("command: no previous selection"); return lastSS.ss.slice(); } return null; };
    const peditCmd = a => {
      const isEnter = x => isStr(x) && x.str === "";
      const opOf = x => isStr(x) ? x.str.replace(/^_+/, "").toUpperCase() : null;
      let i = 0, ids = [], didJoin = false;
      if (a.length && opOf(a[0]) && /^(M|MULTIPLE)$/.test(opOf(a[0]))) { i = 1;
        while (i < a.length && !isEnter(a[i])) { const g = getSet(a[i]); if (!g) err("command PEDIT: expected an entity name in the selection"); g.forEach(id => { if (!ids.includes(id)) ids.push(id); }); i++; }
        if (i < a.length) i++; }
      else if (a.length && isEn(a[0])) { ids = [asEn(a[0])]; i = 1; }
      else err("command PEDIT: use \"M\" and a selection, or one entity name");
      if (!ids.length) err("command PEDIT: nothing selected");
      while (i < a.length) {
        const x = a[i];
        if (isEnter(x)) { i++; continue; }
        const op = opOf(x);
        if (!op) err("command PEDIT: unexpected argument");
        if (op === "J" || op === "JOIN") { i++; let tol = 0; if (i < a.length && isNum(a[i])) { tol = uv(a[i]); i++; } if (i < a.length && isEnter(a[i])) i++;
          if (ids.length < 2) err("command PEDIT: join needs two or more entities"); if (!host.join) err("command PEDIT: this host cannot join");
          ids = [host.join(ids, tol)]; didJoin = true; continue; }
        if (op === "C" || op === "CLOSE") { i++; if (ids.length !== 1) err("command PEDIT: close needs one polyline"); if (!host.closePoly) err("command PEDIT: this host cannot close"); host.closePoly(ids[0]); continue; }
        if (op === "X" || op === "EXIT") { i++; break; }
        err("command PEDIT: option " + op + " is not supported here (this app does multiple, join, close and exit)");
      }
      return didJoin ? ename(ids[0]) : NIL; };
    let cmdN = 0; const CMD0 = a => { requireDraw(); if (!a.length) return NIL;
      if (isStr(a[0]) && /^(PEDIT|PE)$/.test(a[0].str.replace(/^[_.]+/, "").replace(/^-+/, "").toUpperCase())) return peditCmd(a.slice(1)); // split at "" (Enter)
      if (a.some(x => isStr(x) && x.str === "\\")) err("command: pausing for user input (pause) is not supported; use getpoint and friends");
      const segs = [[]]; a.forEach(x => { if (isStr(x) && x.str === "") segs.push([]); else segs[segs.length - 1].push(x); });
      /* 0.31.305: (command "_.MOVE" e "" base to) is how AutoCAD ends a selection with Enter. The "" used to start a new
         command, so the points arrived with no selection and the call failed. A selection command whose segment holds only
         the selection now takes the next segment's arguments. */
      const SELCMD = { MOVE: 1, COPY: 1, ERASE: 1, ROTATE: 1, SCALE: 1, MIRROR: 1 };
      for (let si = 0; si < segs.length; si++) { let sg = segs[si]; if (!sg.length) continue; if (!isStr(sg[0])) err("command: name string expected");
        if (SELCMD[sg[0].str.replace(/^[_.]+/, "").replace(/^-+/, "").toUpperCase()] && sg.length === 2 && si + 1 < segs.length && segs[si + 1].length) { sg = sg.concat(segs[si + 1]); segs[si + 1] = []; } const name = sg[0].str.replace(/^[_.]+/, "").replace(/^-+/, "").toUpperCase(); /* (command "-insert" name pt sx sy rot "erase" "L" "") - INSERT ends after its rotation, so what follows is the NEXT command. It used to be read as INSERT arguments and dropped, so the erase never ran and nothing said so. */ if (name === "INSERT" && sg.length > 6 && isNum(sg[3]) && isNum(sg[4]) && isNum(sg[5]) && isStr(sg[6])) { segs.splice(si + 1, 0, sg.slice(6)); sg = sg.slice(0, 6); } const rest = sg.slice(1);
        const isPt = x => Array.isArray(x); const pts = rest.filter(isPt).map(x => toPt(x, name)); const nums = rest.filter(isNum).map(uv); const strs = rest.filter(isStr).map(x => x.str); const sets = rest.filter(x => isEn(x) || isSS(x));
        const K = x => String(x).replace(/^_+/, ""); const optClose = strs.filter(x => /^c(lose)?$/i.test(K(x))).length, otherStr = strs.filter(x => !/^c(lose)?$/i.test(K(x))); const lastP = (p) => { lastPt = [p[0], p[1], 0]; };
        const needSel = () => { const s = rest.length ? getSet(rest[0]) : null; if (!s || !s.length) err("command " + name + ": first argument must be an entity name, a selection set, \"L\" or \"P\""); s.forEach(id => { if (!host.get(id)) err("command " + name + ": entity not found"); }); return s; };
        if (name === "DIMALIGNED" || name === "DIMALI") { requireDraw(); if (pts.length !== 3 || nums.length || otherStr.length || sets.length) err("command DIMALIGNED: use (command \"DIMALIGNED\" p1 p2 dimension-line-point)"); const [a0, b0, c0] = pts, dx0 = b0[0] - a0[0], dy0 = b0[1] - a0[1], L0 = Math.hypot(dx0, dy0); if (L0 < 1e-9) err("command DIMALIGNED: the two points coincide"); const dv = k => { const v = SVX[k]; return v != null && isNum(v) && uv(v) > 0 ? uv(v) : null; }; host.dimAligned(a0, b0, ((c0[0] - a0[0]) * -dy0 + (c0[1] - a0[1]) * dx0) / L0, { txt: dv("DIMTXT"), asz: dv("DIMASZ"), exe: dv("DIMEXE"), exo: dv("DIMEXO"), scale: dv("DIMSCALE"), drw: 1 }); lastP(c0); }
        else if (name === "LINE") { if (pts.length < 2 || nums.length || otherStr.length || sets.length) err("command LINE: needs 2 or more points"); for (let i = 0; i + 1 < pts.length; i++) host.line(pts[i], pts[i + 1]); if (optClose && pts.length > 2) host.line(pts[pts.length - 1], pts[0]); lastP(pts[pts.length - 1]); }
        else if (name === "CIRCLE") { if (pts.length === 1 && nums.length === 1 && !strs.length) host.circle(pts[0], nums[0]); else if (pts.length === 1 && nums.length === 1 && strs.length === 1 && /^d(iameter)?$/i.test(String(strs[0]).replace(/^_+/, ""))) host.circle(pts[0], nums[0] / 2); else err("command CIRCLE: only (command \"CIRCLE\" center radius) and (command \"CIRCLE\" center \"D\" diameter) are supported"); lastP(pts[0]); }
        else if (name === "ARC") { if (strs.length === 0 && pts.length === 3 && !nums.length) { const A = arc3(pts[0], pts[1], pts[2]); host.arc(A.c, A.r, A.a0, A.a1); lastP(pts[2]); } else if (strs.length === 1 && /^c(e|en|ent|ente|enter)?$/i.test(String(strs[0]).replace(/^_+/, "")) && pts.length === 3 && !nums.length) { const c = pts[0], s = pts[1], e2 = pts[2]; const r = Math.hypot(s[0] - c[0], s[1] - c[1]); if (!(r > 0)) err("command ARC: start point equals the centre"); const a0 = ang(c, s), a1 = ang(c, e2); host.arc(c, r, a0, a1); lastP(e2); } else err("command ARC: only start/second/end points and \"C\" centre/start/end points are supported"); }
        else if (name === "PLINE" || name === "PL") { if (pts.length < 2 || nums.length || otherStr.length || sets.length) err("command PLINE: points only (no width or arc options)"); host.pline(pts, !!optClose); lastP(pts[pts.length - 1]); }
        else if (name === "RECTANG" || name === "RECTANGLE" || name === "REC") { if (pts.length !== 2 || nums.length || strs.length) err("command RECTANG: two corner points"); const [p, q] = pts; host.pline([p, [q[0], p[1]], q, [p[0], q[1]]], true); lastP(q); }
        else if (name === "TEXT") { /* 0.31.305: (command "TEXT" "_J" "_MC" p h 0 "s") - the justification tokens and the rotation are accepted so a real routine does not fail; the text is still drawn at the point, unrotated (the app's TEXT has no rotation property yet) */
          const toks = rest.slice(); let just = null; for (let i = 0; i < toks.length - 1; i++) { if (isStr(toks[i]) && /^_?j(ustify)?$/i.test(toks[i].str)) { just = isStr(toks[i + 1]) ? toks[i + 1].str.replace(/^_+/, "").toUpperCase() : null; toks.splice(i, 2); i--; } }
          const tp = toks.filter(isPt).map(x => toPt(x, name)), tn = toks.filter(isNum).map(uv), ts = toks.filter(isStr);
          if (tp.length !== 1 || ts.length !== 1 || tn.length < 1 || tn.length > 2) err("command TEXT: use (command \"TEXT\" [\"_J\" \"MC\"] point height [rotation] \"string\")");
          host.text(tp[0], tn[0], ts[0].str.replace(/\\U\+([0-9A-Fa-f]{4})/g, (m, h) => { const c = parseInt(h, 16); return c >= 0x20 ? String.fromCharCode(c) : m; })); }
        else if (name === "ERASE") {
          if (!rest.length) err("command ERASE: an entity name or selection set is required");
          const all = []; rest.forEach(x => { const g = getSet(x); if (!g) err("command ERASE: expected an entity name or a selection set, got " + fmt(x, 1)); g.forEach(id => { if (!host.get(id)) err("command ERASE: entity not found"); if (!all.includes(id)) all.push(id); }); });
          host.erase(all); }
        else if (name === "MOVE" || name === "COPY") { const ids = needSel(); if (pts.length !== 2 || rest.length !== 3 || nums.length) err("command " + name + ": selection, base point, second point (multiple copies are not supported)"); host.move(ids, pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], name === "COPY"); lastP(pts[1]); }
        else if (name === "ROTATE") { const ids = needSel(); if (pts.length !== 1 || nums.length !== 1 || rest.length !== 3) err("command ROTATE: selection, base point, angle in degrees (reference/copy options are not supported)"); host.rotate(ids, pts[0], nums[0], false); }
        else if (name === "SCALE") { const ids = needSel(); if (pts.length !== 1 || nums.length !== 1 || rest.length !== 3) err("command SCALE: selection, base point, factor (reference/copy options are not supported)"); host.scale(ids, pts[0], nums[0]); }
        else if (name === "MIRROR") { const ids = needSel(); if (pts.length !== 2 || strs.length !== 1 || !/^[yn]$/i.test(strs[0]) || rest.length !== 4) err("command MIRROR: selection, two axis points, \"Y\" or \"N\" (delete source)"); host.mirror(ids, pts[0], pts[1], !/^y$/i.test(strs[0])); }
        else if (name === "INSERT") {
          if (!strs.length) err("command INSERT: the block name is required");
          const fi0 = rest.findIndex(isStr); const bname = rest[fi0].str; const after = rest.slice(fi0 + 1);
          const asPt = x => { if (Array.isArray(x)) return toPt(x, "INSERT"); if (isStr(x)) { const q = x.str.split(",").map(s2 => parseFloat(s2.trim())); if (q.length >= 2 && q.every(v => isFinite(v))) return [q[0], q[1], 0]; } return null; };
          const bp = after.map(asPt).find(Boolean); if (!bp) err("command INSERT: an insertion point is required");
          { const pi = after.findIndex(x => asPt(x)); const left = after.filter((x, k) => k !== pi && !isNum(x)); if (left.length) err("command INSERT: unexpected argument " + fmt(left[0], 1) + " after the insertion point (use name point x-scale y-scale rotation; end the command with \"\" before the next one)"); } /* an argument INSERT does not use is refused, not dropped */
          const nums2 = after.filter(isNum).map(uv);
          /* AutoCAD asks for X scale, Y scale and rotation after the point; a missing one used to be filled with 1 / the X scale / 0, which is a guess. It is refused now. */
          if (nums2.length !== 3) err("command INSERT: give the block name, the insertion point, the X scale, the Y scale and the rotation: (command \"-insert\" name point x-scale y-scale rotation); a value left out is not assumed");
          const sx = nums2[0], sy = nums2[1], rot = nums2[2];
          if (!host.insert) err("command INSERT: this host cannot insert blocks");
          if (!(sx > 0) || !(sy > 0)) err("command INSERT: the scale must be greater than zero");
          if (Math.abs(sx - sy) > 1e-12) err("command INSERT: this app scales a block uniformly, and " + fmt(sx, 1) + " by " + fmt(sy, 1) + " is not uniform");
          host.insert(bname, bp, sx, rot); lastP(bp); }
        else if (name === "OFFSET") { /* 0.31.412: (command "_offset" distance entity point "") is how Creer_Tole asks for its
          offset; the app's own OFFSET tool already does the geometry, so the command asks the drawing for the same thing
          rather than a second implementation that could drift from it. */
          const ids0 = sets.length ? (isEn(sets[0]) ? [asEn(sets[0])] : sets[0].ss.slice()) : [];
          if (ids0.length !== 1 || nums.length !== 1 || pts.length !== 1) err("command OFFSET: use (command \"OFFSET\" distance entity point-on-the-side)");
          if (!host.offsetAt) err("command OFFSET: this host cannot offset");
          const d0 = uv(nums[0]); if (!(d0 > 0)) err("command OFFSET: the distance must be greater than zero (got " + d0 + "); AutoCAD does not take a negative distance, the side comes from the point");
          host.offsetAt(ids0[0], d0, pts[0]); }
        else if (name === "LAYER") { const toks = rest.map(x => isStr(x) ? x.str : isNum(x) ? String(uv(x)) : err("command LAYER: unexpected argument")); if (!toks.length) err("command LAYER: use M, N, S, C, ON, OFF, F, T, LO or U followed by layer names");
          const OPS = { M: "M", MAKE: "M", N: "N", NEW: "N", S: "S", SET: "S", C: "C", COLOR: "C", COLOUR: "C", ON: "ON", OFF: "OFF", F: "F", FREEZE: "F", T: "T", THAW: "T", LO: "LO", LOCK: "LO", U: "U", UNLOCK: "U" }, COLN = { RED: 1, YELLOW: 2, GREEN: 3, CYAN: 4, BLUE: 5, MAGENTA: 6, WHITE: 7 };
          const lnames = t => String(t).split(",").map(x => x.trim()).filter(Boolean), have = n => !!host.layers()[n], expand = t => lnames(t).flatMap(n => n === "*" ? Object.keys(host.layers()) : [n]);
          let i = 0; while (i < toks.length) { const op = OPS[toks[i].replace(/^[_.]+/, "").toUpperCase()]; if (!op) err("command LAYER: unknown option " + toks[i] + " (use M, N, S, C, ON, OFF, F, T, LO, U)"); i++;
            if (op === "C") { if (i + 1 >= toks.length) err("command LAYER: C needs a colour (1 to 255 or a name) and a layer name"); const cs = toks[i++].toUpperCase(), cn = COLN[cs] || (/^\d+$/.test(cs) ? +cs : NaN); if (!(cn >= 1 && cn <= 255)) err("command LAYER: colour must be 1 to 255 or red, yellow, green, cyan, blue, magenta, white"); const cur0 = host.getLayer(); lnames(toks[i++]).forEach(n => { if (have(n)) host.layerSet(n, { color: cn }); else { host.layer(n, cn); host.setLayer(cur0); } }); }
            else { if (i >= toks.length) err("command LAYER: " + toks[i - 1] + " needs a layer name"); const t = toks[i++];
              if (op === "M") { const ns = lnames(t); if (ns.length !== 1) err("command LAYER: M takes one layer name"); host.layer(ns[0], undefined); }
              else if (op === "N") { const cur0 = host.getLayer(); lnames(t).forEach(n => { host.layer(n, undefined); }); host.setLayer(cur0); }
              else if (op === "S") { const ns = lnames(t); if (ns.length !== 1) err("command LAYER: S takes one layer name"); host.setLayer(ns[0]); }
              else { const P = { ON: { off: false }, OFF: { off: true }, F: { frz: true }, T: { frz: false }, LO: { lock: true }, U: { lock: false } }[op]; expand(t).forEach(n => { if (!have(n)) err("unknown layer: " + n); host.layerSet(n, P); }); } } } }
        else if (name === "AREA") { /* 0.31.305: (command "_.AREA" "_O" e "") and (command "_.AREA" p1 p2 ... "") */
          const objOpt = rest.some(x => isStr(x) && /^_?o(bject)?$/i.test(x.str));
          if (objOpt) { if (sets.length !== 1) err("command AREA: \"O\" needs one entity name"); const A = host.area ? host.area(asEn(sets[0])) : null; if (!A) err("command AREA: this entity has no area"); SVX.AREA = A[0]; SVX.PERIMETER = A[1]; }
          else { if (pts.length < 3) err("command AREA: give three points or \"O\" with one entity"); let s2 = 0, per = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; s2 += p[0] * q[1] - q[0] * p[1]; per += Math.hypot(q[0] - p[0], q[1] - p[1]); } SVX.AREA = Math.abs(s2) / 2; SVX.PERIMETER = per; } }
        else if (name === "SETVAR") { /* 0.31.309: (command "SETVAR" "CMDECHO" 0) - the corpus sets 15 variables this way and CMDECHO alone is most of the calls */
          if (rest.length !== 2 || strs.length !== 1) err("command SETVAR: use (command \"SETVAR\" \"name\" value)");
          B.SETVAR([strs[0], rest[1]]); }
        else if (name === "ZOOM") { if (strs.length === 1 && /^e(xtents)?$/i.test(String(strs[0]).replace(/^_+/, "")) && rest.length === 1) { if (host.zoomExtents) host.zoomExtents(); } else err("command ZOOM: only \"E\" (extents) is supported"); }
        else if (name === "REDRAW" || name === "REGEN") { }
        else if (name === "UNDO") { /* RC96: SCAF and other routines wrap their work in (command "_.UNDO" "_BEGIN"/"_END"); the app owns the undo stack, so the grouping tokens are accepted and ignored rather than failing the run */ }
        else err("command " + name + " is not supported by this LISP subset; supported: LINE CIRCLE ARC PLINE RECTANG TEXT ERASE MOVE COPY ROTATE SCALE MIRROR LAYER ZOOM(E) REDRAW REGEN; or use osacad-cmd with the app's typed command"); }
      return NIL; };
    /* 0.31.309: what (vlax-for sym coll ...) walks. Layers and blocks come from the drawing; the model space is the
       entity list. A collection we cannot enumerate says so instead of walking nothing. */
    const collItems = coll => {
      if (!Array.isArray(coll) || !isSym(coll[0]) || coll[0].s !== "OSACAD-COLL") err("vlax-for: the collection argument is not a collection (use vla-get-layers, vla-get-blocks or vla-get-modelspace)");
      const kind = coll[1] && isSym(coll[1]) ? coll[1].s : "";
      if (kind === "LAYERS") { const L = host.layers ? host.layers() : {}; return Object.keys(L).map(n => [sym("OSACAD-LAYER"), { str: n }]); }
      if (kind === "BLOCKS") { const B = host.blocks ? host.blocks() : null; if (!B) err("vlax-for: the blocks collection cannot be enumerated by this engine yet (no block accessor)"); return Object.keys(B).map(n => [sym("OSACAD-BLOCK"), { str: n }]); }
      if (kind === "MODELSPACE") { const l = host.list ? host.list() : []; return l.map(id => ename(id)); }
      err("vlax-for: unknown collection");
    };
    /* 0.31.309: vla-get-count on any collection the document model exposes. */
    def("osacad-collcount", a => { const coll = a[0]; if (!Array.isArray(coll) || !isSym(coll[0]) || coll[0].s !== "OSACAD-COLL") err("vla-get-count: the argument is not a collection"); const kind = coll[1] && isSym(coll[1]) ? coll[1].s : "";
      if (kind === "LAYERS") return (host.layers ? Object.keys(host.layers()) : []).length;
      if (kind === "BLOCKS") { const B = host.blocks ? host.blocks() : null; if (!B) err("vla-get-count: the blocks collection cannot be counted by this engine yet (no block accessor)"); return Object.keys(B).length; }
      if (kind === "MODELSPACE") return (host.list ? host.list() : []).length;
      err("vla-get-count: unknown collection"); });
    const ang = (c, p) => { let r = Math.atan2(p[1] - c[1], p[0] - c[0]) * 180 / Math.PI; if (r < 0) r += 360; return r; };
    /* 0.31.323 (audit F4): initget applies to the next input request only. A command that declared keywords and
       then threw left them in place, so the next command accepted keywords it never declared. The list is cleared
       when the command ends, whether it finished or threw; a command that declares its own still gets its own. */
    defg("command", function* (a) { try { const r = CMD0(a); if (++cmdN % 25 === 0) { const ans = yield { kind: "tick", n: cmdN }; if (ans && ans.cancel) err("Function cancelled"); } return r; }
      finally { ini = { bits: 0, kw: "" }; } });
    const arc3 = (p1, p2, p3) => { const ax = p1[0], ay = p1[1], bx = p2[0], by = p2[1], cx = p3[0], cy = p3[1]; const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by)); if (Math.abs(d) < 1e-12) err("command ARC: the three points are on one line"); const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d, uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d; const c = [ux, uy], r = Math.hypot(ax - ux, ay - uy);
      const cross = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); // > 0: counter-clockwise start -> end through the second point
      return cross > 0 ? { c, r, a0: ang(c, p1), a1: ang(c, p3) } : { c, r, a0: ang(c, p3), a1: ang(c, p1) }; };
    def("osacad-cmd", a => { if (!host.cmd) err("osacad-cmd: no host"); const line = String(S(a[0]) == null ? "" : S(a[0])).trim(); if (!line) err("osacad-cmd: an empty command"); const verb = line.split(/\s+/)[0].toUpperCase(); const allow = cmdAllow || (cmdAllow = hostCmds()); if (!allow.has(verb)) err("osacad-cmd: " + verb + " is not a command this app runs"); return host.cmd(line); });
    /* ----- running ----- */
    const catchable = e => e instanceof Error && !(e instanceof Fatal) && !(e instanceof RangeError);
    const finishErr = e => { if (e instanceof LErr || e instanceof Fatal) return e; if (e instanceof RangeError) return new Fatal("stopped: recursion too deep"); return e; };
    function* top(thunk) { try { return yield* thunk(); } catch (e0) { const e = finishErr(e0); if (catchable(e)) { const h = g.get("*ERROR*"); if (isFn(h)) { try { yield* call(h, [str(e.message)], 0); } catch (e2) { /* an error inside *error* is reported as the original error */ } } } throw e; } }
    /* 0.31.322 (audit F2): every 25th (command ...) yields a tick so a long run can hand control back to the
       screen. The synchronous driver threw "user input is not available here" at it, so the 25th command in any
       sync run aborted with a message describing something that was not happening, and the drawing was left
       incomplete. A tick is not input: it is answered here and the run continues. */
    function drive(gen) { let r = gen.next(); while (!r.done) {
      if (r.value && r.value.kind === "tick") { r = gen.next({ continue: true }); continue; }
      r = gen.throw(new LErr("user input is not available here (it works only while a command is running)")); } return r.value; }
    async function driveAsync(gen) { let r = gen.next(); while (!r.done) { let ans; if (r.value && r.value.kind === "tick") { /* RC57: a long run hands control back to the screen every 25 commands; the host may answer {cancel:true} */ try { ans = host.tick ? await host.tick(r.value) : await new Promise(z => setTimeout(z, 0)); } catch (e) { ans = { cancel: true }; } } else { try { ans = await host.ask(r.value); } catch (e) { ans = { cancel: true }; } } t0 = Date.now(); try { r = gen.next(ans); } catch (e) { throw finishErr(e); } } return r.value; }
    /* 0.31.323: every run is one undo group. runDepth keeps a nested run (a sync run started while another is
       open) from closing the outer group, and the finally closes it on the throwing path too. */
    let runDepth = 0;
    const beginRun = () => { runDepth++; if (runDepth === 1 && host.beginUndo) return host.beginUndo(); return false; };
    const endRun = opened => { runDepth--;
      /* 0.31.323 (audit F4): initget is for the next input request in this run. A run that threw before asking
         left its keywords behind for the next run, which then accepted keywords it never declared. */
      ini = { bits: 0, kw: "" };
      if (opened && host.endUndo) host.endUndo(); };
    /* 0.31.362 (audit F3): a command that fails leaves nothing behind. The run's own undo snapshot is put back
       before the error is reported, so a routine that drew two of its five walls and then died leaves the drawing
       as it was when the command started, and everything drawn before the command stays. `discard` is on for
       commands only: a load already rolls its own snapshot back (F6), and an eval from the command bar keeps the
       partial result so the person can see what their expression did before it threw. */
    const runSync = (thunk, discard) => { steps = 0; cmdN = 0; t0 = Date.now(); asyncMode = false; const op = beginRun();
      try { return drive(top(thunk)); } catch (e) { if (discard && op && host.rollbackUndo) host.rollbackUndo(); throw decorate(finishErr(e)); } finally { callStack = []; curForm = null; endRun(op); } };
    const asyncOf = (thunk, discard) => { steps = 0; cmdN = 0; t0 = Date.now(); tA = t0; asyncMode = true; const op = beginRun();
      return driveAsync(top(thunk)).catch(e => { if (discard && op && host.rollbackUndo) host.rollbackUndo(); throw decorate(finishErr(e)); }).finally(() => { asyncMode = false; callStack = []; curForm = null; endRun(op); }); };
    const loadThunk = src => function* () { const forms = read(src); for (const f of forms) yield* ev(f, 0); return NIL; };
    const info = (before) => ({ commands: Object.keys(cmds), added: Object.keys(cmds).filter(c => !before.includes(c)), output: out.splice(0) });
    try { runSync(loadThunk(COMPAT_SRC)); } catch (e) { /* a broken compat layer must never stop the engine from starting */ }
    return {
      /* 0.31.326 (audit F6): a load is all or nothing. The whole file is parsed before anything runs, so a syntax
         error defines nothing; and if execution throws part way, the commands this load already defined are removed
         again instead of leaving a silent partial load. The drawing changes a failed load made are undone by the
         run's own undo group, which closes on the throwing path. */
      load(src, name) {
        const before = Object.keys(cmds);
        let forms;
        const prevSrc = curSrc; curSrc = name ? String(name) : "";
        try { forms = read(src); } catch (e) { curSrc = prevSrc; throw decorate(e); }   // parse first: nothing runs on a syntax error
        try { runSync(function* () { for (const f of forms) yield* ev(f, 0); return NIL; }); }
        catch (e) { for (const k of Object.keys(cmds)) if (!before.includes(k)) delete cmds[k]; if (host.rollbackUndo) host.rollbackUndo(); curSrc = prevSrc; throw decorate(e); }
        curSrc = prevSrc;
        return info(before);
      },
      run(name) { const f = cmds[String(name).toUpperCase()]; if (!f) err("no LISP command named " + name); runSync(function* () { return yield* call(f, [], 0); }, true); return { output: out.splice(0) }; },
      runAsync(name) { cmdN = 0; ["DIMTXT", "DIMASZ", "DIMEXE", "DIMEXO", "DIMSCALE"].forEach(k => { delete SVX[k]; }); const f = cmds[String(name).toUpperCase()]; if (!f) return Promise.reject(new LErr("no LISP command named " + name)); return asyncOf(function* () { return yield* call(f, [], 0); }, true).then(() => ({ output: out.splice(0) }), e => { throw e; }); },
      eval(src) { let r = NIL; runSync(function* () { for (const f of read(src)) r = yield* ev(f, 0); return r; }); return fmt(r, true); },
      evalAsync(src) { let r = NIL; return asyncOf(function* () { for (const f of read(src)) r = yield* ev(f, 0); return r; }).then(() => fmt(r, true)); },
      commands: () => Object.keys(cmds), reset() { g.clear(); Object.keys(cmds).forEach(k => delete cmds[k]); ini = { bits: 0, kw: "" }; lastSS = null; }, steps: () => steps, setLimit: n => { LIM = n; } };
  }
  /* adapter between the interpreter and the app's drawing (CAD.Doc) */
  /* 0.31.255: one place that turns the drawing's DIMSTYLE into the values getvar answers. Codes: 3 DIMPOST, 40 DIMSCALE, 41 DIMASZ, 42 DIMEXO, 44 DIMEXE, 140 DIMTXT, 144 DIMLFAC, 147 DIMGAP, 271 DIMDEC. A style that is in the file but carries no DIMSCALE answers 1, which is what AutoCAD does; a DIMTXT of 0 or less answers nil so the routine falls back the way it always did. */
  function dimVarOf(d, n) {
    try {
      if (!d || typeof d.drawingDimStyle !== "function") return null;
      const s = d.drawingDimStyle(); if (!s) return null;
      if (n === "DIMTXT") return s.txt > 0 ? s.txt : null;
      if (n === "DIMSCALE") return s.scale > 0 ? s.scale : 1;
      if (n === "DIMASZ") return s.asz != null ? s.asz : null;
      if (n === "DIMEXO") return s.exo != null ? s.exo : null;
      if (n === "DIMEXE") return s.exe != null ? s.exe : null;
      if (n === "DIMGAP") return s.gap != null ? s.gap : null;
      if (n === "DIMLFAC") return s.lfac != null ? s.lfac : null;
      if (n === "DIMDEC") return s.dec != null ? s.dec : null;
      if (n === "DIMPOST") return s.post ? s.post : null;
      return null;
    } catch (e) { return null; }
  }
  function docHost(D, o) { o = o || {}; const dd = () => typeof D === "function" ? D() : D;
    /* RC182 (Osama's item 7): when the run was limited to chosen layers, this host sees and changes nothing else. */
    const LSET = () => { try { const a = window.__lispLayerAllow; return a && a.size ? a : null; } catch (e) { return null; } };
    /* a layer the program creates itself is allowed: the choice limits the layers that already exist */
    const LOK = nm => { const a = LSET(); if (!a) return true; const n = String(nm == null ? "0" : nm); if (a.has(n)) return true; /* 0.31.211: a layer the run itself creates is new, so it is allowed; only a layer that existed at the pick and was not ticked is blocked */ const base = (function () { try { return window.__lispLayerBase; } catch (e) { return null; } })(); return base ? !base.has(n) : !(n in dd().layers); }; const noLoad = f => (...a) => { if (o.loading && o.loading()) throw new Error("drawing while loading a file is not allowed: put it inside (defun c:NAME () ...)"); return f(...a); };
    const clone = e => JSON.parse(JSON.stringify(e));
    /* RC108 (his item 7): a LISP write follows the layer rules he set. A layer that does not exist is created, an off or
       frozen layer refuses the write with a message that says which layer, and a locked layer takes new objects the way
       AutoCAD does: creating is allowed, changing an existing object on it is still refused by the drawing's lock wrapper. */
    const layResolve = nm => { const d = dd(), n = String(nm == null ? "" : nm).trim() || "0", L = d.layers[n];
      if (!L) { d.layers[n] = { color: 7 }; return n; }
      if (L.off) throw new Error("layer is off: " + n);
      if (L.frz || L.frozen) throw new Error("layer is frozen: " + n);
      return n; };
    const withUnlock = f => { const d = dd(), was = d._layUnlock; d._layUnlock = true; try { return f(d); } finally { d._layUnlock = was; } };
    const layCmd = s => { layResolve(dd().cur || "0"); return withUnlock(d2 => d2.cmd(s)); };
    return { commands: () => (dd() && dd().commands ? dd().commands() : null), getdir: () => (o.getdir ? o.getdir() : null), findfile: nm => (o.findfile ? o.findfile(nm) : null), loadFile: o.loadFile ? ((nm, from) => o.loadFile(nm, from)) : undefined, directoryFiles: (p, m) => (o.directoryFiles ? o.directoryFiles(p, m) : null), getfiled: (title, nm, ext, flag) => (String(nm || "drawing") + (ext ? "." + ext : "")), line: noLoad((a, b) => dd().line(a, b)), circle: noLoad((c, r) => dd().circle(c, r)), pline: noLoad((p, c) => dd().pline(p, c)), text: noLoad((p, h, s) => dd().text(p, h, s)), arc: noLoad((c, r, a0, a1) => dd().arc(c, r, a0, a1)), cmd: noLoad(s => layCmd(s)),
      erase: noLoad(ids => dd().erase((ids || []).filter(id => { const e = dd().ents.find(x => x.id === id); return !e || LOK(e.layer || "0"); }))), move: noLoad((ids, dx, dy, cp) => dd().move(ids, dx, dy, cp)), rotate: noLoad((ids, b, d, cp) => dd().rotate(ids, b, d, cp)), scale: noLoad((ids, b, k) => dd().scale(ids, b, k)), mirror: noLoad((ids, p1, p2, cp) => dd().mirror(ids, p1, p2, cp)),
      list: () => dd().ents.filter(e => LOK(e.layer || "0")).map(e => e.id), get: id => { const e = dd().ents.find(x => x.id === id); if (!e || !LOK(e.layer || "0")) return null; return clone(e); },
      set: noLoad((id, props) => { const e = dd().ents.find(x => x.id === id); if (!e) throw new Error("no entity " + id); if (!LOK(e.layer || "0")) throw new Error("layer is not chosen for this run: " + (e.layer || "0")); if (props && props.layer && !LOK(props.layer)) throw new Error("layer is not chosen for this run: " + props.layer); if (props.layer) props.layer = layResolve(props.layer); const n = Object.assign(clone(e), props); if (props.bul === undefined && "bul" in props) delete n.bul; dd().push(); Object.assign(e, n, { id: e.id }); if (n.bul === undefined) delete e.bul; }),
      make: noLoad(p => { if (p.layer && !LOK(p.layer)) throw new Error("layer is not chosen for this run: " + p.layer); if (p.layer) p.layer = layResolve(p.layer); return withUnlock(() => { let id; if (p.t === "LINE") id = dd().line(p.a, p.b); else if (p.t === "CIRCLE") id = dd().circle(p.c, p.r); else if (p.t === "ARC") id = dd().arc(p.c, p.r, p.a0, p.a1); else if (p.t === "TEXT") { id = dd().text(p.p, p.h, p.s); if (p.rot) dd().get(id).rot = p.rot; } else if (p.t === "PLINE") { id = dd().pline(p.pts, p.closed); if (p.bul) dd().get(id).bul = p.bul; } else throw new Error("entmake: unsupported type"); const e = dd().get(id); if (p.layer) e.layer = p.layer; if (p.col != null) e.col = p.col; return id; }); }),
      /* 0.31.305: the drawing already knows the area, the bounding box and how to explode a block or a polyline;
         the engine asks it instead of re-deriving geometry the app has. */
      area: id => { try { const a = dd().areaOf(id); return a && a.length && isFinite(a[0]) ? a : null; } catch (e) { return null; } },
      bbox: id => { try { const e = dd().get(id); if (!e) return null; const b = dd().bbox(e); return b && b.length === 4 && isFinite(b[0]) ? b : null; } catch (e) { return null; } },
      explode: id => { try { return dd().explode(id) || []; } catch (e) { throw new Error(String((e && e.message) || e)); } },
      insert: noLoad((name, p, sc, rot) => { try { return dd().insert(name, p, sc, rot); } catch (e) { throw new Error(String((e && e.message) || e)); } }),
      join: noLoad((ids, tol) => { try { return dd().join(ids, tol); } catch (e) { throw new Error(String((e && e.message) || e)); } }),
      closePoly: noLoad(id => { try { return dd().closePoly(id); } catch (e) { throw new Error(String((e && e.message) || e)); } }),
      offsetAt: noLoad((id, d, pt) => { try { return dd().offsetAt(id, d, pt); } catch (e) { throw new Error(String((e && e.message) || e)); } }),
      raw: id => dd().get(id),
      layers: () => dd().layers, getLayer: () => dd().cur, setLayer: noLoad(n => { dd().cur = layResolve(n); }), layer: noLoad((n, c) => dd().layer(n, c)), layerColor: noLoad((n, c) => dd().layer(n, c)),
      layerOff: ln => (LSET() && !LOK(ln)) || !!(dd().layers[ln] && (dd().layers[ln].off || dd().layers[ln].frz)), dimVar: n => dimVarOf(dd(), n), /* 0.31.323 (audit F3): one undo group per run, opened before the first change and closed even when the run
         throws. The drawing keeps a single snapshot for the whole run (push() honours _hold), so a 5000-object run
         does not copy the drawing per entity, and after an async run that threw there is still one group to undo. */
      beginUndo: () => { try { const d = dd(); d.push(); d._hold = true; return true; } catch (e) { return false; } },
      endUndo: () => { try { dd()._hold = false; } catch (e) { if (typeof __sw === "function") __sw(e); } },
      /* a failed load rolls the drawing back to the snapshot its own run took, so a file that throws half way
         through does not leave geometry behind either (audit F6) */
      rollbackUndo: () => { try { const d = dd(); d._hold = false; if (d.undoS && d.undoS.length) { d.restore(d.undoS.pop()); return true; } } catch (e) { if (typeof __sw === "function") __sw(e); } return false; },
      hold: b => { dd()._hold = !!b; }, tick: o.tick, implied: o.implied, getOsmode: o.getOsmode, setOsmode: o.setOsmode, getInsunits: () => { const d = dd(); return Number.isInteger(d.insunits) ? d.insunits : 0; }, setInsunits: v => { dd().insunits = v; }, dimAligned: noLoad((a, b, off, ov) => dd().dimAligned(a, b, off, ov)), layerSet: noLoad((n, o2) => dd().layerSet(n, o2)), zoomExtents: o.zoomExtents, ask: o.ask, print: o.print, alert: o.alert }; }
  return { create, read, fmt, docHost, LErr, Fatal, internals: { wcmatch, kwMatch, rtos, angtos } };
})();
if (typeof module !== "undefined") module.exports = LISP;
