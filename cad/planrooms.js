/* planrooms.js - the rooms a drawing actually has, read from the drawing.
 *
 * 0.31.557 (main, 21/12, from the independent harness: "المطلوب إن التصميم الإنشائي يشتغل على أوض الرسمة نفسها
 * بأبعادها ومساحاتها"). Until now the structural design took its rooms from BLDGEN.layout, a synthetic three-band
 * layout, while the sheet drew VILLA_PLAN - two different buildings. This module reads the room set out of the
 * drawing itself: the room labels are on the plan (name + "X m2" under it), and each room's box is found by
 * casting to the nearest wall face in the four directions from the label.
 *
 * Walls are drawn as closed rectangles (A-WALL) plus glazing lines on the wall faces (A-GLAZ). A door is a gap in
 * a wall, so faces are merged along their own line with a gap of up to DOOR metres bridged - otherwise a room's box
 * runs out through its own doorway into the next room.
 *
 * No number is invented here: the area comes from the label on the drawing, the box from the walls.
 */
(function (root) {
  "use strict";
  var DOOR = 1.25;      /* the widest gap that is an opening, not a separate room */
  var MIN_ROOM = 1.5;   /* a label box smaller than this is not a room */

  function isNum(s) { return /^[-+]?\d+(\.\d+)?$/.test(String(s).trim()); }
  function rectOf(e) {
    if (e.t !== "PL" || !e.pts || e.pts.length < 4) return null;
    var xs = e.pts.map(function (p) { return p[0]; }), ys = e.pts.map(function (p) { return p[1]; });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    if (x1 - x0 < 1e-6 || y1 - y0 < 1e-6) return null;
    return { x0: x0, x1: x1, y0: y0, y1: y1 };
  }
  /* merge intervals on the same line, bridging gaps that are openings */
  function addFace(map, key, a, b, bridge) {
    if (!(b - a > 1e-9)) return;
    (map[key] = map[key] || []).push([Math.min(a, b), Math.max(a, b)]);
  }
  function mergeFaces(map, bridge) {
    var out = {};
    Object.keys(map).forEach(function (k) {
      var a = map[k].slice().sort(function (p, q) { return p[0] - q[0]; }), m = [];
      a.forEach(function (iv) {
        if (m.length && iv[0] - m[m.length - 1][1] <= bridge) m[m.length - 1][1] = Math.max(m[m.length - 1][1], iv[1]);
        else m.push([iv[0], iv[1]]);
      });
      out[k] = m;
    });
    return out;
  }
  function faces(ents) {
    var vx = {}, hy = {};
    (ents || []).forEach(function (e) {
      if (e.l === "A-WALL") {
        var r = rectOf(e); if (!r) return;
        addFace(vx, r.x0, r.y0, r.y1); addFace(vx, r.x1, r.y0, r.y1);
        addFace(hy, r.y0, r.x0, r.x1); addFace(hy, r.y1, r.x0, r.x1);
      } else if (/^A-WALL(-EXT|-INT)?$/.test(String(e.l || "")) && e.t === "L" && e.a && e.b) {
        /* a wall drawn as a line rather than a rectangle (the generator's own plans draw A-WALL-EXT and A-WALL-INT as
           single lines): the line itself is the face. */
        var wx0 = e.a[0], wy0 = e.a[1], wx1 = e.b[0], wy1 = e.b[1];
        if (Math.abs(wy0 - wy1) < 1e-6) addFace(hy, wy0, wx0, wx1);
        else if (Math.abs(wx0 - wx1) < 1e-6) addFace(vx, wx0, wy0, wy1);
      } else if (e.l === "A-GLAZ" && e.t === "L" && e.a && e.b) {
        var ax = e.a[0], ay = e.a[1], bx = e.b[0], by = e.b[1];
        if (Math.abs(ay - by) < 1e-6) addFace(hy, ay, ax, bx); else if (Math.abs(ax - bx) < 1e-6) addFace(vx, ax, ay, by);
      }
    });
    return { vx: mergeFaces(vx, DOOR), hy: mergeFaces(hy, DOOR) };
  }
  function covers(list, at) { return (list || []).some(function (iv) { return at >= iv[0] - 1e-6 && at <= iv[1] + 1e-6; }); }
  /* nearest face strictly before / after `at` on the line whose interval holds `across` */
  function edge(map, at, across, dir) {
    var best = null;
    Object.keys(map).forEach(function (k) {
      var v = +k;
      if (dir < 0 ? !(v < at - 1e-6) : !(v > at + 1e-6)) return;
      if (!covers(map[k], across)) return;
      if (best === null || (dir < 0 ? v > best : v < best)) best = v;
    });
    return best;
  }
  /* the room labels: a name text with its "N m2" under it */
  function labels(ents) {
    var ts = (ents || []).filter(function (e) { return (e.t === "T" || e.t === "TEXT") && e.s != null && !/^A-(DIMS|TITLE)/.test(String(e.l || "")); });
    var out = [];
    ts.forEach(function (t) {
      var s = String(t.s).trim();
      if (!s || isNum(s) || /m2$/i.test(s) || /^[A-D]$/.test(s) || /^(UP|DN)$/i.test(s)) return;
      var area = null;
      ts.forEach(function (u) {
        var m = /^([\d.]+)\s*m2\b/i.exec(String(u.s || "").trim());
        if (!m) return;
        if (Math.abs(u.x - t.x) > 1.2 || Math.abs(u.y - t.y) > 0.9) return;
        area = +m[1];
      });
      if (area == null) return;
      var same = null;
      out.forEach(function (o) { if (o.area === area && Math.abs(o.x - t.x) <= 0.15 && Math.abs(o.y - t.y) <= 0.9) same = o; });
      if (same) { same.name = same.name + " " + s; same.x = (same.x + t.x) / 2; same.y = (same.y + t.y) / 2; return; }
      out.push({ name: s, area: area, x: t.x, y: t.y });
    });
    return out;
  }
  function fromFloor(floor) {
    var ents = (floor && floor.ents) || [], F = faces(ents);
    var bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity;
    ents.forEach(function (e) {
      if (e.l !== "A-WALL") return; var r = rectOf(e); if (!r) return;
      bx0 = Math.min(bx0, r.x0); bx1 = Math.max(bx1, r.x1); by0 = Math.min(by0, r.y0); by1 = Math.max(by1, r.y1);
    });
    if (!isFinite(bx0)) return { L: 0, W: 0, rooms: [], fromPlan: true };
    var rooms = [];
    labels(ents).forEach(function (l) {
      var x0 = edge(F.vx, l.x, l.y, -1), x1 = edge(F.vx, l.x, l.y, +1);
      var y0 = edge(F.hy, l.y, l.x, -1), y1 = edge(F.hy, l.y, l.x, +1);
      if (x0 == null) x0 = bx0; if (x1 == null) x1 = bx1; if (y0 == null) y0 = by0; if (y1 == null) y1 = by1;
      var w = x1 - x0, h = y1 - y0;
      if (w < MIN_ROOM || h < MIN_ROOM) return;
      if (w * h > l.area * 1.05) {
        if (w >= h) { var nw = l.area / h; if (Math.abs(l.x - x0) <= Math.abs(x1 - l.x)) x1 = x0 + nw; else x0 = x1 - nw; }
        else { var nh = l.area / w; if (Math.abs(l.y - y0) <= Math.abs(y1 - l.y)) y1 = y0 + nh; else y0 = y1 - nh; }
        w = x1 - x0; h = y1 - y0;
      }
      /* 0.31.558 (main, 21/12, harness on 557: "الأوض الجاية من الرسمة لازم تاخد الأوش الداخلية والمساحة الصافية،
         وتفضل بنفس الحقول اللي كل المستهلكين بيقروا منها"): the generated rooms carry x0/x1/y0/y1/net/band/win/door/key
         and six other places read them - the validator, the wall segments, the 3D wall faces, the bbox and the thickness.
         A plan room now carries the same fields: the box is the inside faces, the net area is the area printed on the
         plan, and no window or door is generated into a room that is already drawn with its own. */
      const X0 = +x0.toFixed(4), Y0 = +y0.toFixed(4), WW = +w.toFixed(4), HH = +h.toFixed(4);
      rooms.push({ name: l.name, area: l.area, x: X0, y: Y0, w: WW, h: HH,
        x0: X0, x1: +(X0 + WW).toFixed(4), y0: Y0, y1: +(Y0 + HH).toFixed(4),
        net: +l.area.toFixed(4), band: "F", win: false, door: false, key: l.name, inner: true, lx: l.x, ly: l.y });
    });
    /* the drawing's own structural grid: the A-GRID layer carries one line per axis (the bubbles are circles). These
       are the axes the drawing is dimensioned on, so the design uses them rather than inventing a spacing. */
    const g = gridLines(ents);
    return { L: bx1 - bx0, W: by1 - by0, x0: bx0, y0: by0, rooms: rooms, gx: g.gx, gy: g.gy, gla: glazing(ents, bx0, bx1, by0, by1), fromPlan: true, wall: outerWall(ents, bx0, bx1, by0, by1) };
  }
  /* the commonest wall rectangle thickness - the half of it is what a perimeter axis moves inward */
  function wallThickness(ents) {
    var c = {}, best = 0.25, n = 0;
    (ents || []).forEach(function (e) {
      if (e.l !== "A-WALL") return; var r = rectOf(e); if (!r) return;
      var t = Math.min(r.x1 - r.x0, r.y1 - r.y0); if (t <= 0) return;
      var k = t.toFixed(3); c[k] = (c[k] || 0) + 1; if (c[k] > n) { n = c[k]; best = +k; }
    });
    return best;
  }
  /* the wall that closes the building: the thickness of the wall rectangles that touch the plan's own boundary.
     A perimeter axis sits on that wall's centreline, not on its outer face. */
  function outerWall(ents, bx0, bx1, by0, by1) {
    var c = {}, n = 0;
    (ents || []).forEach(function (e) {
      if (e.l !== "A-WALL") return; var r = rectOf(e); if (!r) return;
      var onEdge = r.x0 <= bx0 + 1e-6 || r.x1 >= bx1 - 1e-6 || r.y0 <= by0 + 1e-6 || r.y1 >= by1 - 1e-6;
      if (!onEdge) return;
      var t = Math.min(r.x1 - r.x0, r.y1 - r.y0); if (t <= 0) return;
      var k = t.toFixed(3); c[k] = (c[k] || 0) + 1; if (c[k] > n) { n = c[k]; }
    });
    var best = 0.25, bn = 0;
    Object.keys(c).forEach(function (k) { if (c[k] > bn) { bn = c[k]; best = +k; } });
    return best;
  }
  function gridLines(ents) {
    const gx = {}, gy = {};
    (ents || []).forEach(function (e) {
      if (e.l !== "A-GRID" || e.t !== "L" || !e.a || !e.b) return;
      const ax = e.a[0], ay = e.a[1], bx = e.b[0], by = e.b[1];
      if (Math.abs(ax - bx) < 1e-6) gx[ax.toFixed(3)] = ax;
      else if (Math.abs(ay - by) < 1e-6) gy[ay.toFixed(3)] = ay;
    });
    const srt = o => Object.keys(o).map(function (k) { return o[k]; }).sort(function (p, q) { return p - q; });
    return { gx: srt(gx), gy: srt(gy) };
  }
  /* 0.31.559 (main, 21/12: "المنظور ياخد الشبابيك من طبقة A-GLAZ في المخطط نفسه بدل ما يستنتجها من الأوض").
     The windows are drawn on the plan: the A-GLAZ layer carries one line per glazed span on each face. Reading them
     here keeps the elevation tied to the drawing, not to a flag on a room. Spans on the same face that overlap or
     touch are merged; a span shorter than MIN_WIN is a fragment, not a window. */
  function glazing(ents, bx0, bx1, by0, by1) {
    var MIN_WIN = 0.4, out = { S: [], N: [], E: [], W: [] };
    (ents || []).forEach(function (e) {
      if (e.l !== "A-GLAZ" || e.t !== "L" || !e.a || !e.b) return;
      var ax = e.a[0], ay = e.a[1], bx = e.b[0], by = e.b[1];
      var side = null, a = 0, b = 0;
      if (Math.abs(ay - by) < 1e-6) { side = (ay - by0) < (by1 - ay) ? "S" : "N"; a = Math.min(ax, bx); b = Math.max(ax, bx); }
      else if (Math.abs(ax - bx) < 1e-6) { side = (ax - bx0) < (bx1 - ax) ? "W" : "E"; a = Math.min(ay, by); b = Math.max(ay, by); }
      if (!side || !(b - a > 1e-9)) return;
      out[side].push([a, b]);
    });
    Object.keys(out).forEach(function (k) {
      var a = out[k].slice().sort(function (p, q) { return p[0] - q[0]; }), m = [];
      a.forEach(function (iv) {
        if (m.length && iv[0] <= m[m.length - 1][1] + 0.05) m[m.length - 1][1] = Math.max(m[m.length - 1][1], iv[1]);
        else m.push([iv[0], iv[1]]);
      });
      out[k] = m.filter(function (iv) { return iv[1] - iv[0] >= MIN_WIN; });
    });
    return out;
  }
  var API = { fromFloor: fromFloor, outerWall: outerWall, gridLines: gridLines, glazing: glazing, faces: faces, labels: labels, wallThickness: wallThickness, DOOR: DOOR };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  root.PLANROOMS = API;
})(typeof window !== "undefined" ? window : this);
