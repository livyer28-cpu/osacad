/* Plan to AutoLISP generator. Pure logic, no DOM, no network. Input: a short text description. Output: a .lsp that draws the plan with entmake. */
const PLANGEN = (() => {
  const EPS = 1e-6, r6 = v => Math.round(v * 1e6) / 1e6;
  const AR = "\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669";
  const norm = s => String(s).replace(/[\u0660-\u0669]/g, c => String(AR.indexOf(c))).replace(/\u066B/g, ".").replace(/\u066C/g, "");
  const UNITS = { m: { id: 6, area: 1 }, cm: { id: 5, area: 1e-4 }, mm: { id: 4, area: 1e-6 } };
  /* 0.31.278 (the parent's rule): an Arabic unit name is an input, not a different unit. The alias map lives in
     formwork.js (FORMWORK.normUnit) and is used here so there is ONE list, not a second copy that drifts. In the
     page FORMWORK is global; a standalone node run requires it. */
  const FORM = (typeof FORMWORK !== "undefined" && FORMWORK && FORMWORK.normUnit) ? FORMWORK
    : (typeof require === "function" ? (() => { try { return require("./formwork.js"); } catch (e) { return null; } })() : null);
  const unitOf = u => { const raw = String(u == null ? "" : u).trim(); const n = FORM && FORM.normUnit ? FORM.normUnit(raw) : null; return n || raw.toLowerCase(); };
  const SIDES = ["S", "N", "E", "W"];
  /* heights for the IFC model. NOT in the plan unless given: the defaults below are ASSUMED metres (scaled to the plan units) and are labelled assumed in the file. */
  const HKEYS = ["wall", "door", "window", "sill", "slab"], HDEF_M = { wall: 3.0, door: 2.1, window: 1.2, sill: 0.9, slab: 0.2 }, HSCALE = { m: 1, cm: 100, mm: 1000 };
  function tokens(line) { const out = []; const re = /"([^"]*)"|(\S+)/g; let m; while ((m = re.exec(line))) out.push(m[1] !== undefined ? m[1] : m[2]); return out; }
  const numOf = s => { const t = norm(s).trim(); return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(t) ? parseFloat(t) : NaN; };
  function parse(text, setup) {
    const errors = [], warnings = [], cfg = { units: null, wall: null, text: null, dims: true, title: "", hgt: {} }, rooms = [], openings = [];
    const E = (n, m) => errors.push("line " + n + ": " + m), W = (n, m) => warnings.push("line " + n + ": " + m);
    String(text).split(/\r?\n/).forEach((raw, i) => {
      const n = i + 1; const line = raw.replace(/[#;].*$/, "").trim(); if (!line) return; const tk = tokens(line); const kw = tk[0].toLowerCase(), a = tk.slice(1);
      if (kw === "units") { const u = unitOf(a[0]); if (!UNITS[u]) E(n, "units must be m, cm or mm (or م / سم / مم)"); else cfg.units = u; }
      else if (kw === "wall" || kw === "text") { const v = numOf(a[0]); if (!(v > 0)) E(n, kw + " needs a number above 0"); else cfg[kw] = v; }
      else if (kw === "dims") { const v = (a[0] || "").toLowerCase(); if (v !== "on" && v !== "off") E(n, "dims must be on or off"); else cfg.dims = v === "on"; }
      else if (kw === "title") { cfg.title = a.join(" "); }
      else if (kw === "height") { const k = (a[0] || "").toLowerCase(), v = numOf(a[1]); if (!HKEYS.includes(k)) E(n, "height needs one of: " + HKEYS.join(", ") + " and a number (height wall 3)"); else if (!(v > 0)) E(n, "height " + k + " needs a number above 0"); else cfg.hgt[k] = v; }
      else if (kw === "room") {
        if (a.length !== 5) return E(n, "room needs: name x y width depth");
        const v = a.slice(1).map(numOf); if (v.some(isNaN)) return E(n, "room x, y, width, depth must be numbers");
        if (!(v[2] > 0 && v[3] > 0)) return E(n, "room width and depth must be above 0");
        if (rooms.some(r => r.name.toLowerCase() === a[0].toLowerCase())) return E(n, "room name " + a[0] + " is used twice");
        rooms.push({ name: a[0], x: v[0], y: v[1], w: v[2], d: v[3], line: n });
      }
      else if (kw === "door" || kw === "window") {
        if (a.length < 4) return E(n, kw + " needs: room side offset width" + (kw === "door" ? " [in|out] [start|end]" : ""));
        const side = a[1].toUpperCase(); if (!SIDES.includes(side)) return E(n, "side must be S, N, E or W");
        const off = numOf(a[2]), wd = numOf(a[3]); if (isNaN(off) || !(wd > 0) || off < 0) return E(n, "offset must be 0 or more and width above 0");
        const o = { kind: kw, room: a[0], side, off, wd, swing: "in", hinge: "start", line: n, swingDefault: true };
        for (const x of a.slice(4)) { const y = x.toLowerCase(); if (kw === "door" && (y === "in" || y === "out")) { o.swing = y; o.swingDefault = false; } else if (kw === "door" && (y === "start" || y === "end")) { o.hinge = y; o.swingDefault = false; } else return E(n, "unknown word " + x); }
        openings.push(o);
      }
      else E(n, "unknown keyword " + tk[0] + " (use units, wall, text, title, dims, height, room, door, window)");
    });
    /* RC72f: a value the text does not give comes from the drawing setup (or its 1:1000 default) and is marked assumed,
       so the sizes follow the drawing instead of a number typed once in the chat. */
    if (setup) { cfg.assumed = {}; if (!cfg.units && UNITS[setup.units]) { cfg.units = setup.units; cfg.assumed.units = 1; }
      if (!(cfg.text > 0) && setup.text > 0) { cfg.text = r6(setup.text); cfg.assumed.text = 1; }
      if (!(cfg.wall > 0) && setup.wall > 0) { cfg.wall = r6(setup.wall); cfg.assumed.wall = 1; } }
    if (!cfg.units) errors.push("missing: units m|cm|mm"); if (!(cfg.wall > 0)) errors.push("missing: wall thickness (wall 0.20)"); if (!(cfg.text > 0)) errors.push("missing: text height (text 0.25)");
    if (!rooms.length) errors.push("missing: at least one room");
    const byName = {}; rooms.forEach(r => byName[r.name.toLowerCase()] = r);
    for (const o of openings) {
      const r = byName[o.room.toLowerCase()]; if (!r) { errors.push("line " + o.line + ": " + o.kind + " names a room that does not exist: " + o.room); continue; }
      o.r = r; const len = (o.side === "S" || o.side === "N") ? r.w : r.d;
      if (o.off + o.wd > len + EPS) errors.push("line " + o.line + ": " + o.kind + " ends at " + r6(o.off + o.wd) + " but side " + o.side + " of " + r.name + " is only " + len + " long");
    }
    for (let i = 0; i < openings.length; i++) for (let j = i + 1; j < openings.length; j++) { const p = openings[i], q = openings[j]; if (p.r && q.r && p.r === q.r && p.side === q.side && p.off < q.off + q.wd - EPS && q.off < p.off + p.wd - EPS) errors.push("lines " + p.line + " and " + q.line + ": two openings overlap on side " + p.side + " of " + p.r.name); }
    const t = cfg.wall || 0;
    for (let i = 0; i < rooms.length; i++) for (let j = 0; j < rooms.length; j++) if (i !== j) { const a = rooms[i], b = rooms[j];
      if (i < j && a.x < b.x + b.w - EPS && b.x < a.x + a.w - EPS && a.y < b.y + b.d - EPS && b.y < a.y + a.d - EPS) errors.push("rooms " + a.name + " and " + b.name + " overlap (room size is the clear inside size, start the next room at x + width + wall)");
      else if (t > 0 && a.x - t < b.x + b.w - EPS && b.x < a.x + a.w + t - EPS && a.y - t < b.y + b.d - EPS && b.y < a.y + a.d + t - EPS && !(a.x < b.x + b.w - EPS && b.x < a.x + a.w - EPS && a.y < b.y + b.d - EPS && b.y < a.y + a.d - EPS)) {
        const ox = Math.min(a.x + a.w + t, b.x + b.w) - Math.max(a.x - t, b.x), oy = Math.min(a.y + a.d + t, b.y + b.d) - Math.max(a.y - t, b.y);
        if (ox > EPS && oy > EPS && i < j) warnings.push("the wall of " + a.name + " is cut into by " + b.name + " (gap between the two rooms is less than the wall thickness " + t + ")"); } }
    if (/[^\x00-\x7f]/.test(rooms.map(r => r.name).join("") + cfg.title)) warnings.push("Arabic or non-English names are written as Unicode codes; AutoCAD plain TEXT may show them unjoined or in reverse order (not tested in AutoCAD). Use English names if the order matters.");
    if (cfg.units) { cfg.h = {}; cfg.hAssumed = {}; for (const k of HKEYS) { if (cfg.hgt[k] > 0) cfg.h[k] = cfg.hgt[k]; else { cfg.h[k] = r6(HDEF_M[k] * HSCALE[cfg.units]); cfg.hAssumed[k] = true; } }
      if (cfg.h.door > cfg.h.wall + EPS) errors.push("heights: door height " + cfg.h.door + " is above wall height " + cfg.h.wall + (cfg.hAssumed.door ? " (door height is the ASSUMED value; give it with: height door N)" : ""));
      if (cfg.h.sill + cfg.h.window > cfg.h.wall + EPS) errors.push("heights: window top " + r6(cfg.h.sill + cfg.h.window) + " is above wall height " + cfg.h.wall + (cfg.hAssumed.sill || cfg.hAssumed.window ? " (sill or window height is an ASSUMED value; give them with: height sill N, height window N)" : "")); }
    return { errors, warnings, cfg, rooms, openings };
  }
  /* merge collinear axis-aligned segments; items: {o:'h'|'v', c, a, b} (o h: y=c, x from a to b) */
  function merge(segs) { const g = new Map(); for (const s of segs) { const k = s.o + ":" + r6(s.c); if (!g.has(k)) g.set(k, []); g.get(k).push([Math.min(s.a, s.b), Math.max(s.a, s.b)]); } const out = [];
    for (const [k, iv] of g) { iv.sort((p, q) => p[0] - q[0]); const o = k[0], c = parseFloat(k.slice(2)); let cur = null; for (const v of iv) { if (cur && v[0] <= cur[1] + EPS) cur[1] = Math.max(cur[1], v[1]); else { if (cur) out.push({ o, c, a: cur[0], b: cur[1] }); cur = v.slice(); } } if (cur) out.push({ o, c, a: cur[0], b: cur[1] }); } return out; }
  function cut(segs, o, c0, c1, a, b) { const out = []; for (const s of segs) { if (s.o === o && s.c >= c0 - EPS && s.c <= c1 + EPS && s.a < b - EPS && s.b > a + EPS) { if (s.a < a - EPS) out.push({ o: s.o, c: s.c, a: s.a, b: a }); if (s.b > b + EPS) out.push({ o: s.o, c: s.c, a: b, b: s.b }); } else out.push(s); } return out; }
  /* entity list: {t:'LINE',l,p:[x,y],q:[x,y]} {t:'ARC',l,c,r,a0,a1 (deg)} {t:'TEXT',l,p,h,s,ang} */
  function build(P) {
    const { cfg, rooms, openings } = P, t = cfg.wall, th = cfg.text, ents = []; let segs = []; const warnings = [];
    for (const r of rooms) { const x0 = r.x, y0 = r.y, x1 = r.x + r.w, y1 = r.y + r.d;
      for (const k of [0, t]) { segs.push({ o: "h", c: y0 - k, a: x0 - k, b: x1 + k }, { o: "h", c: y1 + k, a: x0 - k, b: x1 + k }, { o: "v", c: x0 - k, a: y0 - k, b: y1 + k }, { o: "v", c: x1 + k, a: y0 - k, b: y1 + k }); } }
    segs = merge(segs); const extra = []; const ln = (l, x1, y1, x2, y2) => extra.push({ t: "LINE", l, p: [x1, y1], q: [x2, y2] });
    for (const o of openings) { const r = o.r, x0 = r.x, y0 = r.y, x1 = r.x + r.w, y1 = r.y + r.d; let ori, c0, c1, a, b, base, u, nn;
      if (o.side === "S") { ori = "h"; c0 = y0 - t; c1 = y0; a = x0 + o.off; b = a + o.wd; base = [x0, y0]; u = [1, 0]; nn = [0, 1]; }
      else if (o.side === "N") { ori = "h"; c0 = y1; c1 = y1 + t; a = x0 + o.off; b = a + o.wd; base = [x0, y1]; u = [1, 0]; nn = [0, -1]; }
      else if (o.side === "W") { ori = "v"; c0 = x0 - t; c1 = x0; a = y0 + o.off; b = a + o.wd; base = [x0, y0]; u = [0, 1]; nn = [1, 0]; }
      else { ori = "v"; c0 = x1; c1 = x1 + t; a = y0 + o.off; b = a + o.wd; base = [x1, y0]; u = [0, 1]; nn = [-1, 0]; }
      segs = cut(segs, ori, c0, c1, a, b);
      const P2 = (alongV, acrossV) => [base[0] + u[0] * alongV + nn[0] * acrossV, base[1] + u[1] * alongV + nn[1] * acrossV]; // across: + inward, - outward (0 = inner face)
      for (const s of [o.off, o.off + o.wd]) { const p = P2(s, 0), q = P2(s, -t); ln("A-WALL", p[0], p[1], q[0], q[1]); }
      if (o.kind === "window") { for (const k of [0, -t / 2, -t]) { const p = P2(o.off, k), q = P2(o.off + o.wd, k); ln("A-WIND", p[0], p[1], q[0], q[1]); } }
      else { const face = o.swing === "in" ? 0 : -t, sn = o.swing === "in" ? 1 : -1, st = o.hinge === "start"; const H = P2(st ? o.off : o.off + o.wd, face), C = P2(st ? o.off + o.wd : o.off, face), O = [H[0] + nn[0] * sn * o.wd, H[1] + nn[1] * sn * o.wd];
        ln("A-DOOR", H[0], H[1], O[0], O[1]); const deg = v => ((Math.atan2(v[1], v[0]) * 180 / Math.PI) % 360 + 360) % 360; const aC = deg([C[0] - H[0], C[1] - H[1]]), aO = deg([O[0] - H[0], O[1] - H[1]]); const d = ((aO - aC) % 360 + 360) % 360;
        extra.push({ t: "ARC", l: "A-DOOR", c: H, r: o.wd, a0: Math.abs(d - 90) < 1 ? aC : aO, a1: Math.abs(d - 90) < 1 ? aO : aC }); } }
    for (const s of segs) ents.push(s.o === "h" ? { t: "LINE", l: "A-WALL", p: [s.a, s.c], q: [s.b, s.c] } : { t: "LINE", l: "A-WALL", p: [s.c, s.a], q: [s.c, s.b] });
    ents.push(...extra); const f = UNITS[cfg.units].area;
    /* RC72f: room labels are measured and placed so they fit. A block that does not fit shrinks down to a floor,
       then moves out above the room, and a collision pass lifts it clear of any label already placed. */
    const twid = (s2, h2) => String(s2).length * h2 * 0.55, hitB = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
    const boxes = [];
    for (const r of rooms) {
      const nm = r.name.replace(/_/g, " "), sz = fmt(r.w) + " x " + fmt(r.d) + " " + cfg.units, ar = (r.w * r.d * f).toFixed(2) + " m2";
      const bw = h2 => Math.max(twid(nm, h2), twid(sz, h2 * 0.8), twid(ar, h2 * 0.8));
      let th2 = th, bx = null;
      for (let it = 0; it < 7; it++) { const w2 = bw(th2), h2 = th2 * 2.7; if (w2 <= r.w * 0.88 && h2 <= r.d * 0.8) { bx = [r.x + r.w / 2 - w2 / 2, r.y + r.d / 2 - h2 / 2, r.x + r.w / 2 + w2 / 2, r.y + r.d / 2 + h2 / 2]; break; } th2 = th2 * 0.82; }
      if (!bx) { th2 = th * 0.5; const w2 = bw(th2), h2 = th2 * 2.7; bx = [r.x + r.w / 2 - w2 / 2, r.y + r.d + th * 0.35, r.x + r.w / 2 + w2 / 2, r.y + r.d + th * 0.35 + h2]; }
      for (let k = 0; k < 8 && boxes.some(b2 => hitB(bx, b2)); k++) { const dy2 = (bx[3] - bx[1]) * 1.12; bx = [bx[0], bx[1] + dy2, bx[2], bx[3] + dy2]; }
      if (boxes.some(b2 => hitB(bx, b2))) { warnings.push("room " + nm + ": its label was dropped, there is no free place around the room"); continue; }
      boxes.push(bx);
      const cy2 = (bx[1] + bx[3]) / 2;
      ents.push({ t: "TEXT", l: "A-TEXT", p: [r.x + r.w / 2, cy2 + th2 * 0.95], h: th2, s: nm, ang: 0 },
        { t: "TEXT", l: "A-AREA", p: [r.x + r.w / 2, cy2 - th2 * 0.35], h: th2 * 0.8, s: sz, ang: 0 },
        { t: "TEXT", l: "A-AREA", p: [r.x + r.w / 2, cy2 - th2 * 1.45], h: th2 * 0.8, s: ar, ang: 0 });
      if (th2 < th * 0.999) warnings.push("room " + nm + ": the label text was made smaller to fit (" + fmt(th2) + " instead of " + fmt(th) + ")");
    }
    const X0 = Math.min(...rooms.map(r => r.x - t)), X1 = Math.max(...rooms.map(r => r.x + r.w + t)), Y0 = Math.min(...rooms.map(r => r.y - t)), Y1 = Math.max(...rooms.map(r => r.y + r.d + t));
    if (cfg.dims) { const tk = th * 0.5; let off = 4 * th;
      const dimY = o2 => Y0 - o2, dimX = o2 => X0 - o2;
      const hBox = o2 => { const y2 = dimY(o2), w2 = twid(fmt(X1 - X0), th); return [(X0 + X1) / 2 - w2 / 2, y2 + th * 0.4 - th * 0.5, (X0 + X1) / 2 + w2 / 2, y2 + th * 0.4 + th * 0.5]; };
      for (let k = 0; k < 5 && boxes.some(b2 => hitB(hBox(off), b2)); k++) off += th * 1.5;
      const y = dimY(off), x = dimX(off); boxes.push(hBox(off));
      ents.push({ t: "LINE", l: "A-DIM", p: [X0, y], q: [X1, y] }, { t: "LINE", l: "A-DIM", p: [X0, y - tk], q: [X0, y + tk] }, { t: "LINE", l: "A-DIM", p: [X1, y - tk], q: [X1, y + tk] }, { t: "TEXT", l: "A-DIM", p: [(X0 + X1) / 2, y + th * 0.4], h: th, s: fmt(X1 - X0), ang: 0 },
        { t: "LINE", l: "A-DIM", p: [x, Y0], q: [x, Y1] }, { t: "LINE", l: "A-DIM", p: [x - tk, Y0], q: [x + tk, Y0] }, { t: "LINE", l: "A-DIM", p: [x - tk, Y1], q: [x + tk, Y1] }, { t: "TEXT", l: "A-DIM", p: [x - th * 0.4, (Y0 + Y1) / 2], h: th, s: fmt(Y1 - Y0), ang: 90 }); }
    if (cfg.title) ents.push({ t: "TEXT", l: "A-TEXT", p: [(X0 + X1) / 2, Y1 + 3 * th], h: 2 * th, s: cfg.title, ang: 0 });
    return { ents, bbox: [X0, Y0, X1, Y1], warnings };
  }
  const fmt = v => { const s = (Math.round(v * 1000) / 1000).toString(); return s; };
  const LAYERS = [["A-WALL", 7], ["A-DOOR", 3], ["A-WIND", 5], ["A-TEXT", 2], ["A-AREA", 8], ["A-DIM", 1]];
  const num = v => { const s = r6(v).toFixed(6).replace(/0+$/, "").replace(/\.$/, ".0"); return s.indexOf(".") < 0 ? s + ".0" : s; };
  const lstr = s => '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[^\x20-\x7e]/g, c => "\\\\U+" + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")) + '"';
  const pt = p => "(list " + num(p[0]) + " " + num(p[1]) + " 0.0)";
  function toLisp(P, target, noAuto) {
    const B = build(P), used = new Set(B.ents.map(e => e.l)), L = [];
    L.push(";;; OSACAD plan to AutoLISP. Draws the plan below with entmake on its own layers. Not tested in AutoCAD by the maker.");
    L.push(";;; Units: " + P.cfg.units + ". Wall thickness " + P.cfg.wall + ". Text height " + P.cfg.text + ". Rooms: " + P.rooms.length + ". Openings: " + P.openings.length + ".");
    L.push(";;; Room sizes are CLEAR INSIDE sizes. Walls are drawn outside each room. Dimensions are plain lines and text, not associative dimensions.");
    L.push(target === "autocad" ? "(defun osa:ly (n c) (command \"_.LAYER\" \"_M\" n \"_C\" c n \"\"))" : "(defun osa:ly (n c) (command \"LAYER\" \"M\" n) (command \"LAYER\" \"C\" c n))")
    L.push("(defun osa:ln (l a b) (entmake (list '(0 . \"LINE\") (cons 8 l) (cons 10 a) (cons 11 b))))");
    L.push("(defun osa:ar (l c r a0 a1) (entmake (list '(0 . \"ARC\") (cons 8 l) (cons 10 c) (cons 40 r) (cons 50 (* a0 (/ pi 180.0))) (cons 51 (* a1 (/ pi 180.0))))))");
    L.push(target === "autocad" ? "(defun osa:tx (l p h s ang) (entmake (list '(0 . \"TEXT\") (cons 8 l) (cons 10 p) (cons 11 p) (cons 40 h) (cons 1 s) (cons 50 (* ang (/ pi 180.0))) '(72 . 1) '(73 . 2))))" : "(defun osa:tx (l p h s ang / a q n k) (setq n (strlen s) k 0) (while (setq k (vl-string-search \"\\\\U+\" s k)) (setq n (- n 6) k (+ k 3))) (setq a (* ang (/ pi 180.0)) q (polar (polar p (+ a pi) (* 0.3 h n)) (- a (/ pi 2.0)) (* 0.5 h))) (entmake (list '(0 . \"TEXT\") (cons 8 l) (cons 10 q) (cons 40 h) (cons 1 s) (cons 50 a))))")
    L.push("(defun c:OSAPLAN ()");
    L.push("  (setvar \"INSUNITS\" " + UNITS[P.cfg.units].id + ")");
    for (const [n, c] of LAYERS) if (used.has(n)) L.push("  (osa:ly \"" + n + "\" " + c + ")");
    for (const e of B.ents) { if (e.t === "LINE") L.push("  (osa:ln \"" + e.l + "\" " + pt(e.p) + " " + pt(e.q) + ")"); else if (e.t === "ARC") L.push("  (osa:ar \"" + e.l + "\" " + pt(e.c) + " " + num(e.r) + " " + num(e.a0) + " " + num(e.a1) + ")"); else L.push("  (osa:tx \"" + e.l + "\" " + pt(e.p) + " " + num(e.h) + " " + lstr(e.s) + " " + num(e.ang) + ")"); }
    L.push("  (setvar \"CLAYER\" \"0\")");
    L.push(target === "autocad" ? "  (command \"_.ZOOM\" \"_E\")" : "  (command \"ZOOM\" \"E\")");
    L.push("  (princ \"\\nOSAPLAN: drew " + B.ents.length + " objects.\")");
    L.push("  (princ))");
    if (!noAuto) L.push("(c:OSAPLAN)");
    return { lsp: L.join("\n") + "\n", ents: B.ents, bbox: B.bbox, warnings: B.warnings };
  }
  /* ---------- IFC4 export (walls, doors, windows, rooms, floor slab). Plain STEP text, no library. Heights come from cfg.h (given or ASSUMED). ---------- */
  const IFCPFX = { m: null, cm: ".CENTI.", mm: ".MILLI." };
  function ifcStr(v) { let out = "", buf = [], big = false; const flush = () => { if (buf.length) { out += (big ? "\\X4\\" : "\\X2\\") + buf.map(c => c.toString(16).toUpperCase().padStart(big ? 8 : 4, "0")).join("") + "\\X0\\"; buf = []; } };
    for (const ch of String(v)) { const c = ch.codePointAt(0); if (c < 32 || c === 127) continue; if (c >= 32 && c < 127) { flush(); out += ch === "'" ? "''" : ch === "\\" ? "\\\\" : ch; } else { const isBig = c > 0xFFFF; if (buf.length && isBig !== big) flush(); big = isBig; buf.push(c); } } flush(); return "'" + out + "'"; }
  const GCH = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$";
  function hash32(str, seed) { let h = (seed ^ 0x811c9dc5) >>> 0; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } h ^= h >>> 15; h = Math.imul(h, 2246822507) >>> 0; h ^= h >>> 13; return h >>> 0; }
  function ifcGuid(key) { let n = 0n; for (let k = 0; k < 4; k++) n = (n << 32n) | BigInt(hash32(key, 0x9e3779b9 * (k + 1) >>> 0)); let o = ""; for (let i = 0; i < 22; i++) { o = GCH[Number(n & 63n)] + o; n >>= 6n; } return o; }
  /* rectangles: cells of the coordinate grid that are wall (inside an outer room rectangle, outside every clear room) or footprint; merged into few rectangles */
  function gridRects(P, kind) { const t = P.cfg.wall, rs = P.rooms; const xs = [...new Set(rs.flatMap(r => [r6(r.x - t), r6(r.x), r6(r.x + r.w), r6(r.x + r.w + t)]))].sort((a, b) => a - b), ys = [...new Set(rs.flatMap(r => [r6(r.y - t), r6(r.y), r6(r.y + r.d), r6(r.y + r.d + t)]))].sort((a, b) => a - b);
    const inside = (r, x, y, g) => x > r.x - g && x < r.x + r.w + g && y > r.y - g && y < r.y + r.d + g;
    const cell = (i, j) => { const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2; const inOuter = rs.some(r => inside(r, cx, cy, t)); if (!inOuter) return false; return kind === "slab" ? true : !rs.some(r => inside(r, cx, cy, 0)); };
    const rows = []; for (let j = 0; j + 1 < ys.length; j++) { const runs = []; let cur = null; for (let i = 0; i + 1 < xs.length; i++) { if (cell(i, j)) { if (cur) cur[1] = xs[i + 1]; else cur = [xs[i], xs[i + 1]]; } else if (cur) { runs.push(cur); cur = null; } } if (cur) runs.push(cur); rows.push(runs); }
    const out = [], open = new Map(); for (let j = 0; j < rows.length; j++) { const seen = new Set(); for (const [a, b] of rows[j]) { const k = a + ":" + b; if (open.has(k) && open.get(k).y1 === ys[j]) { const o = open.get(k); o.y1 = ys[j + 1]; seen.add(k); } else { const o = { x0: a, x1: b, y0: ys[j], y1: ys[j + 1] }; open.set(k, o); out.push(o); seen.add(k); } } for (const k of [...open.keys()]) if (!seen.has(k)) open.delete(k); }
    return out; }
  function openingBox(P, o) { const t = P.cfg.wall, r = o.r, x0 = r.x, y0 = r.y, x1 = r.x + r.w, y1 = r.y + r.d;
    if (o.side === "S") return { x0: x0 + o.off, x1: x0 + o.off + o.wd, y0: y0 - t, y1: y0 };
    if (o.side === "N") return { x0: x0 + o.off, x1: x0 + o.off + o.wd, y0: y1, y1: y1 + t };
    if (o.side === "W") return { x0: x0 - t, x1: x0, y0: y0 + o.off, y1: y0 + o.off + o.wd };
    return { x0: x1, x1: x1 + t, y0: y0 + o.off, y1: y0 + o.off + o.wd }; }
  function toIfc(P, opts) { opts = opts || {}; const cfg = P.cfg, H = cfg.h, t = cfg.wall, u = cfg.units;
    const seedKey = JSON.stringify([cfg.units, cfg.wall, P.rooms.map(r => [r.name, r.x, r.y, r.w, r.d]), P.openings.map(o => [o.kind, o.room, o.side, o.off, o.wd])]);
    const lines = []; let nid = 0; const E = s => { lines.push("#" + (++nid) + "=" + s + ";"); return "#" + nid; };
    const R = v => num(v), pt3 = (x, y, z) => E("IFCCARTESIANPOINT((" + R(x) + "," + R(y) + "," + R(z) + "))"), pt2 = (x, y) => E("IFCCARTESIANPOINT((" + R(x) + "," + R(y) + "))");
    let gk = 0; const G = tag => "'" + ifcGuid(seedKey + "|" + tag + "|" + (gk++)) + "'";
    const ST = x => ifcStr(x), lst = a => "(" + a.join(",") + ")";
    const unitsL = [E("IFCSIUNIT(*,.LENGTHUNIT.," + (IFCPFX[u] || "$") + ",.METRE.)"), E("IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)"), E("IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)"), E("IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)")];
    const ua = E("IFCUNITASSIGNMENT(" + lst(unitsL) + ")");
    const o3 = pt3(0, 0, 0), dz = E("IFCDIRECTION((0.,0.,1.))"), dx = E("IFCDIRECTION((1.,0.,0.))"), ax = E("IFCAXIS2PLACEMENT3D(" + o3 + "," + dz + "," + dx + ")");
    const ctx = E("IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05," + ax + ",$)"), body = E("IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*," + ctx + ",$,.MODEL_VIEW.,$)");
    const asum = HKEYS.filter(k => cfg.hAssumed[k]);
    const proj = E("IFCPROJECT(" + G("project") + ",$," + ST(cfg.title || "OSACAD plan") + "," + ST("Made by OSACAD Plan chat. Plan units: " + u + ". Heights " + (asum.length ? "ASSUMED (not given by the user): " + asum.join(", ") : "all given by the user") + ".") + ",$,$,$," + lst([ctx]) + "," + ua + ")");
    const lp = (rel) => E("IFCLOCALPLACEMENT(" + (rel || "$") + "," + ax + ")");
    const sitePl = lp(), site = E("IFCSITE(" + G("site") + ",$,'Site',$,$," + sitePl + ",$,$,.ELEMENT.,$,$,$,$,$)");
    const bPl = lp(sitePl), bld = E("IFCBUILDING(" + G("building") + ",$,'Building',$,$," + bPl + ",$,$,.ELEMENT.,$,$,$)");
    const sPl = lp(bPl), sto = E("IFCBUILDINGSTOREY(" + G("storey") + ",$,'Level 0',$,$," + sPl + ",$,$,.ELEMENT.,0.)");
    E("IFCRELAGGREGATES(" + G("agg1") + ",$,$,$," + proj + "," + lst([site]) + ")"); E("IFCRELAGGREGATES(" + G("agg2") + ",$,$,$," + site + "," + lst([bld]) + ")"); E("IFCRELAGGREGATES(" + G("agg3") + ",$,$,$," + bld + "," + lst([sto]) + ")");
    const ePl = lp(sPl);
    const solid = (x0, x1, y0, y1, z0, z1) => { const prof = E("IFCRECTANGLEPROFILEDEF(.AREA.,$," + E("IFCAXIS2PLACEMENT2D(" + pt2((x0 + x1) / 2, (y0 + y1) / 2) + ",$)") + "," + R(x1 - x0) + "," + R(y1 - y0) + ")"); return E("IFCEXTRUDEDAREASOLID(" + prof + "," + E("IFCAXIS2PLACEMENT3D(" + pt3(0, 0, z0) + ",$,$)") + "," + dz + "," + R(z1 - z0) + ")"); };
    const shape = items => E("IFCPRODUCTDEFINITIONSHAPE($,$," + lst([E("IFCSHAPEREPRESENTATION(" + body + ",'Body','SweptSolid'," + lst(items) + ")")]) + ")");
    const walls = gridRects(P, "wall"), slabR = gridRects(P, "slab"), contained = [], wallIds = [];
    walls.forEach((w, i) => { const id = E("IFCWALL(" + G("wall" + i) + ",$," + ST("Wall " + (i + 1)) + ",$,$," + ePl + "," + shape([solid(w.x0, w.x1, w.y0, w.y1, 0, H.wall)]) + ",$,.STANDARD.)"); wallIds.push(id); contained.push(id); });
    const slab = E("IFCSLAB(" + G("slab") + ",$,'Floor slab',$,$," + ePl + "," + shape(slabR.map(w => solid(w.x0, w.x1, w.y0, w.y1, -H.slab, 0))) + ",$,.FLOOR.)"); contained.push(slab);
    let nOpen = 0, nDoor = 0, nWin = 0; const ovl = (a, b) => { const dxx = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), dyy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0); return dxx > EPS && dyy > EPS ? { x0: Math.max(a.x0, b.x0), x1: Math.min(a.x1, b.x1), y0: Math.max(a.y0, b.y0), y1: Math.min(a.y1, b.y1), area: dxx * dyy } : null; };
    P.openings.forEach((o, k) => { const bx = openingBox(P, o), isDoor = o.kind === "door", z0 = isDoor ? 0 : H.sill, z1 = isDoor ? H.door : H.sill + H.window; let best = null;
      const fill = E((isDoor ? "IFCDOOR(" : "IFCWINDOW(") + G("fill" + k) + ",$," + ST((isDoor ? "Door " : "Window ") + o.room + " " + o.side + " " + (k + 1)) + ",$,$," + ePl + "," + shape([solid(bx.x0, bx.x1, bx.y0, bx.y1, z0, z1)]) + ",$," + R(z1 - z0) + "," + R(o.wd) + (isDoor ? ",.DOOR.,.NOTDEFINED.,$)" : ",.WINDOW.,.NOTDEFINED.,$)")); contained.push(fill); if (isDoor) nDoor++; else nWin++;
      walls.forEach((w, wi) => { const c = ovl(bx, w); if (!c) return; const op = E("IFCOPENINGELEMENT(" + G("open" + k + "_" + wi) + ",$," + ST("Opening " + (k + 1)) + ",$,$," + ePl + "," + shape([solid(c.x0, c.x1, c.y0, c.y1, z0, z1)]) + ",$,.OPENING.)"); nOpen++;
        E("IFCRELVOIDSELEMENT(" + G("void" + k + "_" + wi) + ",$,$,$," + wallIds[wi] + "," + op + ")"); if (!best || c.area > best.area) best = { op, area: c.area }; });
      if (best) E("IFCRELFILLSELEMENT(" + G("fills" + k) + ",$,$,$," + best.op + "," + fill + ")"); });
    const spaces = []; const f = UNITS[u].area;
    P.rooms.forEach((r, i) => { const nm = r.name.replace(/_/g, " "); const sp = E("IFCSPACE(" + G("space" + i) + ",$," + ST(nm) + ",$,$," + ePl + "," + shape([solid(r.x, r.x + r.w, r.y, r.y + r.d, 0, H.wall)]) + "," + ST(nm) + ",.ELEMENT.,.INTERNAL.,$)"); spaces.push(sp);
      const q = E("IFCELEMENTQUANTITY(" + G("qto" + i) + ",$,'BaseQuantities',$,$," + lst([E("IFCQUANTITYAREA('NetFloorArea',$,$," + R(r.w * r.d * f) + ",$)")]) + ")"); E("IFCRELDEFINESBYPROPERTIES(" + G("qrel" + i) + ",$,$,$," + lst([sp]) + "," + q + ")"); });
    E("IFCRELAGGREGATES(" + G("agg4") + ",$,$,$," + sto + "," + lst(spaces) + ")");
    E("IFCRELCONTAINEDINSPATIALSTRUCTURE(" + G("contain") + ",$,$,$," + lst(contained) + "," + sto + ")");
    const props = []; for (const k of HKEYS) { props.push(E("IFCPROPERTYSINGLEVALUE(" + ST(k + "_height_" + u) + ",$,IFCREAL(" + R(H[k]) + "),$)")); props.push(E("IFCPROPERTYSINGLEVALUE(" + ST(k + "_source") + ",$,IFCLABEL(" + ST(cfg.hAssumed[k] ? "ASSUMED" : "given") + "),$)")); }
    const ps = E("IFCPROPERTYSET(" + G("pset") + ",$,'OSACAD_Heights',$," + lst(props) + ")"); E("IFCRELDEFINESBYPROPERTIES(" + G("psrel") + ",$,$,$," + lst([sto]) + "," + ps + ")");
    const head = "ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');\nFILE_NAME('plan.ifc'," + ST(opts.date || "2000-01-01T00:00:00") + ",(''),(''),'OSACAD','OSACAD','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n";
    return { ifc: head + lines.join("\n") + "\nENDSEC;\nEND-ISO-10303-21;\n", stats: { walls: walls.length, wallRects: walls, slabRects: slabR, openings: nOpen, doors: nDoor, windows: nWin, spaces: P.rooms.length, entities: nid, assumed: asum } }; }
  const EXAMPLE = "# Example. Lines starting with # are comments. Change the numbers to your project.\nunits m\nwall 0.20\ntext 0.25\ntitle Example flat\n# room name x y width depth  (width/depth = clear inside size)\nroom Living 0 0 5 4\nroom Kitchen 5.2 0 3 4\nroom Bed_1 0 4.2 4 3.5\nroom Bath 4.2 4.2 2 3.5\n# door room side offset width [in|out] [start|end]\ndoor Living S 0.6 1.0\ndoor Kitchen W 1.5 0.9 in end\ndoor Bed_1 S 1.0 0.9\ndoor Bath S 0.5 0.8\n# window room side offset width\nwindow Living W 1.5 1.5\nwindow Kitchen E 1.0 1.2\nwindow Bed_1 W 1.2 1.5\n";
  return { parse, build, toLisp, toIfc, gridRects, openingBox, ifcGuid, EXAMPLE, UNITS, HKEYS };
})();
if (typeof module !== "undefined") module.exports = PLANGEN;
