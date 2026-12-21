/* OSACAD — the AI writes a DESCRIPTION, never a DXF. The app builds the geometry.

   Why: a hand-written DXF fails on one bad byte and the file will not open, and the failure looks like our bug.
   A description is validated before anything is drawn, so a bad answer costs a sentence, not a drawing.

   THE SHAPE OF IT (schema plan/1):
     { "osacad":"plan/1", "unit":"mm|cm|m",
       "rooms":[{"name":"","x":0,"y":0,"w":0,"h":0}],
       "walls":[{"a":[0,0],"b":[0,0],"t":0}],
       "openings":[{"wall":0,"at":0,"w":0,"kind":"door|window"}],
       "hatch":[{"room":0,"spacing":0,"angle":45}] }
   Nothing else. An unknown key is a rejection, not something to ignore quietly — a field we drop silently is a
   number the user thinks he has and does not.

   THE VALIDATOR IS THE GATE. The briefing teaches the model to pass it; it never replaces it. Every rejection is
   one Arabic sentence that names the field and the reason, and nothing is drawn.

   THE REVEAL IS THE REAL GEOMETRY. The whole entity list is built before the first batch is shown, so an interrupt
   leaves a complete, correct drawing, never a half one that measures short. */
(function () {
  "use strict";
  var SCHEMA = "plan/1";
  var MAX_ROOMS = 60, MAX_WALLS = 400, MAX_OPENINGS = 600, MAX_ENTS = 20000;

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function isPt(p) { return Array.isArray(p) && p.length === 2 && isNum(p[0]) && isNum(p[1]); }
  function arr(v) { return Array.isArray(v) ? v : null; }

  /* returns {ok, errors:[Arabic], counts} — never throws */
  function validate(o) {
    var E = [], C = { rooms: 0, walls: 0, openings: 0 };
    if (!o || typeof o !== "object" || Array.isArray(o)) return { ok: false, errors: ["الرد مش وصف: لازم يكون JSON واحد يبدأ بـ {osacad}."], counts: C };
    if (o.osacad !== SCHEMA) return { ok: false, errors: ["الوصف مش بصيغة " + SCHEMA + " (لقيته: " + JSON.stringify(o.osacad || null) + ")."], counts: C };
    var allowed = { osacad: 1, unit: 1, rooms: 1, walls: 1, openings: 1, hatch: 1 };
    var extra = Object.keys(o).filter(function (k) { return !allowed[k]; });
    if (extra.length) E.push("الوصف فيه حقول مش معروفة: " + extra.join(", ") + ". المسموح: osacad, unit, rooms, walls, openings, hatch.");
    if (["mm", "cm", "m"].indexOf(o.unit) < 0) E.push("الوحدة «" + String(o.unit) + "» مش معروفة. المسموح: mm أو cm أو m.");

    var rooms = o.rooms === undefined ? [] : arr(o.rooms);
    if (!rooms) E.push("rooms لازم تكون قائمة.");
    else {
      C.rooms = rooms.length;
      if (rooms.length > MAX_ROOMS) E.push("عدد الغرف " + rooms.length + " أكبر من الحد " + MAX_ROOMS + ".");
      rooms.forEach(function (r, i) {
        var n = "غرفة " + (i + 1);
        if (!r || typeof r !== "object") { E.push(n + ": مش وصف غرفة."); return; }
        /* a missing room name is not a danger: it takes the standard default «غرفة N» rather than failing the plan */
        if (r.name !== undefined && r.name !== null && typeof r.name !== "string") E.push(n + ": الاسم لازم يكون نص.");
        else if (typeof r.name === "string" && r.name.length > 40) E.push(n + ": الاسم أطول من 40 حرف.");
        if (!isNum(r.x) || !isNum(r.y)) E.push(n + ": x وy لازم أرقام.");
        if (!isNum(r.w) || !isNum(r.h)) E.push(n + ": العرض والارتفاع لازم أرقام.");
        else if (r.w <= 0 || r.h <= 0) E.push(n + ": العرض والارتفاع لازم أكبر من صفر (لقيت " + r.w + " و" + r.h + ").");
        else if (r.w > 500000 || r.h > 500000) E.push(n + ": المقاس كبير بشكل مش معقول (" + r.w + " × " + r.h + ").");
      });
    }

    var walls = o.walls === undefined ? [] : arr(o.walls);
    if (!walls) E.push("walls لازم تكون قائمة.");
    else {
      C.walls = walls.length;
      if (walls.length > MAX_WALLS) E.push("عدد الحوائط " + walls.length + " أكبر من الحد " + MAX_WALLS + ".");
      walls.forEach(function (w, i) {
        var n = "حايط " + (i + 1);
        if (!w || typeof w !== "object") { E.push(n + ": مش وصف حايط."); return; }
        if (!isPt(w.a) || !isPt(w.b)) { E.push(n + ": a وb لازم يكونوا نقطتين [x, y]."); return; }
        var dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1], len = Math.sqrt(dx * dx + dy * dy);
        if (!(len > 0.001)) E.push(n + ": طوله صفر (نقطة البداية والنهاية واحد).");
        if (!isNum(w.t) || w.t <= 0) E.push(n + ": السُمك لازم رقم أكبر من صفر.");
        else if (w.t > 5000) E.push(n + ": السُمك " + w.t + " كبير بشكل مش معقول.");
      });
    }

    var ops = o.openings === undefined ? [] : arr(o.openings);
    if (!ops) E.push("openings لازم تكون قائمة.");
    else {
      C.openings = ops.length;
      if (ops.length > MAX_OPENINGS) E.push("عدد الفتحات " + ops.length + " أكبر من الحد " + MAX_OPENINGS + ".");
      ops.forEach(function (p, i) {
        var n = "فتحة " + (i + 1);
        if (!p || typeof p !== "object") { E.push(n + ": مش وصف فتحة."); return; }
        if (!Number.isInteger(p.wall) || p.wall < 0 || !walls || p.wall >= walls.length) { E.push(n + ": بتشاور على حايط مش موجود (wall = " + String(p.wall) + ")."); return; }
        var w = walls[p.wall]; if (!isPt(w.a) || !isPt(w.b)) return;
        var L = Math.sqrt(Math.pow(w.b[0] - w.a[0], 2) + Math.pow(w.b[1] - w.a[1], 2));
        if (!isNum(p.at) || p.at < 0) E.push(n + ": بدايتها (at) لازم رقم مش سالب.");
        if (!isNum(p.w) || p.w <= 0) E.push(n + ": عرضها لازم أكبر من صفر.");
        else if (p.at + p.w > L + 1e-6) E.push(n + ": بتخرج بره الحايط (تبدأ " + p.at + " وعرضها " + p.w + " والحايط طوله " + Math.round(L * 1000) / 1000 + ").");
        if (p.kind !== "door" && p.kind !== "window") E.push(n + ": النوع لازم door أو window (لقيت «" + String(p.kind) + "»).");
      });
    }

    var hs = o.hatch === undefined ? [] : arr(o.hatch);
    /* a top-level const is not a window property, so the hatch engine is found by name; and if it is not there the
       plan is refused instead of drawing a room the user thinks is hatched */
    var HENG = null; try { HENG = (typeof HATCH !== "undefined" && HATCH && HATCH.fill) ? HATCH : null; } catch (e) { HENG = null; }
    if (hs && hs.length && !HENG) E.push("التهشير مش متاح في النسخة دي، فمتطلبهوش.");
    if (!hs) E.push("hatch لازم تكون قائمة.");
    else {
      C.hatch = hs.length;
      hs.forEach(function (h, i) {
        var n = "تهشير " + (i + 1);
        if (!h || typeof h !== "object") { E.push(n + ": مش وصف تهشير."); return; }
        if (!Number.isInteger(h.room) || h.room < 0 || !rooms || h.room >= rooms.length) { E.push(n + ": بيشاور على غرفة مش موجودة (room = " + String(h.room) + ")."); return; }
        if (h.spacing !== undefined && (!isNum(h.spacing) || h.spacing <= 0)) E.push(n + ": المسافة بين الخطوط لازم رقم أكبر من صفر.");
        if (h.angle !== undefined && !isNum(h.angle)) E.push(n + ": الزاوية لازم رقم بالدرجات.");
      });
    }

    var est = C.walls * 4 + C.openings * 2 + C.rooms * 2 + (C.hatch || 0) * 40;
    if (est > MAX_ENTS) E.push("الوصف كبير: تقريبًا " + est + " عنصر، والحد " + MAX_ENTS + ".");
    return { ok: E.length === 0, errors: E, counts: C };
  }

  function unitScale(u) { return u === "m" ? 1 : (u === "cm" ? 100 : 1000); } /* units per metre */
  function textH(u, w, h) { var s = unitScale(u); var m = Math.min(w, h) / 16; return Math.max(m, s * 0.12); }

  /* the geometry, built from the description. Returns {ents, stats} */
  function build(o) {
    /* the layers a plan draws on exist with a readable colour, or the labels come out dark grey on a dark canvas */
    try {
      var L = { "A-WALL": 7, "A-ROOM": 7, "A-ANNO-TEXT": 7, "A-DOOR": 7, "A-HATCH": 8 };
      for (var k in L) if (Object.prototype.hasOwnProperty.call(L, k) && !doc.layers[k]) doc.layers[k] = { color: L[k] };
    } catch (e) { if (typeof __sw === "function") __sw(e); }
    var out = [], U = o.unit, walls = o.walls || [], rooms = o.rooms || [], ops = o.openings || [], hatchErr = [];
    var HENG = null; try { HENG = (typeof HATCH !== "undefined" && HATCH && HATCH.fill) ? HATCH : null; } catch (e) { HENG = null; }
    function add(e) { out.push(e); }
    function perp(dx, dy, t) { var L = Math.sqrt(dx * dx + dy * dy) || 1; return [-dy / L * t / 2, dx / L * t / 2]; }
    walls.forEach(function (w) {
      var a = w.a, b = w.b, dx = b[0] - a[0], dy = b[1] - a[1], p = perp(dx, dy, w.t);
      add({ t: "LINE", layer: "A-WALL", a: [a[0] + p[0], a[1] + p[1]], b: [b[0] + p[0], b[1] + p[1]] });
      add({ t: "LINE", layer: "A-WALL", a: [a[0] - p[0], a[1] - p[1]], b: [b[0] - p[0], b[1] - p[1]] });
      add({ t: "LINE", layer: "A-WALL", a: [a[0] + p[0], a[1] + p[1]], b: [a[0] - p[0], a[1] - p[1]] });
      add({ t: "LINE", layer: "A-WALL", a: [b[0] + p[0], b[1] + p[1]], b: [b[0] - p[0], b[1] - p[1]] });
    });
    ops.forEach(function (p) {
      var w = walls[p.wall]; if (!w) return;
      var a = w.a, b = w.b, dx = b[0] - a[0], dy = b[1] - a[1], L = Math.sqrt(dx * dx + dy * dy) || 1, ux = dx / L, uy = dy / L;
      var pp = perp(dx, dy, w.t);
      [[p.at, "door"], [p.at + p.w, "window"]].forEach(function (q) {
        var x = a[0] + ux * q[0], y = a[1] + uy * q[0];
        add({ t: "LINE", layer: "A-DOOR", a: [x + pp[0], y + pp[1]], b: [x - pp[0], y - pp[1]] });
      });
    });
    rooms.forEach(function (r) {
      var x = r.x, y = r.y, w = r.w, h = r.h;
      add({ t: "PLINE", layer: "A-ROOM", closed: true, pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] });
      var nm = (typeof r.name === "string" && r.name.trim()) ? r.name.trim() : ("غرفة " + (rooms.indexOf(r) + 1));
      add({ t: "TEXT", layer: "A-ANNO-TEXT", col: 7, p: [x + w / 2, y + h / 2], h: textH(U, w, h), s: nm });
    });
    (o.hatch || []).forEach(function (h) {
      var r = rooms[h.room]; if (!r) return;
      var poly = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
      var spec = {
        loops: [poly],
        /* a default that reads as lines at any zoom: one line per twentieth of the room. A spacing the user or the
           model gives is honoured exactly — this default only fills the blank. */
        spacing: isNum(h.spacing) && h.spacing > 0 ? h.spacing : Math.min(r.w, r.h) / 20,
        angle: isNum(h.angle) ? h.angle : 45,
        origin: [r.x, r.y],
        maxSegs: 2000
      };
      var res = null;
      try { res = HENG ? HENG.fill(spec) : null; } catch (e) { res = null; }
      if (res && res.segs) res.segs.forEach(function (sg) { add({ t: "LINE", layer: "A-HATCH", a: sg[0], b: sg[1] }); });
      else { hatchErr.push("تهشير " + (h.room + 1) + ": " + ((res && res.errors) ? res.errors.join("; ") : "المحرك مش موجود")); }
    });
    return { ents: out, stats: { walls: walls.length, rooms: rooms.length, openings: ops.length, hatch: (o.hatch || []).length, hatchErrors: hatchErr, entities: out.length } };
  }

  /* reveal: the entity list is complete before the first batch, so an interrupt ends complete, never short */
  var revealState = { running: false, cancel: false };
  function reveal(ents, opts) {
    opts = opts || {};
    var per = opts.per || 25, i = 0, st = revealState;
    st.running = true; st.cancel = false;
    return new Promise(function (resolve) {
      function step() {
        if (st.cancel) {
          for (; i < ents.length; i++) { try { doc.add(ents[i]); } catch (e) { if (typeof __sw === "function") __sw(e); } }
          try { draw(); } catch (e) { if (typeof __sw === "function") __sw(e); }
          st.running = false;
          resolve({ ok: true, added: ents.length, cancelled: true });
          return;
        }
        var end = Math.min(ents.length, i + per);
        for (; i < end; i++) { try { doc.add(ents[i]); } catch (e) { if (typeof __sw === "function") __sw(e); } }
        try { draw(); } catch (e) { if (typeof __sw === "function") __sw(e); }
        if (i >= ents.length) { st.running = false; resolve({ ok: true, added: ents.length, cancelled: false }); return; }
        try { (window.requestAnimationFrame || setTimeout)(step); } catch (e) { setTimeout(step, 16); }
      }
      step();
    });
  }
  function stopReveal() { revealState.cancel = true; }

  /* the model's reply: two lines of talk, then the description. Split without trusting the fence. */
  function splitReply(txt) {
    var t = String(txt || "");
    var i = t.indexOf("{"), j = t.lastIndexOf("}");
    if (i < 0 || j <= i) return { talk: t.trim(), json: null };
    var raw = t.slice(i, j + 1);
    var obj = null; try { obj = JSON.parse(raw); } catch (e) { obj = null; }
    return { talk: t.slice(0, i).trim(), json: obj, raw: raw };
  }

  window.AiPlan = {
    SCHEMA: SCHEMA, validate: validate, build: build, reveal: reveal, stopReveal: stopReveal, splitReply: splitReply
  };
})();
