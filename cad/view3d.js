/* OSACAD 3D view (view3d.js) - the user's own plan raised into a solid model.
 *
 * Reads the drawing, never writes it: closed wall footprints on a WALL layer become wall runs;
 * the gaps between them that carry a door leaf or window glazing become openings with a lintel
 * above and a sill under a window. Nothing is invented: a gap with neither stays open.
 * Renders with hand-written WebGL (no library, no network). Camera: drag = orbit, pinch = zoom,
 * two fingers = pan. OSA3D.open(doc) shows it; OSA3D.attach() puts the button in the dock.
 *
 * Units are the drawing's (OSACAD draws in metres); heights are metres too.
 */
(function (root) {
  "use strict";
  var OSA3D = {};
  /* The page declares `say` as a top-level const, which is NOT a property of window: `window.say` was undefined in the app,
     so an empty drawing made the 3D command do nothing, in silence. Read it in the same scope; keep window.say for the
     node tests that load this file alone. */
  function sayIt(m) { try { if (typeof say === "function") { say(m); return; } } catch (e) { if (typeof __sw === "function") __sw(e); } if (typeof window !== "undefined" && window.say) window.say(m); }
  /* 0.31.527 (main, 20/12): a thickness is meaningless without the drawing's unit, so the unit is read at the door and
     the drawing is converted into metres once. A wall is a band on a wall layer that is 5 cm to 60 cm thick: a single
     leaf is about 10, a structural or double-leaf wall 25-30, a cavity wall or a column face up to 60. Under 5 cm is a
     hatch gap or a line; over 60 cm is a hatch outline, a slab or site content, not a wall. A file that states a unit
     its own geometry contradicts is caught here rather than believed. */
  var TMIN = 0.05, TMAX = 0.60;                        // metres: a plausible wall thickness
  var TOL = 0.03;      // metres: walls this close on one line are the same run
  var BAND = 0.08;     // metres: how far off a wall face a door leaf / glazing may sit
  var UNIT = 1, UNIT_CODE = 0, UNIT_ASSUMED = true, UNIT_MSG = "";
  var UM = { 1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1, 7: 1000, 10: 0.9144, 14: 0.1 };
  var UAR = { 1: "بوصة", 2: "قدم", 4: "مم", 5: "سم", 6: "م", 7: "كم", 10: "ياردة", 14: "دسم" };
  var UEN = { 1: "inch", 2: "ft", 4: "mm", 5: "cm", 6: "m", 7: "km", 10: "yd", 14: "dm" };
  function curDoc() { try { if (typeof doc !== "undefined" && doc) return doc; } catch (e) {} try { return (root && root.doc) || null; } catch (e) { return null; } }
  function extentUnits(d, ents) {
    /* 0.31.527 (his sheet, measured): doc.extents includes the entities that sit far away - his file has 163 of them, and
       they stretched the extent to 684,000 units, which made a drawing whose own dimensions read 1.7 and 2.0 metres look
       consistent with millimetres. The unit is judged on the bulk of the geometry instead. */
    try { var be = d && d.bulkExtents ? d.bulkExtents(true) : null; var bx = be && be.box ? be.box : null;
      if (bx && isFinite(bx[0]) && isFinite(bx[2])) return [Math.abs(bx[2] - bx[0]), Math.abs(bx[3] - bx[1])]; } catch (e0) {}
    try { var ex = d && d.extents ? d.extents(true) : null; if (ex && isFinite(ex[0]) && isFinite(ex[2])) return [Math.abs(ex[2] - ex[0]), Math.abs(ex[3] - ex[1])]; } catch (e) {}
    /* A percentile span, not min/max: a handful of stray entities must not decide what unit the drawing is in. */
    var xs = [], ys = [], n = (ents || []).length, step = Math.max(1, Math.floor(n / 4000));
    for (var i = 0; i < n; i += step) {
      var e = ents[i]; if (!e) continue;
      var ps = [];
      if (e.a) ps.push(e.a); if (e.b) ps.push(e.b); if (e.pts) ps = ps.concat(e.pts); if (e.c) ps.push(e.c);
      for (var j = 0; j < ps.length; j++) { var q = ps[j]; if (q && isFinite(q[0]) && isFinite(q[1])) { xs.push(q[0]); ys.push(q[1]); } }
    }
    if (!xs.length) return null;
    xs.sort(function (a, b) { return a - b; }); ys.sort(function (a, b) { return a - b; });
    var lo = Math.floor(xs.length * 0.05), hi = Math.ceil(xs.length * 0.95) - 1;
    return [xs[hi] - xs[lo], ys[hi] - ys[lo]];
  }
  function unitName(code, en) { return (en ? UEN : UAR)[code] || ("code " + code); }
  function fmtM(v) { return String(Math.round(v * 100) / 100); }
  /* The one decision both the 3D view and the takeoff use, so the screen and the sheet never disagree about the unit. */
  function unitOf(d, ents) {
    d = d || curDoc();
    var code = (d && Number.isInteger(d.insunits)) ? d.insunits : 0, scale = UM[code] || 0;
    var ex = extentUnits(d, ents), out = { scale: 1, code: code, assumed: true, msg: "" };
    if (scale && ex) {
      var m = Math.max(ex[0], ex[1]) * scale;
      if (m >= 1 && m <= 1000) { out.scale = scale; out.assumed = false; return out; }   /* the file's unit fits its drawing */
      out.msg = "الوحدة في الملف بتخالف الرسمة: الملف بيقول " + unitName(code, false) + " والمسقط " + fmtM(m) + " م، فحسبت بالمتر.";
      return out;
    }
    out.msg = "الوحدة مش مكتوبة في الملف، حسبت بالمتر.";
    return out;
  }
  function setUnit(ents) { var u = unitOf(curDoc(), ents || (curDoc() && curDoc().ents) || null); UNIT = u.scale; UNIT_CODE = u.code; UNIT_ASSUMED = u.assumed; UNIT_MSG = u.msg; return u; }
  function tolU() { return TOL / UNIT; }
  function bandU() { return BAND / UNIT; }
  function isWallBand(t) { var m = t * UNIT; return m >= TMIN && m <= TMAX; }

  /* ---------------------------------------------------------------- language */
  var L = {
    ar: { inside: "جوّه", title: "عرض ثلاثي الأبعاد", iso: "مجسم", top: "من أعلى", fit: "ملاءمة", roof: "سقف", height: "ارتفاع الدور (م)", floor: "الدور", all: "كل الأدوار", hint: "اسحب للف والدوران · قرصة بإصبعين للزوم والتحريك", none: "العرض ثلاثي الأبعاد: مفيش حوائط اتعرّفت في الرسمة. الحيطة تكون مستطيل مقفول أو خطين متوازيين، على أي لاير.", walls: "حائط", openings: "فتحة", close: "إغلاق", notb: "الرسمة دي مش مخطط مبنى (حوائط موقع/شيت بايل): مفيش أبواب ولا شبابيك واللايرات كلها حوائط موقع أو هاتش. مش هرسم حيطة من غير مبنى." },
    en: { inside: "Inside", title: "3D view", iso: "3D", top: "Top", fit: "Fit", roof: "Roof", height: "Storey height (m)", floor: "Storey", all: "All storeys", hint: "Drag to orbit · pinch to zoom · two fingers to pan", none: "3D view: no walls found in the drawing. A wall is a closed rectangle or two parallel lines, on any layer.", walls: "walls", openings: "openings", close: "Close", notb: "This drawing is not a building plan (site walls / sheet piles): it has no door or window layers and every wall layer is site work or hatch. Nothing is raised from it." },
    fr: { title: "Vue 3D", iso: "3D", top: "Dessus", fit: "Ajuster", roof: "Toit", height: "Hauteur d'etage (m)", floor: "Etage", all: "Tous les etages", hint: "Glissez pour tourner · pincez pour zoomer · deux doigts pour deplacer", none: "Vue 3D : aucun mur trouve dans le dessin. Un mur est un rectangle ferme ou deux lignes paralleles, sur n'importe quel calque.", walls: "murs", openings: "ouvertures", close: "Fermer", notb: "Ce dessin n'est pas un plan de batiment (murs de site / palplanches) : aucune couche de portes ou de fenetres. Rien n'est construit." }
  };
  function lang() { var g = (typeof window !== "undefined" && window.LANG) || "ar"; return L[g] || L.ar; }

  /* ---------------------------------------------------------------- extraction */
  // A closed polyline on a WALL layer is a wall footprint: centre, direction, length, thickness.
  function rectOf(pts) {
    var n = pts.length, best = 0, bl = -1, i;
    for (i = 0; i < n; i++) {
      var p = pts[i], q = pts[(i + 1) % n];
      var l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (l > bl) { bl = l; best = i; }
    }
    var a = pts[best], b = pts[(best + 1) % n];
    var dx = b[0] - a[0], dy = b[1] - a[1], len0 = Math.hypot(dx, dy);
    if (!(len0 > 1e-9)) return null;
    var ux = dx / len0, uy = dy / len0;
    if (ux < -1e-9 || (Math.abs(ux) <= 1e-9 && uy < 0)) { ux = -ux; uy = -uy; }  // one direction per line
    var nx = -uy, ny = ux, s0 = 1e9, s1 = -1e9, o0 = 1e9, o1 = -1e9;
    for (i = 0; i < n; i++) {
      var s = pts[i][0] * ux + pts[i][1] * uy, o = pts[i][0] * nx + pts[i][1] * ny;
      if (s < s0) s0 = s; if (s > s1) s1 = s;
      if (o < o0) o0 = o; if (o > o1) o1 = o;
    }
    var len = s1 - s0, t = o1 - o0;
    if (!(len > 1e-6) || !(t > 1e-6) || len < t) return null;   /* the thickness test is in metres, below */
    return { dir: [ux, uy], off: (o0 + o1) / 2, s0: s0, s1: s1, len: len, t: t, pts: pts };
  }
  function layerKind(l) {
    l = String(l || "").toUpperCase();
    /* 0.31.527 (his sheet): a layer that came in through a block carries the block's name in front of it -
       "00-FOH-BASEMENT FLOOR PLAN$0$A-DOR-FLR-15" - and the offices' own names are abbreviated: WAL, DOR, GLZ.
       Neither was read, so a basement full of doors and walls classified as a site drawing with no building in it. */
    var k = l.indexOf("$0$"); if (k >= 0) l = l.slice(k + 3);
    l = l.replace(/\|[^|]*$/, "");
    if (/(^|[-_ ])WAL(L)?([-_ ]|$)|WALL/.test(l)) return "wall";
    if (/DOOR|(^|[-_ ])DOR([-_ ]|$)/.test(l)) return "door";
    if (/GLAZ|(^|[-_ ])GLZ([-_ ]|$)|WIND|(^|[-_ ])WIN([-_ ]|$)/.test(l)) return "glaz";
    if (/STAIR|STEP/.test(l)) return "stair";   /* 0.31.463: the plan's own stair lines */
    return "";
  }
  function isRectPoly(pts) {
    if (pts.length !== 4) return false;
    for (var i = 0; i < 4; i++) {
      var a = pts[i], b = pts[(i + 1) % 4], c = pts[(i + 2) % 4];
      var v1 = [b[0] - a[0], b[1] - a[1]], v2 = [c[0] - b[0], c[1] - b[1]];
      var l1 = Math.hypot(v1[0], v1[1]), l2 = Math.hypot(v2[0], v2[1]);
      if (!(l1 > 1e-6) || !(l2 > 1e-6)) return false;
      if (Math.abs((v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2)) > 0.02) return false;   // ~90 degrees
    }
    return true;
  }
  /* 0.31.429 (his words: «لمن يقولى مفيش حيطة ايه ده»): the view only read walls whose layer name says WALL, so a drawing
     from any other office reported "no walls" while the walls were on screen. When no wall layer exists, the geometry is
     read instead: a closed four-point rectangle is a footprint, and two parallel lines a wall thickness apart with their
     ends aligned are the two faces of one wall. Read only; the drawing is never touched. */
  function fallbackWalls(ents) {
    /* 0.31.463 (his sdsd.dxf: a plan, a section and a detail on one sheet). When the sheet carries walls on layers that say
       WALL, those are the building and everything else on the sheet - a section, a footing detail, a schedule - is not.
       Without this the pairing below joined a plan wall to a detail line and the sheet came out as many storeys. */
    try {
      /* Only on a sheet that carries section/detail layers: there the WALL layers are the building and the rest is not.
         A plain plan drawing keeps every line it has, which is what the villa is measured against (36 walls). */
      var _sect = (ents || []).some(function (q) { return q && /^(S-|SECTION|DETAIL|DET-)/i.test(String(q.layer || "")); });
      if (_sect) {
        var _w = (ents || []).filter(function (q) { return q && /WALL/i.test(String(q.layer || "")); });
        if (_w.length >= 8) ents = _w;
      }
    } catch (e0) { if (typeof __sw === "function") __sw(e0); }
    var rects = [], polys = [], L = [], i, j, e, dx, dy, l, ux, uy;
    for (i = 0; i < (ents || []).length; i++) {
      e = ents[i]; if (!e || !e.t) continue;
      if (e.t === "PLINE" && e.closed && e.pts && e.pts.length === 4) {
        var r = rectOf(e.pts); if (r && isWallBand(r.t)) rects.push(r);
      } else if (e.t === "LINE" && e.a && e.b) {
        dx = e.b[0] - e.a[0]; dy = e.b[1] - e.a[1]; l = Math.hypot(dx, dy);
        if (!(l > 1e-6)) continue;
        ux = dx / l; uy = dy / l;
        if (ux < -1e-9 || (Math.abs(ux) <= 1e-9 && uy < 0)) { ux = -ux; uy = -uy; }
        var s0 = ux * e.a[0] + uy * e.a[1], s1 = ux * e.b[0] + uy * e.b[1];
        L.push({ ux: ux, uy: uy, ang: Math.atan2(uy, ux), off: -uy * e.a[0] + ux * e.a[1], s0: Math.min(s0, s1), s1: Math.max(s0, s1), len: l });
      }
    }
    L.sort(function (p, q) { return p.ang - q.ang || p.off - q.off; });
    for (i = 0; i < L.length; i++) {
      for (j = i + 1; j < L.length && L[j].ang - L[i].ang < 0.01; j++) {
        var A = L[i], B = L[j], t = Math.abs(B.off - A.off);
        if (!isWallBand(t)) continue;
        var lo = Math.max(A.s0, B.s0), hi = Math.min(A.s1, B.s1), ov = hi - lo;
        if (!(ov > Math.min(A.len, B.len) * 0.3)) continue;
        /* 0.31.527: the same invariant a closed footprint already carries - a band is at least as long as it is thick.
           Without it a pair of hatch lines 83 mm apart overlapping by 0.3 mm read as a wall (OT23: 2959 of them). */
        if (!(ov >= t)) continue;
        var tol = Math.max(ov * 0.02, 0.05);
        if (Math.abs(A.s0 - B.s0) > tol && Math.abs(A.s1 - B.s1) > tol) continue;   // a hatch or a dashed line, not two faces
        var nx = -A.uy, ny = A.ux, P4 = function (ss, oo) { return [A.ux * ss + nx * oo, A.uy * ss + ny * oo]; };
        rects.push({ dir: [A.ux, A.uy], off: (A.off + B.off) / 2, s0: lo, s1: hi, len: ov, t: t,
          pts: [P4(lo, A.off), P4(hi, A.off), P4(hi, B.off), P4(lo, B.off)] });
      }
    }
    return { rects: rects, polys: polys };
  }
  /* 0.31.527 (main, 20/12: "a drawing with no doors, no glazing and site walls is not a floor plan, and 4 bands and one
     wall is a worse answer than 'this file has no building in it'"). A site or sheet-pile drawing read as a building gives
     one confident wall and a takeoff for it. So the file is judged before anything is raised: a building has openings, and
     its wall layers are walls - not site walls, pile axes or wall hatching. */
  var SITERE = /SITE|PILE|HATCH|PATT|BOUND|PLOT|FENCE|RETAIN|TERM/;
  function notABuilding(ents, c) {
    try {
      var hasDoor = false, hasGlaz = false, names = {}, siteN = 0, wallN = 0;
      (ents || []).forEach(function (e) {
        var k = layerKind(e && e.layer);
        if (k === "door") hasDoor = true; else if (k === "glaz") hasGlaz = true;
        if (k === "wall") { var nm = String(e.layer || "").toUpperCase(); names[nm] = 1; wallN++; if (SITERE.test(nm)) siteN++; }
      });
      if (hasDoor || hasGlaz) return false;                       /* a building has doors and windows */
      var list = Object.keys(names);
      if (!list.length) return false;                             /* nothing to judge */
      if (!list.every(function (n) { return SITERE.test(n); })) return false;
      return { siteLayers: list, siteEntities: siteN, wallEntities: wallN, bands: (c && c.rects ? c.rects.length : 0) };
    } catch (e) { return false; }
  }
  /* 0.31.527 (his sheet, measured): 2489 block inserts carry a whole basement floor plan, and the canvas draws them -
     the screenshot of the app's own view shows rooms, fixtures and door swings from inside the block - while the
     extractor read model space only and saw none of it. The expansion uses the same function the canvas uses, so the
     screen and the extractor cannot disagree about what is on the sheet, and it resolves layer 0 and byblock the way the
     block intends. Nested blocks are flattened by the same call, depth-capped there. */
  function expandInserts(ents) {
    var out = [], d = curDoc(), n = 0, CAP = 400000;
    (ents || []).forEach(function (e) {
      if (e && e.t === "INSERT") {
        var kids = null;
        try { kids = (typeof flatC === "function") ? flatC(e, d) : ((typeof flat === "function") ? flat(e, 0, d) : null); } catch (x) { kids = null; if (typeof __sw === "function") __sw(x); }
        if (kids && kids.length) { for (var i = 0; i < kids.length && n < CAP; i++) { out.push(kids[i]); n++; } return; }
      }
      out.push(e);
    });
    return out;
  }
  function collect(ents) {
    setUnit(ents);
    ents = expandInserts(ents);
    var rects = [], polys = [], doors = [], arcs = [], glaz = [], wins = [], stairs = [], i, e, k;
    for (i = 0; i < (ents || []).length; i++) {
      e = ents[i]; if (!e || !e.t) continue;
      k = layerKind(e.layer);
      var isWall = k === "wall" || !!e.wall;     // the WALL tool marks its run with e.wall and keeps the current layer
      if (isWall && e.t === "PLINE" && e.closed && e.pts && e.pts.length >= 4) {
        if (isRectPoly(e.pts)) { var r = rectOf(e.pts); if (r) rects.push(r); }
        else polys.push({ pts: e.pts });
      } else if (k === "door" && e.t === "LINE" && e.a && e.b) doors.push({ a: e.a, b: e.b });
      else if (k === "door" && e.t === "ARC" && e.c && isFinite(e.r)) arcs.push({ c: e.c, r: e.r, a0: e.a0 != null ? e.a0 : e.p0, a1: e.a1 != null ? e.a1 : e.p1 });
      else if (k === "glaz" && e.t === "LINE" && e.a && e.b) glaz.push({ a: e.a, b: e.b });
      else if (k === "glaz" && e.t === "PLINE" && e.closed && e.pts && e.pts.length >= 3) wins.push({ pts: e.pts });
      else if (k === "stair") { var _sp = e.pts ? e.pts : (e.a && e.b ? [e.a, e.b] : null); if (_sp && _sp.length >= 2) _sp.forEach(function (q) { stairs.push(q); }); }
    }
    if (!rects.length && !polys.length) { var fb = fallbackWalls(ents); rects = fb.rects; polys = fb.polys; }
    return { rects: rects, polys: polys, doors: doors, arcs: arcs, glaz: glaz, wins: wins, stairs: stairs, all: ents };
  }
  function edgesOf(P) {
    var out = [], i, n = P.length;
    for (i = 0; i < n; i++) {
      var a = P[i], b = P[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L > 1e-6) out.push({ a: a, b: b, dir: [(b[0] - a[0]) / L, (b[1] - a[1]) / L], len: L });
    }
    return out;
  }
  function segDist(p, a, b) {
    var dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
    var u = L2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2 : 0;
    u = Math.max(0, Math.min(1, u));
    return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy);
  }
  // A door leaf and its swing arc, or a window box, sitting on a hand-drawn wall polygon:
  // returns the openings as {c, dir, w, z0, z1, o1, o2} where o1/o2 are the two wall faces.
  function polyOpenings(poly, c, o) {
    var P = poly.pts, ed = edgesOf(P), ops = [], i, j;
    var faceOf = function (pt) {                       // the wall face nearest a point (the tap lands inside the band)
      var best = null, bd = 0.35;
      for (var k = 0; k < ed.length; k++) { var dd = segDist(pt, ed[k].a, ed[k].b); if (dd < bd) { bd = dd; best = ed[k]; } }
      return best;
    };
    var facesFor = function (c0, dir) {                // the two parallel edges either side of c0
      var nrm = [-dir[1], dir[0]], o1 = null, o2 = null;
      for (var k = 0; k < ed.length; k++) {
        var e2 = ed[k];
        if (Math.abs(e2.dir[0] * dir[1] - e2.dir[1] * dir[0]) > 0.02) continue;
        var u = (c0[0] - e2.a[0]) * e2.dir[0] + (c0[1] - e2.a[1]) * e2.dir[1];      // the opening must sit beside this edge
        if (u < 0 || u > e2.len) continue;
        var off = (e2.a[0] - c0[0]) * nrm[0] + (e2.a[1] - c0[1]) * nrm[1];
        if (Math.abs(off) < 0.02 || Math.abs(off) > 1.2) continue;
        if (off > 0) { if (o2 == null || off < o2) o2 = off; } else { if (o1 == null || off > o1) o1 = off; }
      }
      return [o1, o2];
    };
    // doors: leaf endpoint on a wall face, the arc gives the other jamb
    for (i = 0; i < c.doors.length; i++) {
      var d = c.doors[i], L = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]);
      if (!(L > 0.4 && L < 2.5)) continue;
      var hinge = null, tip = null, e0 = faceOf(d.a), e1 = faceOf(d.b);
      if (e0 && !e1) { hinge = d.a; tip = d.b; }
      else if (e1 && !e0) { hinge = d.b; tip = d.a; }
      if (!hinge) continue;
      var face = e0 || e1, dir = face.dir;
      var jamb = null;
      for (j = 0; j < c.arcs.length; j++) {
        var ar = c.arcs[j];
        if (Math.hypot(ar.c[0] - hinge[0], ar.c[1] - hinge[1]) > 0.03 || Math.abs(ar.r - L) > 0.03) continue;
        var cand = [[ar.c[0] + ar.r * Math.cos(ar.a0 * Math.PI / 180), ar.c[1] + ar.r * Math.sin(ar.a0 * Math.PI / 180)],
                    [ar.c[0] + ar.r * Math.cos(ar.a1 * Math.PI / 180), ar.c[1] + ar.r * Math.sin(ar.a1 * Math.PI / 180)]];
        for (var q = 0; q < 2; q++) {
          if (Math.hypot(cand[q][0] - tip[0], cand[q][1] - tip[1]) < 0.05) continue;
          if (segDist(cand[q], face.a, face.b) < 0.35) { jamb = cand[q]; break; }
        }
        if (jamb) break;
      }
      if (!jamb) continue;                              // no arc: the swing side is unknown, leave the wall solid
      var w = Math.hypot(jamb[0] - hinge[0], jamb[1] - hinge[1]);
      var mid = [(hinge[0] + jamb[0]) / 2, (hinge[1] + jamb[1]) / 2];
      var f = facesFor(mid, dir), t = (f[1] != null ? f[1] : 0.25) - (f[0] != null ? f[0] : 0);
      var nrm = [-dir[1], dir[0]];
      var ctr = [mid[0] + nrm[0] * t / 2, mid[1] + nrm[1] * t / 2];   // the hinge sits on one face: centre the hole in the wall
      ops.push({ c: ctr, dir: dir, w: w, z0: 0, z1: Math.min(o.doorH, o.height), o1: (f[0] != null ? f[0] : -0.125) - t / 2, o2: (f[1] != null ? f[1] : 0.125) - t / 2 });
    }
    // windows: the library draws a closed box on A-WIND inside the wall
    for (i = 0; i < c.wins.length; i++) {
      var W = c.wins[i].pts, bb = bboxOf(W);
      var cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2;
      if (!segDist([cx, cy], [bb[0], bb[1]], [bb[2], bb[1]]) || true) { /* keep going: the box may sit inside the polygon */ }
      var ww = bb[2] - bb[0], wh = bb[3] - bb[1];
      var wdir = ww >= wh ? [1, 0] : [0, 1], wlen = Math.max(ww, wh);
      if (!(wlen > 0.3 && wlen < 6)) continue;
      var fw = facesFor([cx, cy], wdir);
      if (fw[0] == null && fw[1] == null) continue;
      var o1 = fw[0] != null ? fw[0] : -0.12, o2 = fw[1] != null ? fw[1] : 0.12;
      ops.push({ c: [cx, cy], dir: wdir, w: wlen, z0: o.sill, z1: Math.min(o.head, o.height), o1: o1, o2: o2 });
    }
    return ops;
  }
  function dot2(p, d) { return p[0] * d[0] + p[1] * d[1]; }
  // gap [s0,s1] on a wall line: a door leaf hinged inside it, or glazing spanning it
  function gapKind(s0, s1, grp, doors, glaz) {
    var w = s1 - s0, band = grp.t / 2 + bandU(), i, d, e, s, l;
    for (i = 0; i < doors.length; i++) {
      d = doors[i]; l = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]);
      if (Math.abs(l - w) > 0.45) continue;                        // a leaf that is not this opening
      for (e = 0; e < 2; e++) {
        var p = e ? d.b : d.a;
        if (Math.abs(dot2(p, [-grp.dir[1], grp.dir[0]]) - grp.off) > band) continue;
        s = dot2(p, grp.dir);
        if (s >= s0 - 0.09 && s <= s1 + 0.09) return "door";
      }
    }
    for (i = 0; i < glaz.length; i++) {
      d = glaz[i];
      var pa = dot2(d.a, grp.dir), pb = dot2(d.b, grp.dir);
      var oa = dot2(d.a, [-grp.dir[1], grp.dir[0]]), ob = dot2(d.b, [-grp.dir[1], grp.dir[0]]);
      if (Math.abs(oa - grp.off) > band || Math.abs(ob - grp.off) > band) continue;
      var lo = Math.min(pa, pb), hi = Math.max(pa, pb);
      if (lo >= s0 - 0.09 && hi <= s1 + 0.09 && hi - lo >= w * 0.5) return "window";
    }
    return "";
  }
  // group footprints that sit on one line, merge them into runs, and mark the gaps
  function lineGroups(rects) {
    var groups = [], i, j, r, g, found;
    for (i = 0; i < rects.length; i++) {
      r = rects[i]; found = null;
      for (j = 0; j < groups.length; j++) {
        g = groups[j];
        if (Math.abs(g.dir[0] * r.dir[0] + g.dir[1] * r.dir[1] - 1) < 1e-6 && Math.abs(g.off - r.off) < tolU()) { found = g; break; }
      }
      if (!found) { found = { dir: r.dir, off: r.off, t: r.t, items: [] }; groups.push(found); }
      if (r.t > found.t) found.t = r.t;
      found.items.push({ s0: r.s0, s1: r.s1 });
    }
    return groups;
  }
  function runsOf(groups, doors, glaz) {
    var out = [], gi, i;
    for (gi = 0; gi < groups.length; gi++) {
      var g = groups[gi];
      var it = g.items.slice().sort(function (a, b) { return a.s0 - b.s0; });
      var merged = [];
      for (i = 0; i < it.length; i++) {
        var last = merged[merged.length - 1];
        if (last && it[i].s0 <= last.s1 + tolU()) { if (it[i].s1 > last.s1) last.s1 = it[i].s1; }
        else merged.push({ s0: it[i].s0, s1: it[i].s1 });
      }
      var run = null;
      for (i = 0; i < merged.length; i++) {
        if (!run) { run = { s0: merged[i].s0, s1: merged[i].s1, ops: [] }; continue; }
        var gap0 = run.s1, gap1 = merged[i].s0, kind = gap1 > gap0 + 1e-6 ? gapKind(gap0, gap1, g, doors, glaz) : "";
        if (kind) { run.ops.push({ s0: gap0, s1: gap1, kind: kind }); run.s1 = merged[i].s1; }
        else { out.push(makeRun(g, run)); run = { s0: merged[i].s0, s1: merged[i].s1, ops: [] }; }
      }
      if (run) out.push(makeRun(g, run));
    }
    return out;
  }
  function makeRun(g, run) {
    var d = g.dir, p = [-d[1], d[0]], len = run.s1 - run.s0;
    var cx = d[0] * run.s0 + p[0] * g.off, cy = d[1] * run.s0 + p[1] * g.off;
    return {
      a: [cx, cy], dir: [d[0], d[1]], len: len, t: g.t,
      ops: run.ops.map(function (o) { return { s0: o.s0 - run.s0, s1: o.s1 - run.s0, kind: o.kind }; })
    };
  }
  function bboxOf(pts) {
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    pts.forEach(function (p) { if (p[0] < x0) x0 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[0] > x1) x1 = p[0]; if (p[1] > y1) y1 = p[1]; });
    return [x0, y0, x1, y1];
  }
  function hull(pts) {
    var p = pts.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    var cross = function (o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); };
    var lower = [], upper = [], i;
    for (i = 0; i < p.length; i++) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p[i]) <= 0) lower.pop(); lower.push(p[i]); }
    for (i = p.length - 1; i >= 0; i--) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p[i]) <= 0) upper.pop(); upper.push(p[i]); }
    lower.pop(); upper.pop();
    return lower.concat(upper);
  }
  // footprints that touch belong to one storey; storeys are ordered left to right, then bottom to top
  function splitFloors(rects) {
    var n = rects.length, par = [], i, j;
    for (i = 0; i < n; i++) par[i] = i;
    var find = function (x) { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    var bb = rects.map(function (r) { return bboxOf(r.pts); });
    /* 0.31.458 (his pictures on 457: «كل الأدوار» came out as a pile of slabs at different levels, each one offset, with
       teeth on every edge). The tolerance below was a fixed 4.0, which is right only when the drawing is in metres: on a
       drawing in millimetres a doorway gap is ~900 units, so every single wall became its own "storey" and each was
       raised at its own level. The tolerance now follows the drawing's own wall thickness, so it means the same thing in
       any unit, and it never grows past a quarter of the whole plan. */
    var NEAR = 4.0;
    try {
      var _th = rects.map(function (r) { return r.t; }).filter(function (v) { return v > 0; }).sort(function (a, b) { return a - b; });
      var _all = bboxOf(rects.reduce(function (acc, r) { return acc.concat(r.pts); }, []));
      var _ext = Math.max(_all[2] - _all[0], _all[3] - _all[1]);
      if (_th.length) NEAR = Math.max(4.0, _th[Math.floor(_th.length / 2)] * 8);
      if (_ext > 0) NEAR = Math.min(NEAR, _ext / 4);
    } catch (e) { if (typeof __sw === "function") __sw(e); }
    for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) {
      var A = bb[i], B = bb[j];
      var gx = Math.max(0, Math.max(A[0] - B[2], B[0] - A[2])), gy = Math.max(0, Math.max(A[1] - B[3], B[1] - A[3]));
      if (Math.hypot(gx, gy) <= NEAR) { var a = find(i), b = find(j); if (a !== b) par[a] = b; }
    }
    var map = {}, out = [];
    for (i = 0; i < n; i++) {
      var k = find(i);
      if (!map[k]) { map[k] = { rects: [], polys: [] }; out.push(map[k]); }
      if (rects[i].dir) map[k].rects.push(rects[i]); else map[k].polys.push(rects[i]);
    }
    out.forEach(function (f) {
      var pts = []; f.rects.forEach(function (r) { r.pts.forEach(function (p) { pts.push(p); }); });
      f.polys.forEach(function (r) { r.pts.forEach(function (p) { pts.push(p); }); });
      f.hull = hull(pts); f.bbox = bboxOf(pts);
    });
    out.sort(function (a, b) { return a.bbox[0] - b.bbox[0] || a.bbox[1] - b.bbox[1]; });
    /* 0.31.463 (his file sdsd.dxf: a plan, a section and a detail on one sheet came out as a three-storey building and the
       storeys were stacked). A sheet is not a building. The plan is the largest connected wall cluster by total wall
       length; anything else on the same sheet - a section, a detail, a schedule - is not a storey and is dropped here.
       Two real storeys have to be told apart by something explicit (a floor marker, a layer name, a z), never by counting
       bands of geometry, and that is the next step. */
    if (out.length > 1) {
      var wl = out.map(function (f) { var L = 0; (f.rects || []).forEach(function (r) { L += r.len; }); (f.polys || []).forEach(function (q) { for (var i = 0; i < q.pts.length; i++) { var a = q.pts[i], b = q.pts[(i + 1) % q.pts.length]; L += Math.hypot(b[0] - a[0], b[1] - a[1]); } }); return L; });
      var best = 0; for (var bi = 1; bi < wl.length; bi++) if (wl[bi] > wl[best]) best = bi;
      var plan = out[best];
      plan._clusters = out.length; plan._dropped = out.length - 1;
      return [plan];
    }
    if (out.length === 1) { out[0]._clusters = 1; out[0]._dropped = 0; }
    return out;
  }
  /* OSA3D.extract(entities, opts) -> {floors:[{walls, openings, hull, bbox}], doors, windows} */
  OSA3D.extract = function (ents, opts) {
    opts = opts || {};
    var o = OSA3D.opts(opts);
    var c = collect(ents);
    var nb = notABuilding(c.all || ents, c);
    if (nb) return { floors: [], walls: 0, openings: 0, doorLines: c.doors.length, glazLines: c.glaz.length, polys: 0, notBuilding: nb };
    var items = c.rects.concat(c.polys);
    if (!items.length) return { floors: [], walls: 0, openings: 0, doorLines: c.doors.length, glazLines: c.glaz.length, polys: 0 };
    var fl = splitFloors(items), walls = 0, openings = 0;
    fl.forEach(function (f) {
      f.walls = runsOf(lineGroups(f.rects || []), c.doors, c.glaz);
      f.polys = (f.polys || []).map(function (poly) {
        var ops = polyOpenings(poly, c, o);
        openings += ops.length;
        return { pts: poly.pts, ops: ops };
      });
      walls += f.walls.length + f.polys.length;
      f.walls.forEach(function (w) { openings += w.ops.length; });
    });
    /* 0.31.463 (his ask): the stair is read from the plan, not invented. The stair lines give one box; it belongs to the
       storey whose footprint contains its middle. A plan with no stair lines simply has no stair. */
    var stairs = 0;
    if (c.stairs && c.stairs.length) {
      var sb = bboxOf(c.stairs), scx = (sb[0] + sb[2]) / 2, scy = (sb[1] + sb[3]) / 2;
      var host = null;
      fl.forEach(function (f) { var b = f.bbox; if (scx >= b[0] - 0.01 && scx <= b[2] + 0.01 && scy >= b[1] - 0.01 && scy <= b[3] + 0.01) host = f; });
      if (host) { host.stairs = (host.stairs || []).concat([sb]); stairs = 1; }
    }
    return { floors: fl, walls: walls, openings: openings, stairs: stairs, doorLines: c.doors.length, glazLines: c.glaz.length, polys: c.polys.length };
  };

  /* 0.31.526 (main, 20/12: the 3D read and the quantities come from the same pass, so a wall the extractor loses is a wall
     the takeoff loses). A read-only probe, no behaviour change: it reports how many wall bands go in, how many the pairing
     keeps, how many floors the split finds and how many runs come out - so a number can be traced to the step that lost it
     instead of guessed at. */
  OSA3D._probe = function (ents) {
    var c = collect(ents);
    ents = c.all || ents;
    var useFallback = !(c.rects.length || c.polys.length);
    var fb = useFallback ? fallbackWalls(ents) : null;
    var items = useFallback ? fb.rects.concat(fb.polys) : c.rects.concat(c.polys);
    var fl = splitFloors(items), runs = 0, polys = 0;
    fl.forEach(function (f) { var w = runsOf(lineGroups(f.rects || []), c.doors, c.glaz); f.walls = w; runs += w.length; polys += (f.polys || []).length; });
    var bandsLen = 0, tMin = 1e9, tMax = -1e9, ts = [];
    items.forEach(function (r) { if (r && isFinite(r.t)) { ts.push(r.t); if (r.t < tMin) tMin = r.t; if (r.t > tMax) tMax = r.t; } });
    ts.sort(function (a, b) { return a - b; });
    var bb = [1e18, 1e18, -1e18, -1e18], lens = [];
    items.forEach(function (r) { (r.pts || []).forEach(function (q) { if (q[0] < bb[0]) bb[0] = q[0]; if (q[1] < bb[1]) bb[1] = q[1]; if (q[0] > bb[2]) bb[2] = q[0]; if (q[1] > bb[3]) bb[3] = q[1]; }); if (isFinite(r.len)) lens.push(r.len); });
    lens.sort(function (a, b) { return a - b; });
    items.forEach(function (r) { bandsLen += (r && isFinite(r.len)) ? r.len : 0; });
    var runsLen = 0, opsW = 0, sample = null, opSample = null;
    fl.forEach(function (f) {
      (f.walls || []).forEach(function (w) {
        var L = 0;
        if (w && isFinite(w.len)) L = w.len;
        else if (w && w.a && w.b) L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
        else if (w && w.pts && w.pts.length > 1) { for (var i = 1; i < w.pts.length; i++) L += Math.hypot(w.pts[i][0] - w.pts[i - 1][0], w.pts[i][1] - w.pts[i - 1][1]); }
        else if (w && w.c && isFinite(w.w)) L = w.w;
        runsLen += L;
        (w.ops || []).forEach(function (o) { var ow = (o && isFinite(o.s1) && isFinite(o.s0)) ? Math.abs(o.s1 - o.s0) : ((o && isFinite(o.w)) ? o.w : 0); opsW += ow; if (!opSample && o) opSample = Object.keys(o).slice(0, 10); });
        if (!sample) sample = Object.keys(w || {}).slice(0, 10);
      });
    });
    return { fallback: useFallback, rects: c.rects.length, polysIn: c.polys.length, fbRects: fb ? fb.rects.length : 0, fbPolys: fb ? fb.polys.length : 0,
      items: items.length, floors: fl.length, runs: runs, closedPolys: polys, doors: c.doors.length, glaz: c.glaz.length, wins: c.wins.length,
      rectKeys: Object.keys(items[0] || {}).slice(0, 10), bbox: bb[0] < 1e17 ? bb.map(function (v) { return Math.round(v * 100) / 100; }) : null, lenMin: lens.length ? Math.round(lens[0] * 100) / 100 : null, lenMed: lens.length ? Math.round(lens[Math.floor(lens.length / 2)] * 100) / 100 : null, lenMax: lens.length ? Math.round(lens[lens.length - 1] * 100) / 100 : null, tMin: ts.length ? ts[0] : null, tMed: ts.length ? ts[Math.floor(ts.length / 2)] : null, tMax: ts.length ? ts[ts.length - 1] : null, insunits: (typeof doc !== "undefined" && doc && doc.insunits) || null, unitScale: UNIT, unitAssumed: UNIT_ASSUMED, unitMsg: UNIT_MSG, tMetMin: ts.length ? Math.round(ts[0] * UNIT * 1000) / 1000 : null, tMetMed: ts.length ? Math.round(ts[Math.floor(ts.length / 2)] * UNIT * 1000) / 1000 : null, tMetMax: ts.length ? Math.round(ts[ts.length - 1] * UNIT * 1000) / 1000 : null, bandsLen: Math.round(bandsLen * 100) / 100, runsLen: Math.round(runsLen * 100) / 100, opsW: Math.round(opsW * 100) / 100, opSample: opSample, sample: sample };
  };

  /* ---------------------------------------------------------------- geometry */
  var COL = {
    wall: [0.87, 0.86, 0.82], reveal: [0.70, 0.68, 0.63],
    floor: [0.55, 0.53, 0.48], roof: [0.78, 0.77, 0.73], edge: [0.10, 0.11, 0.12], step: [0.62, 0.60, 0.55]
  };
  function Mesh() { this.pos = []; this.nrm = []; this.col = []; this.edge = []; this.cut = null; }
  /* 0.31.463 (his ask: stand inside a storey and see the room): a sphere around the camera is left out of the mesh, so the
     wall in front of the eye is not drawn and the inside is visible. Nothing is moved or hidden permanently - the same
     model is built again without the cut when he steps back out. */
  Mesh.prototype.cutHit = function (pts) {
    var c = this.cut; if (!c) return false;
    var x = 0, y = 0, z = 0;
    for (var i = 0; i < pts.length; i++) { x += pts[i][0]; y += pts[i][1]; z += pts[i][2]; }
    x /= pts.length; y /= pts.length; z /= pts.length;
    var dx = x - c[0], dy = y - c[1], dz = z - c[2];
    return (dx * dx + dy * dy + dz * dz) < c[3] * c[3];
  };
  Mesh.prototype.tri = function (p0, p1, p2, n, c, edges) {
    if (this.cutHit([p0, p1, p2])) return;
    var P = this.pos, N = this.nrm, C = this.col, E = this.edge;
    [p0, p1, p2].forEach(function (p) { P.push(p[0], p[1], p[2]); N.push(n[0], n[1], n[2]); C.push(c[0], c[1], c[2]); });
    if (edges) [p0, p1, p1, p2, p2, p0].forEach(function (p) { E.push(p[0], p[1], p[2]); });
  };
  Mesh.prototype.quad = function (p0, p1, p2, p3, n, c, edges) {
    if (this.cutHit([p0, p1, p2, p3])) return;
    var P = this.pos, N = this.nrm, C = this.col;
    [p0, p1, p2, p0, p2, p3].forEach(function (p) { P.push(p[0], p[1], p[2]); N.push(n[0], n[1], n[2]); C.push(c[0], c[1], c[2]); });
    if (edges !== false) {
      var E = this.edge, ring = [p0, p1, p2, p3];
      for (var i = 0; i < 4; i++) { var a = ring[i], b = ring[(i + 1) % 4]; E.push(a[0], a[1], a[2], b[0], b[1], b[2]); }
    }
  };
  function earClip(P) {
    var n = P.length, i, idx = [];
    for (i = 0; i < n; i++) idx.push(i);
    var area = 0;
    for (i = 0; i < n; i++) { var q0 = P[i], q1 = P[(i + 1) % n]; area += q0[0] * q1[1] - q1[0] * q0[1]; }
    if (area < 0) idx.reverse();
    var cr = function (o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); };
    var inside = function (p, a, b, c) {
      var d1 = cr(a, b, p), d2 = cr(b, c, p), d3 = cr(c, a, p);
      return (d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0);
    };
    var tris = [], guard = 0;
    while (idx.length > 3 && guard++ < n * n) {
      var cut = false;
      for (i = 0; i < idx.length; i++) {
        var i0 = idx[(i + idx.length - 1) % idx.length], i1 = idx[i], i2 = idx[(i + 1) % idx.length];
        var A = P[i0], B = P[i1], C = P[i2];
        if (cr(A, B, C) <= 1e-12) continue;
        var clean = true;
        for (var j = 0; j < idx.length; j++) {
          var k = idx[j]; if (k === i0 || k === i1 || k === i2) continue;
          if (inside(P[k], A, B, C)) { clean = false; break; }
        }
        if (!clean) continue;
        tris.push([i0, i1, i2]); idx.splice(i, 1); cut = true; break;
      }
      if (!cut) break;
    }
    if (idx.length === 3) tris.push([idx[0], idx[1], idx[2]]);
    return tris;
  }
  function edgeRect(m, P, s0, s1, z0, z1) {          // the four lines of one rectangle on a wall face
    var q = [P(s0, z0), P(s1, z0), P(s1, z1), P(s0, z1)];
    for (var i = 0; i < 4; i++) { var a = q[i], b = q[(i + 1) % 4]; m.edge.push(a[0], a[1], a[2], b[0], b[1], b[2]); }
  }
  function uniq(list, eps) {
    list.sort(function (a, b) { return a - b; });
    var out = [];
    for (var i = 0; i < list.length; i++) if (!out.length || list[i] - out[out.length - 1] > eps) out.push(list[i]);
    return out;
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* 0.31.452 (his 3D screenshot: partitions stopped short of the wall they meet and left a sliver of background at
     every junction). Measured on the default plan before this: 36 walls, 72 ends, 55 ends with a gap between 1 mm and
     1 m, the common one exactly 63 mm and the worst 581 mm. A wall end that lands within 1.5 x its own thickness of
     another wall is now carried into that wall by half its own thickness, so the corner closes by overlap instead of
     meeting at a point. A free end - nothing within that distance - is left exactly where it is. */
  function wallExt(walls) {
    function d2seg(p, s) {
      var vx = s.b[0] - s.a[0], vy = s.b[1] - s.a[1], L2 = vx * vx + vy * vy;
      var t = L2 ? ((p[0] - s.a[0]) * vx + (p[1] - s.a[1]) * vy) / L2 : 0; t = Math.max(0, Math.min(1, t));
      return Math.hypot(p[0] - (s.a[0] + t * vx), p[1] - (s.a[1] + t * vy));
    }
    var seg = walls.map(function (w) { return { a: w.a, b: [w.a[0] + w.dir[0] * w.len, w.a[1] + w.dir[1] * w.len], t: w.t }; });
    return seg.map(function (s2, i) {
      return [0, 1].map(function (k) {
        var p = k ? s2.b : s2.a, best = 1e9;
        seg.forEach(function (o, j) { if (i === j) return; var d = d2seg(p, o); if (d < best) best = d; });
        var lim = Math.max(1.5 * (s2.t || 0.1), 0.3);
        /* 0.31.453 (his crop of 452: a block standing proud of the wall at every junction): the extension was half the
           wall's own thickness, which overshoots a thinner wall it enters and leaves the end cap outside it. It is now
           exactly the measured distance to the other wall's centreline plus one millimetre, so the end lands just inside
           that wall and its cap is buried. A wall further than 1.5 x t away is a gap in the plan and is left alone. */
        return (best > 1e-6 && best <= lim) ? (best + 0.001) : 0;
      });
    });
  }
  function addWall(m, w, dx, dy, z0, h, o, ext) {
    var ux = w.dir[0], uy = w.dir[1], nx = -uy, ny = ux, t = w.t, len = w.len;
    var e0 = (ext && ext[0]) || 0, e1 = (ext && ext[1]) || 0, sA = -e0, sB = len + e1;
    var x0 = w.a[0] - dx, y0 = w.a[1] - dy;     // dx,dy: storey origin, so every storey sits at 0,0
    var P = function (s, off, z) { return [x0 + ux * s + nx * off, y0 + uy * s + ny * off, z0 + z]; };
    var ops = w.ops.map(function (q) {
      var zz0 = q.kind === "door" ? 0 : o.sill, zz1 = q.kind === "window" ? o.head : o.doorH;
      return { s0: clamp(q.s0, 0, len), s1: clamp(q.s1, 0, len), z0: clamp(zz0, 0, h), z1: clamp(zz1, 0, h), kind: q.kind };
    }).filter(function (q) { return q.s1 - q.s0 > 1e-6 && q.z1 - q.z0 > 1e-6; });
    var ss = [sA, sB], zz = [0, h];
    ops.forEach(function (q) { ss.push(q.s0, q.s1); zz.push(q.z0, q.z1); });
    ss = uniq(ss, 1e-6); zz = uniq(zz, 1e-6);
    var inside = function (s, z) {
      for (var i = 0; i < ops.length; i++) { var q = ops[i]; if (s > q.s0 + 1e-9 && s < q.s1 - 1e-9 && z > q.z0 + 1e-9 && z < q.z1 - 1e-9) return true; }
      return false;
    };
    var i, j, side;
    for (side = -1; side <= 1; side += 2) {
      var nn = [nx * side, ny * side, 0];
      for (i = 0; i < ss.length - 1; i++) for (j = 0; j < zz.length - 1; j++) {
        var s0 = ss[i], s1 = ss[i + 1], a0 = zz[j], a1 = zz[j + 1];
        if (s1 - s0 < 1e-6 || a1 - a0 < 1e-6) continue;
        if (inside((s0 + s1) / 2, (a0 + a1) / 2)) continue;
        m.quad(P(s0, side * t / 2, a0), P(s1, side * t / 2, a0), P(s1, side * t / 2, a1), P(s0, side * t / 2, a1), nn, COL.wall, false);
      }
    }
    [-1, 1].forEach(function (side) {
      var F = function (s, z) { return P(s, side * t / 2, z); };
      edgeRect(m, F, sA, sB, 0, h);
      ops.forEach(function (q) { edgeRect(m, F, q.s0, q.s1, q.z0, q.z1); });
    });
    /* an end that runs into another wall gets no cap: the cap is what showed as a lump on the outside of the wall it
       entered. A free end keeps its cap. */
    if (!(e0 > 0)) m.quad(P(sA, -t / 2, 0), P(sA, t / 2, 0), P(sA, t / 2, h), P(sA, -t / 2, h), [-ux, -uy, 0], COL.wall);
    if (!(e1 > 0)) m.quad(P(sB, -t / 2, 0), P(sB, t / 2, 0), P(sB, t / 2, h), P(sB, -t / 2, h), [ux, uy, 0], COL.wall);
    m.quad(P(sA, -t / 2, h), P(sB, -t / 2, h), P(sB, t / 2, h), P(sA, t / 2, h), [0, 0, 1], COL.wall);
    ops.forEach(function (q) {                              // the inside faces of every opening
      m.quad(P(q.s0, -t / 2, q.z0), P(q.s0, t / 2, q.z0), P(q.s0, t / 2, q.z1), P(q.s0, -t / 2, q.z1), [ux, uy, 0], COL.reveal);
      m.quad(P(q.s1, -t / 2, q.z0), P(q.s1, t / 2, q.z0), P(q.s1, t / 2, q.z1), P(q.s1, -t / 2, q.z1), [-ux, -uy, 0], COL.reveal);
      if (q.z0 > 1e-6) m.quad(P(q.s0, -t / 2, q.z0), P(q.s1, -t / 2, q.z0), P(q.s1, t / 2, q.z0), P(q.s0, t / 2, q.z0), [0, 0, 1], COL.reveal);
      if (q.z1 < h - 1e-6) m.quad(P(q.s0, -t / 2, q.z1), P(q.s1, -t / 2, q.z1), P(q.s1, t / 2, q.z1), P(q.s0, t / 2, q.z1), [0, 0, -1], COL.reveal);
    });
  }
  // a hand-drawn wall run: one closed outline extruded, with each door / window cut through both faces
  function addPolyWall(m, poly, dx, dy, z0, h, o) {
    var P = poly.pts.map(function (p) { return [p[0] - dx, p[1] - dy]; });
    var n = P.length, i, j;
    var area = 0;
    for (i = 0; i < n; i++) { var q0 = P[i], q1 = P[(i + 1) % n]; area += q0[0] * q1[1] - q1[0] * q0[1]; }
    var ccw = area > 0;
    earClip(P).forEach(function (t) {                          // top face: the outline itself, openings stop below it
      var A2 = P[t[0]], B2 = P[t[1]], C2 = P[t[2]];
      m.tri([A2[0], A2[1], z0 + h], [B2[0], B2[1], z0 + h], [C2[0], C2[1], z0 + h], [0, 0, 1], COL.wall, false);
    });
    var ops = (poly.ops || []).map(function (op) {          // the same shift as the outline: openings are stored in drawing coordinates
      return { c: [op.c[0] - dx, op.c[1] - dy], dir: op.dir, w: op.w, z0: op.z0, z1: op.z1, o1: op.o1, o2: op.o2 };
    });
    for (i = 0; i < n; i++) {                                  // each outline edge is a wall face
      var A = P[i], B = P[(i + 1) % n];
      var L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (L < 1e-6) continue;
      var ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L;
      var nx = ccw ? uy : -uy, ny = ccw ? -ux : ux;             // outward
      var holes = [];
      for (j = 0; j < ops.length; j++) {
        var op = ops[j], d = op.dir, nr = [-d[1], d[0]];
        if (Math.abs(ux * d[1] - uy * d[0]) > 0.02) continue;
        var mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
        var off = (mid[0] - op.c[0]) * nr[0] + (mid[1] - op.c[1]) * nr[1];
        if (Math.min(Math.abs(off - op.o1), Math.abs(off - op.o2)) > bandU()) continue;
        var sa = (op.c[0] - d[0] * op.w / 2 - A[0]) * ux + (op.c[1] - d[1] * op.w / 2 - A[1]) * uy;
        var sb = (op.c[0] + d[0] * op.w / 2 - A[0]) * ux + (op.c[1] + d[1] * op.w / 2 - A[1]) * uy;
        var h0 = clamp(Math.min(sa, sb), 0, L), h1 = clamp(Math.max(sa, sb), 0, L);
        if (h1 - h0 > 1e-6) holes.push({ s0: h0, s1: h1, z0: op.z0, z1: Math.min(op.z1, h) });
      }
      var ss = [0, L], zz = [0, h];
      holes.forEach(function (q) { ss.push(q.s0, q.s1); zz.push(q.z0, q.z1); });
      ss = uniq(ss, 1e-6); zz = uniq(zz, 1e-6);
      var inside = function (s, z) {
        for (var k = 0; k < holes.length; k++) { var q = holes[k]; if (s > q.s0 + 1e-9 && s < q.s1 - 1e-9 && z > q.z0 + 1e-9 && z < q.z1 - 1e-9) return true; }
        return false;
      };
      var Pt = function (s, z) { return [A[0] + ux * s, A[1] + uy * s, z0 + z]; };
      edgeRect(m, Pt, 0, L, 0, h);
      holes.forEach(function (q) { edgeRect(m, Pt, q.s0, q.s1, q.z0, q.z1); });
      for (var ii = 0; ii < ss.length - 1; ii++) for (var jj = 0; jj < zz.length - 1; jj++) {
        var s0 = ss[ii], s1 = ss[ii + 1], t0 = zz[jj], t1 = zz[jj + 1];
        if (s1 - s0 < 1e-6 || t1 - t0 < 1e-6) continue;
        if (inside((s0 + s1) / 2, (t0 + t1) / 2)) continue;
        m.quad(Pt(s0, t0), Pt(s1, t0), Pt(s1, t1), Pt(s0, t1), [nx, ny, 0], COL.wall, false);
      }
    }
    ops.forEach(function (op) {                                // the inside faces of each opening
      var d = op.dir, nr = [-d[1], d[0]], w2 = op.w / 2, z1 = Math.min(op.z1, h);
      var Pt = function (t, off, z) { return [op.c[0] + d[0] * t + nr[0] * off, op.c[1] + d[1] * t + nr[1] * off, z0 + z]; };
      m.quad(Pt(-w2, op.o1, op.z0), Pt(-w2, op.o2, op.z0), Pt(-w2, op.o2, z1), Pt(-w2, op.o1, z1), [d[0], d[1], 0], COL.reveal);
      m.quad(Pt(w2, op.o1, op.z0), Pt(w2, op.o2, op.z0), Pt(w2, op.o2, z1), Pt(w2, op.o1, z1), [-d[0], -d[1], 0], COL.reveal);
      if (op.z0 > 1e-6) m.quad(Pt(-w2, op.o1, op.z0), Pt(w2, op.o1, op.z0), Pt(w2, op.o2, op.z0), Pt(-w2, op.o2, op.z0), [0, 0, 1], COL.reveal);
      if (z1 < h - 1e-6) m.quad(Pt(-w2, op.o1, z1), Pt(w2, op.o1, z1), Pt(w2, op.o2, z1), Pt(-w2, op.o2, z1), [0, 0, -1], COL.reveal);
    });
  }
  function addSlab(m, poly, dx, dy, zTop, thick, col) {
    if (!poly || poly.length < 3) return;
    var pts = poly.map(function (p) { return [p[0] - dx, p[1] - dy]; });
    var top = zTop, bot = zTop - thick, i;
    var cx = 0, cy = 0;
    for (i = 0; i < pts.length; i++) { cx += pts[i][0]; cy += pts[i][1]; }
    cx /= pts.length; cy /= pts.length;
    for (i = 0; i < pts.length; i++) {
      var p = pts[i], q = pts[(i + 1) % pts.length];
      m.tri([cx, cy, top], [p[0], p[1], top], [q[0], q[1], top], [0, 0, 1], col, false);
      var nx = q[1] - p[1], ny = -(q[0] - p[0]), ln = Math.hypot(nx, ny) || 1;
      nx /= ln; ny /= ln;
      m.quad([p[0], p[1], bot], [q[0], q[1], bot], [q[0], q[1], top], [p[0], p[1], top], [nx, ny, 0], col);
    }
  }
  /* 0.31.463: one straight run of steps inside the box the plan's stair lines give, rising from the storey floor to the
     storey above. The treads are the only invented number (a comfortable 0.18 m rise, at least 3 and at most 18 steps). */
  function addStair(m, b, dx, dy, z0, h) {
    var x0 = b[0] - dx, y0 = b[1] - dy, x1 = b[2] - dx, y1 = b[3] - dy;
    var w = Math.abs(x1 - x0), d = Math.abs(y1 - y0);
    if (!(w > 0.2) || !(d > 0.2)) return;
    var along = w >= d, runLen = along ? w : d, n = Math.max(3, Math.min(18, Math.round(h / 0.18)));
    var step = runLen / n;
    for (var i = 0; i < n; i++) {
      var a0 = along ? x0 + i * step : y0 + i * step, a1 = a0 + step;
      var zt = z0 + h * (i + 1) / n;
      var p = along
        ? [[a0, y0], [a1, y0], [a1, y1], [a0, y1]]
        : [[x0, a0], [x1, a0], [x1, a1], [x0, a1]];
      var lo = z0, hi = zt;
      m.quad([p[0][0], p[0][1], hi], [p[1][0], p[1][1], hi], [p[2][0], p[2][1], hi], [p[3][0], p[3][1], hi], [0, 0, 1], COL.step, false);
      m.quad([p[0][0], p[0][1], lo], [p[1][0], p[1][1], lo], [p[2][0], p[2][1], lo], [p[3][0], p[3][1], lo], [0, 0, -1], COL.step, false);
      m.quad([p[1][0], p[1][1], lo], [p[1][0], p[1][1], hi], [p[2][0], p[2][1], hi], [p[2][0], p[2][1], lo], along ? [1, 0, 0] : [0, 1, 0], COL.step, false);
    }
  }
  /* OSA3D.mesh(model, opts) -> {pos, nrm, col, edge, bounds} */
  OSA3D.mesh = function (model, opts) {
    var o = OSA3D.opts(opts), m = new Mesh(), z = 0, sel = o.sel;
    if (opts && opts.cut) m.cut = opts.cut;
    /* 0.31.458: the roof belongs to the topmost storey shown. A roof on an intermediate storey puts its side faces in the
       same plane as the walls of the storey above it, which is the row of teeth along the edge. */
    var _top = sel.length ? sel[sel.length - 1] : -1;
    sel.forEach(function (fi) {
      var f = model.floors[fi]; if (!f) return;
      var dx = f.bbox[0], dy = f.bbox[1];
      addSlab(m, f.hull, dx, dy, z, o.slab, COL.floor);
      var _wx = wallExt(f.walls);
      f.walls.forEach(function (w, wi) { addWall(m, w, dx, dy, z, o.height, o, _wx[wi]); });
      (f.polys || []).forEach(function (p) { addPolyWall(m, p, dx, dy, z, o.height, o); });
      (f.stairs || []).forEach(function (b) { addStair(m, b, dx, dy, z, o.height); });
      if (o.roof && fi === _top) addSlab(m, f.hull, dx, dy, z + o.height + o.roofT, o.roofT, COL.roof);
      z += o.height;
    });
    var b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (var i = 0; i < m.pos.length; i += 3) {
      for (var k = 0; k < 3; k++) { if (m.pos[i + k] < b[k]) b[k] = m.pos[i + k]; if (m.pos[i + k] > b[k + 3]) b[k + 3] = m.pos[i + k]; }
    }
    return {
      pos: new Float32Array(m.pos), nrm: new Float32Array(m.nrm), col: new Float32Array(m.col),
      edge: new Float32Array(m.edge), bounds: b, tris: m.pos.length / 9
    };
  };
  OSA3D.opts = function (o) {
    o = o || {};
    var n = function (v, d) { return typeof v === "number" && isFinite(v) ? v : d; };
    return {
      height: n(o.height, 2.8), doorH: n(o.doorH, 2.1), sill: n(o.sill, 0.9), head: n(o.head, 2.1),
      slab: n(o.slab, 0.15), roof: !!o.roof, roofT: n(o.roofT, 0.12), sel: o.sel || [0]
    };
  };

  /* ---------------------------------------------------------------- matrices */
  function m4() { return new Float32Array(16); }
  function persp(out, fovy, asp, near, far) {
    var f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    out[0] = f / asp; out[1] = 0; out[2] = 0; out[3] = 0;
    out[4] = 0; out[5] = f; out[6] = 0; out[7] = 0;
    out[8] = 0; out[9] = 0; out[10] = (far + near) * nf; out[11] = -1;
    out[12] = 0; out[13] = 0; out[14] = 2 * far * near * nf; out[15] = 0;
    return out;
  }
  function lookAt(out, eye, ctr, up) {
    var zx = eye[0] - ctr[0], zy = eye[1] - ctr[1], zz = eye[2] - ctr[2];
    var zl = Math.hypot(zx, zy, zz) || 1; zx /= zl; zy /= zl; zz /= zl;
    var xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
    var xl = Math.hypot(xx, xy, xz);
    if (xl < 1e-9) { xx = 1; xy = 0; xz = 0; } else { xx /= xl; xy /= xl; xz /= xl; }
    var yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
    out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
    out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
    out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    out[15] = 1;
    return out;
  }
  function mul(out, a, b) {
    for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) {
      out[i * 4 + j] = a[j] * b[i * 4] + a[4 + j] * b[i * 4 + 1] + a[8 + j] * b[i * 4 + 2] + a[12 + j] * b[i * 4 + 3];
    }
    return out;
  }

  /* ---------------------------------------------------------------- renderer */
  var VS = "attribute vec3 aPos;attribute vec3 aNrm;attribute vec3 aCol;uniform mat4 uMVP;" +
    "varying vec3 vN;varying vec3 vC;void main(){vN=aNrm;vC=aCol;gl_Position=uMVP*vec4(aPos,1.0);}";
  var FS = "precision mediump float;varying vec3 vN;varying vec3 vC;uniform vec3 uLight;uniform float uFlat;" +
    "void main(){vec3 n=normalize(vN);float d=abs(dot(n,uLight));float k=uFlat>0.5?1.0:(0.62+0.38*d);" +
    "gl_FragColor=vec4(vC*k,1.0);}";
  function shader(gl, type, src) {
    var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error("3D shader: " + gl.getShaderInfoLog(s));
    return s;
  }
  function program(gl) {
    var p = gl.createProgram();
    gl.attachShader(p, shader(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(p, shader(gl, gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("3D program: " + gl.getProgramInfoLog(p));
    return p;
  }
  function buffer(gl, data) { var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; }

  function Viewer(canvas, opts) {
    var gl = canvas.getContext("webgl", { antialias: true, alpha: false, depth: true, preserveDrawingBuffer: true })
      || canvas.getContext("experimental-webgl", { antialias: true, alpha: false, depth: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error("no WebGL");
    this.gl = gl; this.canvas = canvas; this.prog = program(gl);
    this.aPos = gl.getAttribLocation(this.prog, "aPos");
    this.aNrm = gl.getAttribLocation(this.prog, "aNrm");
    this.aCol = gl.getAttribLocation(this.prog, "aCol");
    this.uMVP = gl.getUniformLocation(this.prog, "uMVP");
    this.uLight = gl.getUniformLocation(this.prog, "uLight");
    this.uFlat = gl.getUniformLocation(this.prog, "uFlat");
    this.mvp = m4(); this.pm = m4(); this.vm = m4();
    this.cam = { yaw: -0.62, pitch: 0.62, dist: 20, target: [0, 0, 0] };
    this.mesh = null; this.dirty = true;
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.0, 1.0);
    gl.clearColor(0.055, 0.063, 0.078, 1);
  }
  Viewer.prototype.setMesh = function (mesh) {
    var gl = this.gl;
    this.mesh = mesh;
    this.bPos = buffer(gl, mesh.pos); this.bNrm = buffer(gl, mesh.nrm); this.bCol = buffer(gl, mesh.col);
    this.bEdge = buffer(gl, mesh.edge);
    var e = new Float32Array(mesh.edge.length), i;
    for (i = 0; i < mesh.edge.length; i += 3) { e[i] = COL.edge[0]; e[i + 1] = COL.edge[1]; e[i + 2] = COL.edge[2]; }
    this.bEdgeCol = buffer(gl, e);
    this.fit(); this.dirty = true;
  };
  Viewer.prototype.fit = function () {
    var b = this.mesh && this.mesh.bounds; if (!b) return;
    this.resize();
    var cam = this.cam, t = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2];
    cam.target = t;
    var cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    var f = [cp * Math.sin(cam.yaw), -cp * Math.cos(cam.yaw), sp];        // from target towards the eye
    var r = [-Math.cos(cam.yaw), -Math.sin(cam.yaw), 0];                  // camera right
    var u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    var halfV = Math.PI / 8, halfH = Math.atan(Math.tan(halfV) * (this.aspect || 1));
    var tH = Math.tan(halfH), tV = Math.tan(halfV), need = 1;
    for (var i = 0; i < 8; i++) {
      var p = [i & 1 ? b[3] - t[0] : b[0] - t[0], i & 2 ? b[4] - t[1] : b[1] - t[1], i & 4 ? b[5] - t[2] : b[2] - t[2]];
      var zc = p[0] * f[0] + p[1] * f[1] + p[2] * f[2];
      var xr = Math.abs(p[0] * r[0] + p[1] * r[1] + p[2] * r[2]);
      var yu = Math.abs(p[0] * u[0] + p[1] * u[1] + p[2] * u[2]);
      need = Math.max(need, zc + xr / tH, zc + yu / tV);
    }
    cam.dist = need * 1.06;
    this.dirty = true;
  };
  Viewer.prototype.resize = function () {
    var c = this.canvas, dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
    var w = Math.max(1, Math.round(c.clientWidth * dpr)), h = Math.max(1, Math.round(c.clientHeight * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; this.aspect = w / Math.max(1, h); this.dirty = true; }
  };
  Viewer.prototype.draw = function () {
    var gl = this.gl, c = this.canvas, cam = this.cam;
    this.resize();
    var asp = c.width / Math.max(1, c.height);
    this.aspect = asp;
    var cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    var eye = [cam.target[0] + cam.dist * cp * Math.sin(cam.yaw), cam.target[1] - cam.dist * cp * Math.cos(cam.yaw), cam.target[2] + cam.dist * sp];
    persp(this.pm, Math.PI / 4, asp, Math.max(0.05, cam.dist * 0.01), cam.dist * 40 + 200);
    lookAt(this.vm, eye, cam.target, [0, 0, 1]);
    mul(this.mvp, this.pm, this.vm);
    gl.viewport(0, 0, c.width, c.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!this.mesh || !this.mesh.tris) return;
    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(this.uMVP, false, this.mvp);
    gl.uniform3f(this.uLight, 0.42, 0.36, 0.83);
    var bind = function (self, bp, bn, bc) {
      gl.bindBuffer(gl.ARRAY_BUFFER, bp); gl.enableVertexAttribArray(self.aPos); gl.vertexAttribPointer(self.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, bn); gl.enableVertexAttribArray(self.aNrm); gl.vertexAttribPointer(self.aNrm, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, bc); gl.enableVertexAttribArray(self.aCol); gl.vertexAttribPointer(self.aCol, 3, gl.FLOAT, false, 0, 0);
    };
    gl.uniform1f(this.uFlat, 0);
    bind(this, this.bPos, this.bNrm, this.bCol);
    gl.drawArrays(gl.TRIANGLES, 0, this.mesh.tris * 3);
    var nrm = new Float32Array(this.mesh.edge.length); for (var i = 2; i < nrm.length; i += 3) nrm[i] = 1;
    if (!this.bEdgeN) this.bEdgeN = buffer(gl, nrm);
    gl.uniform1f(this.uFlat, 1);
    gl.depthFunc(gl.LEQUAL);
    bind(this, this.bEdge, this.bEdgeN, this.bEdgeCol);
    gl.drawArrays(gl.LINES, 0, this.mesh.edge.length / 3);
    this.dirty = false;
  };

  /* ---------------------------------------------------------------- overlay UI */
  var CUR = null;
  function el(tag, css, txt) {
    var e = document.createElement(tag);
    if (css) e.style.cssText = css;
    if (txt != null) e.textContent = txt;
    return e;
  }
  function fmt(v) { return (Math.round(v * 100) / 100).toFixed(2); }

  OSA3D.open = function (doc, opts) {
    OSA3D.close();
    var o = OSA3D.opts(opts), T = lang();
    var model = OSA3D.extract(doc && doc.ents, o);
    if (!model.floors.length) {
      sayIt(model.notBuilding ? T.notb : T.none);
      return null;
    }
    var st = { height: o.height, roof: o.roof, floor: 0, all: false };
    var wrap = el("div", "position:fixed;inset:0;z-index:1000003;background:#0d1014;color:#e9eef5;display:flex;flex-direction:column;font-family:system-ui,sans-serif;direction:rtl");
    wrap.id = "osa3d";
    var bar = el("div", "flex:none;display:flex;align-items:center;gap:8px;padding:8px 10px;background:#161a21;border-bottom:1px solid #2a313d");
    var ttl = el("div", "font-weight:700;font-size:15px;color:#2fe0b8", T.title);
    var info = el("div", "font-size:12px;color:#8b96a6;flex:1;text-align:start");
    var xb = el("button", "flex:none;width:38px;height:38px;border-radius:10px;border:1px solid #2a313d;background:#1f2530;color:#e9eef5;font-size:18px", "✕");
    xb.id = "osa3d_close"; xb.title = T.close;
    bar.append(ttl, info, xb);
    var stage = el("div", "flex:1;position:relative;overflow:hidden;min-height:0");
    var cv = document.createElement("canvas");
    cv.id = "osa3d_cv";
    cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none";
    var hint = el("div", "position:absolute;inset-inline-start:10px;top:10px;background:#000000a8;color:#c2ccd8;font-size:12px;padding:4px 8px;border-radius:8px;pointer-events:none", T.hint);
    stage.append(cv, hint);
    var foot = el("div", "flex:none;display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px;background:#161a21;border-top:1px solid #2a313d");
    var mk = function (id, txt) {
      var b = el("button", "min-height:40px;padding:0 12px;border-radius:10px;border:1px solid #2a313d;background:#1f2530;color:#e9eef5;font-size:13.5px", txt);
      b.id = id; foot.appendChild(b); return b;
    };
    var bIso = mk("osa3d_iso", T.iso), bTop = mk("osa3d_top", T.top), bFit = mk("osa3d_fit", T.fit);
    var bRoof = mk("osa3d_roof", T.roof);
    /* 0.31.463 (his ask: walk into a storey and see the room): the eye goes to 1.5 m inside the plan and the walls around
       it are left out of the mesh, so the room in front of him is visible instead of the wall he is standing behind. */
    var bIn = mk("osa3d_in", T.inside);
    bIn.onclick = function () {
      st.inside = !st.inside;
      bIn.style.background = st.inside ? "#14a98a" : "#1f2530";
      bIn.style.color = st.inside ? "#04111f" : "#e9eef5";
      if (st.inside) {
        var b = view.mesh ? view.mesh.bounds : null;
        var cx = b ? (b[0] + b[3]) / 2 : 0, cy = b ? (b[1] + b[4]) / 2 : 0;
        view.cam.target = [cx, cy, 1.5];
        view.cam.yaw = -0.9; view.cam.pitch = 0.02; view.cam.dist = 0.9;
      } else { view.fit(); }
      rebuild();
    };
    var hwrap = el("label", "display:flex;align-items:center;gap:6px;font-size:12.5px;color:#8b96a6");
    hwrap.appendChild(el("span", null, T.height));
    var hIn = document.createElement("input");
    hIn.type = "range"; hIn.min = "2.2"; hIn.max = "4.2"; hIn.step = "0.05"; hIn.value = String(st.height);
    hIn.id = "osa3d_h"; hIn.style.cssText = "width:110px";
    var hOut = el("b", "color:#e9eef5;font-size:12.5px", fmt(st.height));
    hwrap.append(hIn, hOut);
    foot.appendChild(hwrap);
    var fsel = null, fmenu = null;
    var floorLabel = function () { var n = Math.max(0, (model.floors || []).length - 1); return st.all ? T.all : (T.floor + " " + (Math.min(st.floor, n) + 1)); };
    var menuClose = function () { try { if (fmenu) fmenu.style.display = "none"; } catch (e) { if (typeof __sw === "function") __sw(e); } };
    var menuToggle = function () {
      if (!fmenu || !fsel) return;
      if (fmenu.style.display !== "none") { menuClose(); return; }
      fmenu.innerHTML = "";
      var items = (model.floors || []).map(function (f, i) { return { v: String(i), t: T.floor + " " + (i + 1) }; });
      items.push({ v: "all", t: T.all });
      var cur = st.all ? "all" : String(st.floor);
      items.forEach(function (it) {
        var b = document.createElement("button"); b.type = "button";
        b.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;min-height:42px;padding:0 10px;border-radius:9px;border:0;background:" + (it.v === cur ? "#12252b" : "transparent") + ";color:#e9eef5;font-size:13.5px;text-align:start";
        var t1 = document.createElement("span"); t1.textContent = it.t;
        var t2 = document.createElement("span"); t2.textContent = it.v === cur ? "\u2713" : ""; t2.style.cssText = "color:#2fe0b8;font-weight:800";
        b.append(t1, t2);
        var pick = function (ev) { try { ev.stopPropagation(); ev.preventDefault(); } catch (e) { if (typeof __sw === "function") __sw(e); }
          if (it.v === "all") { st.all = true; } else { st.all = false; st.floor = +it.v; }
          try { fsel.textContent = floorLabel() + " \u25BE"; } catch (e2) { if (typeof __sw === "function") __sw(e2); }
          menuClose(); rebuild(); };
        b.addEventListener("pointerdown", pick);
        b.onclick = pick;
        fmenu.appendChild(b);
      });
      try {
        var rb = fsel.getBoundingClientRect(), rw = wrap.getBoundingClientRect(), ft = foot.getBoundingClientRect().top;
        var maxH = Math.max(120, Math.min(320, ft - rb.bottom - 16));
        fmenu.style.maxHeight = maxH + "px"; fmenu.style.overflowY = "auto";
        fmenu.style.top = Math.round(rb.bottom - rw.top + 6) + "px";
        fmenu.style.left = Math.round(Math.max(8, Math.min(rb.left - rw.left, rw.width - 168))) + "px";
      } catch (e3) { if (typeof __sw === "function") __sw(e3); }
      fmenu.style.display = "block";
    };
    if (model.floors.length > 0) {   /* 0.31.458: the storey control is on screen even for one storey, so «كل الأدوار» can never silently be absent */
      /* 0.31.466 (his picture on 465: the storey control opened the phone's own white list with blue radio buttons,
         over the height slider and the row). It is an in-app menu now, anchored under the header control, drawn in the
         view's own colours, and capped so it can never reach the slider or the button row. */
      fsel = document.createElement("button"); fsel.type = "button"; fsel.id = "osa3d_floor";
      fsel.style.cssText = "min-height:38px;padding:0 12px;border-radius:10px;border:1px solid #2a313d;background:#1f2530;color:#e9eef5;font-size:13px;display:flex;align-items:center;gap:6px";
      fsel.textContent = floorLabel() + " \u25BE";
      fmenu = el("div", "position:absolute;display:none;background:#1f2530;border:1px solid #2a313d;border-radius:12px;padding:6px;box-shadow:0 10px 30px #000a;z-index:60;min-width:150px");
      fmenu.id = "osa3d_floormenu";
      try { bar.insertBefore(fsel, xb); } catch (e3) { foot.appendChild(fsel); }
      try { wrap.appendChild(fmenu); } catch (e4) { if (typeof __sw === "function") __sw(e4); }
    }
    wrap.append(bar, stage, foot);
    document.body.appendChild(wrap);
    /* 0.31.461 (his picture on 460: the whole bottom row of this view sat behind the command bar). The view is a
       full-screen overlay and the command bar is fixed on top of it, so the row has to be lifted by the bar's own
       measured height instead of being drawn underneath it. */
    try {
      var _bw = document.getElementById("botwrap");
      var _bh = _bw ? Math.round(_bw.getBoundingClientRect().height) : 0;
      if (_bh > 0) wrap.style.paddingBottom = (_bh + 10) + "px";
    } catch (e6) { if (typeof __sw === "function") __sw(e6); }

    var view;
    try { view = new Viewer(cv, o); }
    catch (e) {
      sayIt("3D: " + e.message);
      wrap.remove(); return null;
    }
    /* 0.31.454 (his ask: the next visual question - a door, a corner, a stair - should be photographed, not described):
       a test-only hook that puts the camera where the question is and redraws. It reads with no argument, writes with
       {yaw, pitch, dist, target}, and it never touches the app's own gestures. Name for the tester: OSA3D.cam(...). */
    OSA3D.cam = function (c) {
      try {
        var snap = function () { return { yaw: view.cam.yaw, pitch: view.cam.pitch, dist: view.cam.dist, target: view.cam.target.slice() }; };
        if (!c) return snap();
        if (c.yaw != null) view.cam.yaw = +c.yaw;
        if (c.pitch != null) view.cam.pitch = Math.max(0.08, Math.min(1.53, +c.pitch));
        if (c.dist != null) view.cam.dist = Math.max(0.5, +c.dist);
        if (c.target) view.cam.target = [+c.target[0], +c.target[1], +c.target[2]];
        view.dirty = true; try { view.draw(); } catch (e2) { if (typeof __sw === "function") __sw(e2); }
        return snap();
      } catch (e) { return "ERR " + ((e && e.message) || e); }
    };
    var rebuild = function () {
      var sel = st.all ? model.floors.map(function (f, i) { return i; }) : [st.floor];
      var _cut = st.inside ? [view.cam.target[0], view.cam.target[1], view.cam.target[2], 2.6] : null;
      var mesh = OSA3D.mesh(model, { height: st.height, roof: st.roof, sel: sel, slab: o.slab, doorH: o.doorH, sill: o.sill, head: o.head, roofT: o.roofT, cut: _cut });
      view.setMesh(mesh);
      var nw = 0, no = 0;
      sel.forEach(function (i) {
        var f = model.floors[i];
        nw += f.walls.length + (f.polys || []).length;
        f.walls.forEach(function (w) { no += w.ops.length; });
        (f.polys || []).forEach(function (p) { no += p.ops.length; });
      });
      info.textContent = nw + " " + T.walls + " · " + no + " " + T.openings + " · " + fmt(st.height) + " m";
    };
    rebuild();

    var loop = function () { if (view.dirty) view.draw(); CUR && (CUR.raf = requestAnimationFrame(loop)); };
    CUR = { wrap: wrap, view: view, raf: requestAnimationFrame(loop) };
    /* 0.31.459: the rail covered the right end of this view's own bottom row; it steps aside while the view is open. */
    try { document.body.classList.add("osa3dopen"); } catch (e0) { if (typeof __sw === "function") __sw(e0); }

    /* --- camera controls --- */
    var ptrs = new Map(), last2 = null;
    var pos = function (e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    var pinch = function () {
      var a = []; ptrs.forEach(function (v) { a.push(v); });
      if (a.length < 2) { last2 = null; return null; }
      return { d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), mx: (a[0].x + a[1].x) / 2, my: (a[0].y + a[1].y) / 2 };
    };
    var onDown = function (e) {
      cv.setPointerCapture && cv.setPointerCapture(e.pointerId);
      ptrs.set(e.pointerId, pos(e)); last2 = pinch(); e.preventDefault();
    };
    var onMove = function (e) {
      if (!ptrs.has(e.pointerId)) return;
      var prev = ptrs.get(e.pointerId), now = pos(e);
      ptrs.set(e.pointerId, now);
      var cam = view.cam;
      if (ptrs.size === 1) {
        cam.yaw -= (now.x - prev.x) * 0.01;
        cam.pitch = clamp(cam.pitch + (now.y - prev.y) * 0.008, 0.08, 1.53);
      } else if (ptrs.size >= 2) {
        var p2 = pinch(); if (p2 && last2) {
          if (last2.d > 4 && p2.d > 4) cam.dist = clamp(cam.dist * last2.d / p2.d, 0.2, 5000);
          var h = cv.clientHeight || 1, k = cam.dist * 2 * Math.tan(Math.PI / 8) / h;
          var dx = (p2.mx - last2.mx) * k, dy = (p2.my - last2.my) * k;
          var cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
          cam.target[0] -= (-dx * cy + dy * sy * Math.sin(cam.pitch)) * 0.9;
          cam.target[1] -= (dx * sy + dy * cy * Math.sin(cam.pitch)) * 0.9;
          cam.target[2] += dy * Math.cos(cam.pitch);
        }
        last2 = p2;
      }
      view.dirty = true; e.preventDefault();
    };
    var onUp = function (e) { ptrs.delete(e.pointerId); last2 = pinch(); };
    var onWheel = function (e) {
      e.preventDefault();
      view.cam.dist = clamp(view.cam.dist * Math.exp(e.deltaY * 0.0012), 0.2, 5000);
      view.dirty = true;
    };
    cv.addEventListener("pointerdown", onDown);
    cv.addEventListener("pointermove", onMove);
    cv.addEventListener("pointerup", onUp);
    cv.addEventListener("pointercancel", onUp);
    cv.addEventListener("wheel", onWheel, { passive: false });

    bIso.onclick = function () { view.cam.yaw = -0.62; view.cam.pitch = 0.62; view.fit(); };
    bTop.onclick = function () { view.cam.yaw = 0; view.cam.pitch = 1.52; view.fit(); };
    bFit.onclick = function () { view.fit(); };
    bRoof.onclick = function () {
      st.roof = !st.roof;
      bRoof.style.background = st.roof ? "#14a98a" : "#1f2530";
      bRoof.style.color = st.roof ? "#04111f" : "#e9eef5";
      rebuild();
    };
    hIn.oninput = function () { st.height = +hIn.value; hOut.textContent = fmt(st.height); rebuild(); };
    if (fsel) {
      fsel.onclick = function (ev) { try { ev.stopPropagation(); } catch (e) { if (typeof __sw === "function") __sw(e); } menuToggle(); };
      fmenu.addEventListener("pointerdown", function (ev) { try { ev.stopPropagation(); } catch (e) { if (typeof __sw === "function") __sw(e); } });
      /* the outside-tap close must not eat the tap that picks an item: measured on 0.31.466, the capture listener
         closed the menu on touch-down, so the pick never landed and the control kept saying «الدور 1». */
      document.addEventListener("pointerdown", function (ev) { try { if (fmenu && (fmenu.contains(ev.target) || ev.target === fsel || fsel.contains(ev.target))) return; } catch (e) { if (typeof __sw === "function") __sw(e); } menuClose(); }, true);
      var mkKey = function (e) { if (e.key === "Escape" && fmenu.style.display !== "none") { menuClose(); e.stopPropagation(); e.preventDefault(); } };
      document.addEventListener("keydown", mkKey, true);
      CUR.onKey2 = mkKey;
    }
    xb.onclick = function () { OSA3D.close(); };
    var onKey = function (e) { if (e.key === "Escape") OSA3D.close(); };
    document.addEventListener("keydown", onKey);
    CUR.onKey = onKey;
    return CUR;
  };

  OSA3D.close = function () {
    if (!CUR) return;
    try { cancelAnimationFrame(CUR.raf); } catch (e) { if (typeof __sw === "function") __sw(e); }
    try { document.removeEventListener("keydown", CUR.onKey); } catch (e) { if (typeof __sw === "function") __sw(e); }
    try { CUR.wrap.remove(); } catch (e) { if (typeof __sw === "function") __sw(e); }
    try { document.body.classList.remove("osa3dopen"); } catch (e3) { if (typeof __sw === "function") __sw(e3); }
    /* 0.31.460 (his report: «مفيش عودة لل٢دى»): closing must hand the screen back to the drawing, so the rail is put back
       and the page is asked to repaint through its own resize path, which is what the app already listens for. */
    try { var _d = document.getElementById("dock"); if (_d) _d.style.display = ""; } catch (e4) { if (typeof __sw === "function") __sw(e4); }
    try { window.dispatchEvent(new Event("resize")); } catch (e5) { if (typeof __sw === "function") __sw(e5); }
    CUR = null;
  };

  /* the dock button: one entry point, styled like the app's own dock keys */
  OSA3D.attach = function () {
    var dock = document.getElementById("dock");
    if (!dock || document.getElementById("dk_3d")) return false;
    var b = document.createElement("button");
    b.className = "dk"; b.id = "dk_3d"; b.setAttribute("aria-label", lang().title);
    b.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"></path><path d="M4 7.5l8 4.5 8-4.5M12 12v9"></path></svg><span>3D</span>';
    b.onclick = function (ev) {
      if (ev) { ev.preventDefault(); ev.stopPropagation(); }   // the dock has its own delegated handler; this key is not one of its tools
      var d = null;
      try { d = (typeof doc !== "undefined" && doc) || (window.CAD && window.CAD.doc) || null; } catch (e) { d = null; }
      if (!d) { sayIt(lang().none); return; }
      OSA3D.open(d);
    };
    dock.appendChild(b);
    // the app rebuilds the dock for some tools; put the key back when that happens
    if (typeof MutationObserver !== "undefined" && !OSA3D._mo) {
      OSA3D._mo = new MutationObserver(function () { if (!document.getElementById("dk_3d")) OSA3D.attach(); });
      OSA3D._mo.observe(dock, { childList: true });
    }
    return true;
  };
  /* merged into the tools menu: no dock key (see MERGE-3D.md) */
  OSA3D.notABuilding = notABuilding;
  OSA3D.unitOf = unitOf; OSA3D.setUnit = setUnit; OSA3D.isWallBand = isWallBand;
  OSA3D.unit = function () { return { scale: UNIT, code: UNIT_CODE, assumed: UNIT_ASSUMED, msg: UNIT_MSG }; };
  OSA3D._dbg = { rectOf: rectOf, collect: collect, lineGroups: lineGroups, runsOf: runsOf, gapKind: gapKind, splitFloors: splitFloors, hull: hull };
  if (typeof module !== "undefined" && module.exports) module.exports = OSA3D;
  root.OSA3D = OSA3D;
})(typeof window !== "undefined" ? window : globalThis);
