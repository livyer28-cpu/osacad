/* =====================================================================
 * OSACAD — حصر الكميات من الرسم (Quantity take-off from drawing geometry)
 * ---------------------------------------------------------------------
 * Standalone module. No libraries, no network, works in browser + Node.
 *
 *   Browser:  <script src="takeoff.js"></script>  ->  window.OSTakeoff
 *   Node:     const OSTakeoff = require('./takeoff.js')
 *
 * WHAT THIS IS:  measurement of the drawing's geometry (lengths, areas,
 * volumes of concrete, shuttering areas) using rules the user sets per
 * layer, plus steel totals from a bar schedule the user types in.
 * WHAT THIS IS NOT: structural design. It never proposes a bar diameter,
 * a reinforcement detail, a section or a spacing. Nothing is invented:
 * a missing dimension means the line is reported as "not computed".
 * ===================================================================== */
(function (global, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else global.OSTakeoff = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';

  /* ------------------------------------------------------------------
   * 1. Units
   * ------------------------------------------------------------------ */
  var UNIT_TO_M = { mm: 0.001, cm: 0.01, dm: 0.1, m: 1, in: 0.0254, ft: 0.3048 };
  var UNIT_AR = { mm: 'مم', cm: 'سم', dm: 'دسم', m: 'م', in: 'بوصة', ft: 'قدم' };
  var UNIT_KEYS = ['mm', 'cm', 'dm', 'm', 'in', 'ft'];

  /* Element kinds. `basis` says what the geometry must supply. */
  var KINDS = [
    { id: 'slab',    ar: 'بلاطة / سقف', basis: 'area',   dims: ['thickness'] },
    { id: 'beam',    ar: 'كمرة',        basis: 'length', dims: ['width', 'height'] },
    { id: 'column',  ar: 'عمود',        basis: 'count',  dims: ['width', 'depth', 'height'] },
    { id: 'wall',    ar: 'حائط',        basis: 'length', dims: ['thickness', 'height'] },
    { id: 'shutter', ar: 'شدة فقط',     basis: 'area',   dims: ['height'] },
    { id: 'ignore',  ar: 'استبعاد',     basis: 'none',   dims: [] }
  ];
  var KIND_BY_ID = {};
  KINDS.forEach(function (k) { KIND_BY_ID[k.id] = k; });

  var AREA_SOURCES = { auto: 'تلقائي', hatch: 'الهاتش فقط', closed: 'البوليلاين المغلقة فقط' };
  var LENGTH_SOURCES = { auto: 'تلقائي', polyline: 'بوليلاين مفتوحة فقط', line: 'خطوط فقط', perimeter: 'محيط الأشكال المغلقة' };

  /* ------------------------------------------------------------------
   * 2. Small helpers
   * ------------------------------------------------------------------ */
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    if (typeof v === 'string' && v.trim() !== '') {
      var n = Number(v);
      return isFinite(n) ? n : null;
    }
    return null;
  }

  function firstNum() {
    for (var i = 0; i < arguments.length; i++) {
      var v = num(arguments[i]);
      if (v !== null) return v;
    }
    return null;
  }

  function fmt(n, d) {
    if (n === null || n === undefined || !isFinite(n)) return '—';
    d = (d === undefined) ? 3 : d;
    var s = n.toFixed(d);
    if (s.indexOf('.') >= 0) s = s.replace(/0+$/, '').replace(/\.$/, '');
    return s === '-0' ? '0' : s;
  }

  function arUnit(u) { return UNIT_AR[u] || u || '?'; }

  function uniq(a) {
    var seen = {}, out = [];
    a.forEach(function (x) { var k = String(x); if (!seen[k]) { seen[k] = 1; out.push(x); } });
    return out;
  }

  /* ------------------------------------------------------------------
   * 3. Geometry
   * ------------------------------------------------------------------ */
  function segArc(p1, p2) {
    var b = p1.bulge || 0;
    var dx = p2.x - p1.x, dy = p2.y - p1.y;
    var chord = Math.sqrt(dx * dx + dy * dy);
    if (!b) return { len: chord, area: 0 };
    var theta = 4 * Math.atan(b);
    var s = Math.sin(theta / 2);
    if (Math.abs(s) < 1e-12) return { len: chord, area: 0 };
    var r = chord / (2 * s);
    return { len: Math.abs(r * theta), area: (r * r / 2) * (theta - Math.sin(theta)) };
  }

  /* Length / perimeter / signed area of a point list, arcs (bulge) included. */
  function polyMetrics(pts, closed) {
    var n = pts.length;
    if (n < 2) return { perimeter: 0, length: 0, area: 0, signedArea: 0 };
    var perim = 0, twice = 0, arcA = 0;
    var last = closed ? n : n - 1;
    for (var i = 0; i < last; i++) {
      var a = pts[i], b = pts[(i + 1) % n];
      var m = segArc(a, b);
      perim += m.len;
      arcA += m.area;
      twice += (a.x * b.y - b.x * a.y);
    }
    var signed = closed ? (twice / 2 + arcA) : 0;
    return {
      perimeter: perim,
      length: closed ? 0 : perim,
      area: closed ? Math.abs(signed) : 0,
      signedArea: signed
    };
  }

  function bbox(pts) {
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    pts.forEach(function (p) {
      if (p.x < x0) x0 = p.x; if (p.y < y0) y0 = p.y;
      if (p.x > x1) x1 = p.x; if (p.y > y1) y1 = p.y;
    });
    if (!isFinite(x0)) return { x0: 0, y0: 0, x1: 0, y1: 0, w: 0, h: 0 };
    return { x0: x0, y0: y0, x1: x1, y1: y1, w: x1 - x0, h: y1 - y0 };
  }

  /* Even-odd ray casting on the chord polygon (arcs are not needed for this). */
  function pointInPolygon(pt, pts) {
    var inside = false;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      var xi = pts[i].x, yi = pts[i].y, xj = pts[j].x, yj = pts[j].y;
      var crosses = ((yi > pt.y) !== (yj > pt.y)) &&
        (pt.x < (xj - xi) * (pt.y - yi) / ((yj - yi) || 1e-300) + xi);
      if (crosses) inside = !inside;
    }
    return inside;
  }

  /* Inside test that also understands a circle drawn as a 2-vertex bulge loop. */
  function pointInLoop(pt, pts) {
    if (pts.length === 2) {
      var dx = pts[1].x - pts[0].x, dy = pts[1].y - pts[0].y;
      var r = Math.sqrt(dx * dx + dy * dy) / 2;
      var cx = (pts[0].x + pts[1].x) / 2, cy = (pts[0].y + pts[1].y) / 2;
      var d = Math.sqrt((pt.x - cx) * (pt.x - cx) + (pt.y - cy) * (pt.y - cy));
      return d < r;
    }
    return pointInPolygon(pt, pts);
  }

  /* A point strictly inside a closed loop, used for nesting tests. */
  function interiorPoint(pts) {
    if (!pts || pts.length < 2) return null;
    if (pts.length === 2) {
      /* a full circle drawn with two bulged vertices: the centre is inside */
      return { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
    }
    var cx = 0, cy = 0;
    pts.forEach(function (p) { cx += p.x; cy += p.y; });
    var avg = { x: cx / pts.length, y: cy / pts.length };
    if (pointInLoop(avg, pts)) return avg;

    var m = polyMetrics(pts, true);
    var ccw = m.signedArea >= 0;
    var best = -1, bi = 0;
    for (var i = 0; i < pts.length; i++) {
      var a = pts[i], b = pts[(i + 1) % pts.length];
      var d = Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y));
      if (d > best) { best = d; bi = i; }
    }
    var p1 = pts[bi], p2 = pts[(bi + 1) % pts.length];
    var dx = p2.x - p1.x, dy = p2.y - p1.y, L = Math.sqrt(dx * dx + dy * dy) || 1;
    var bx = bbox(pts);
    var eps = Math.max(L, Math.sqrt(bx.w * bx.w + bx.h * bx.h)) * 1e-5;
    var nx = -dy / L, ny = dx / L;
    if (!ccw) { nx = -nx; ny = -ny; }
    var mid = { x: (p1.x + p2.x) / 2 + nx * eps, y: (p1.y + p2.y) / 2 + ny * eps };
    if (pointInLoop(mid, pts)) return mid;
    /* last resort: try the opposite side */
    var mid2 = { x: (p1.x + p2.x) / 2 - nx * eps, y: (p1.y + p2.y) / 2 - ny * eps };
    if (pointInLoop(mid2, pts)) return mid2;
    return avg;
  }

  /* Net area of a set of closed loops: even-odd nesting, holes subtracted.
   * Returns { area, outerPerimeter, loops:[{area, depth}] } */
  function netArea(loops) {
    var out = { area: 0, outerPerimeter: 0, loops: [] };
    if (!loops || !loops.length) return out;
    var items = loops.map(function (lp) {
      var m = polyMetrics(lp.pts, true);
      var ip = interiorPoint(lp.pts);
      return { pts: lp.pts, id: lp.id, area: m.area, perimeter: m.perimeter, ip: ip, depth: 0 };
    }).filter(function (it) { return it.area > 1e-12 && it.ip; });

    items.forEach(function (a) {
      items.forEach(function (b) {
        if (a === b) return;
        if (b.area <= a.area) return;
        if (pointInLoop(a.ip, b.pts)) a.depth++;
      });
    });

    items.forEach(function (it) {
      out.area += (it.depth % 2 === 0 ? it.area : -it.area);
      if (it.depth % 2 === 0) out.outerPerimeter += it.perimeter;
      out.loops.push({ id: it.id, area: it.area, depth: it.depth, perimeter: it.perimeter });
    });
    if (out.area < 0) out.area = 0;
    return out;
  }

  /* ------------------------------------------------------------------
   * 4. Entity reading — tolerant of several shapes the app may hand us
   * ------------------------------------------------------------------ */
  function entType(e) {
    return String(e.type || e.Type || e.entityType || e.kind || '').toUpperCase();
  }

  function entLayer(e) {
    var l = e.layer;
    if (l === undefined || l === null || l === '') l = e.Layer;
    if (l === undefined || l === null || l === '') l = e['8'];
    if (l === undefined || l === null || l === '') l = '0';
    return String(l);
  }

  function entId(e, i) {
    var id = e.id;
    if (id === undefined || id === null || id === '') id = e.handle;
    if (id === undefined || id === null || id === '') id = e['5'];
    if (id === undefined || id === null || id === '') id = '#' + i;
    return String(id);
  }

  function readLinePts(e) {
    var p1 = null, p2 = null;
    if (e.start || e.end) {
      p1 = e.start; p2 = e.end;
    } else if (e.p1 || e.p2) {
      p1 = e.p1; p2 = e.p2;
    } else if (Array.isArray(e.pts) && e.pts.length >= 2) {
      p1 = e.pts[0]; p2 = e.pts[1];
    } else if (Array.isArray(e.points) && e.points.length >= 2) {
      p1 = e.points[0]; p2 = e.points[1];
    }
    if (p1 && p2) {
      var a = { x: num(p1.x !== undefined ? p1.x : p1[0]), y: num(p1.y !== undefined ? p1.y : p1[1]) };
      var b = { x: num(p2.x !== undefined ? p2.x : p2[0]), y: num(p2.y !== undefined ? p2.y : p2[1]) };
      if (a.x !== null && a.y !== null && b.x !== null && b.y !== null) {
        return [{ x: a.x, y: a.y, bulge: 0 }, { x: b.x, y: b.y, bulge: 0 }];
      }
    }
    var x1 = firstNum(e.x1, e['10'], e.xa), y1 = firstNum(e.y1, e['20'], e.ya);
    var x2 = firstNum(e.x2, e['11'], e.xb), y2 = firstNum(e.y2, e['21'], e.yb);
    if (x1 !== null && y1 !== null && x2 !== null && y2 !== null) {
      return [{ x: x1, y: y1, bulge: 0 }, { x: x2, y: y2, bulge: 0 }];
    }
    return null;
  }

  function readVertices(e, notes) {
    var raw = e.vertices || e.verts || e.pts || e.points || e.coords || e.path;
    var out = [];
    if (raw && raw.length) {
      if (typeof raw[0] === 'number') {
        var step = 2;
        if (e.coordStep === 3) step = 3;
        else if (raw.length % 2 !== 0 && raw.length % 3 === 0) step = 3;
        else if (raw.length % 2 === 0 && raw.length % 3 === 0 && notes) {
          notes.push('مصفوفة أرقام: تم قراءتها كأزواج (x,y) بدون bulge');
        }
        for (var i = 0; i + 1 < raw.length; i += step) {
          out.push({ x: +raw[i], y: +raw[i + 1], bulge: step === 3 ? (+raw[i + 2] || 0) : 0 });
        }
      } else if (Array.isArray(raw[0])) {
        raw.forEach(function (a) {
          if (a.length >= 2 && num(a[0]) !== null && num(a[1]) !== null) {
            out.push({ x: +a[0], y: +a[1], bulge: a.length > 2 ? (+a[2] || 0) : 0 });
          }
        });
      } else {
        raw.forEach(function (p) {
          var x = num(p.x), y = num(p.y);
          if (x === null || y === null) return;
          out.push({ x: x, y: y, bulge: num(p.bulge) || 0 });
        });
      }
    }
    if (!out.length && Array.isArray(e['10'])) {
      var xs = e['10'], ys = e['20'] || [], bs = e['42'] || [];
      for (var j = 0; j < xs.length; j++) {
        out.push({ x: +xs[j], y: +(ys[j] || 0), bulge: bs[j] ? +bs[j] : 0 });
      }
    }
    return out;
  }

  function isClosedFlag(e) {
    if (e.closed === true || e.closed === 1 || e.closed === '1') return true;
    if (typeof e.closed === 'boolean') return e.closed;
    var flag = firstNum(e.flags, e['70'], e.closedFlag);
    if (flag !== null && (Math.floor(flag) & 1) === 1) return true;
    return false;
  }

  function readInsert(e) {
    var name = e.block || e.blockName || e.name || e['2'];
    var x = firstNum(e.x, e['10']);
    var y = firstNum(e.y, e['20']);
    if (e.insertionPoint) { x = firstNum(e.insertionPoint.x, x); y = firstNum(e.insertionPoint.y, y); }
    if (x === null || y === null) return null;
    var sx = firstNum(e.sx, e['41'], e.scaleX);
    var sy = firstNum(e.sy, e['42'], e.scaleY);
    if (typeof e.scale === 'number') { if (sx === null) sx = e.scale; if (sy === null) sy = e.scale; }
    if (Array.isArray(e.scale)) { if (sx === null) sx = num(e.scale[0]); if (sy === null) sy = num(e.scale[1]); }
    if (sx === null) sx = 1;
    if (sy === null) sy = sx;
    var rot = firstNum(e.rotationDeg, e.rotation, e.rot, e['50']);
    if (rot === null) rot = 0;
    return { block: name ? String(name) : '', x: x, y: y, sx: sx, sy: sy, rotation: rot };
  }

  /* 0.31.532 (main's decision 2026-12-20, from the measurement on his sheet): his columns are drawn as separate lines,
     not closed polylines, so they can only be counted by joining the lines end to end. At a 1 mm tolerance his S-COLS
     layer gives 265 closed loops, of which 90 are a column footprint (0.15 to 1.2 m on a side); at 5 mm and coarser the
     same lines merge into junctions and only 6 loops survive. The tolerance is therefore stated in the row, never chosen
     in silence, and a loop outside the column range is reported and not counted. */
  function assembleLineLoops(lines, tol) {
    var nodes = {}, adj = {}, edges = 0;
    /* a point arrives either as [x, y] or as { x, y } depending on the reader that produced it, and reading the wrong
       one gives NaN for every endpoint - which silently makes every line degenerate and reports "0 lines closed" */
    var px = function (p) { return Array.isArray(p) ? p[0] : (p && p.x); };
    var py = function (p) { return Array.isArray(p) ? p[1] : (p && p.y); };
    var key = function (p) { return Math.round(px(p) / tol) + ',' + Math.round(py(p) / tol); };
    (lines || []).forEach(function (L) {
      var pts = L && L.pts; if (!pts || pts.length < 2) return;
      if (!isFinite(px(pts[0])) || !isFinite(py(pts[1]))) return;
      var a = key(pts[0]), b = key(pts[1]); if (a === b) return;
      edges++;
      (adj[a] = adj[a] || []).push(b); (adj[b] = adj[b] || []).push(a);
      nodes[a] = [px(pts[0]), py(pts[0])]; nodes[b] = [px(pts[1]), py(pts[1])];
    });
    var seen = {}, loops = [], openRuns = 0;
    Object.keys(adj).forEach(function (st) {
      if (seen[st]) return;
      var stack = [st], comp = [], deg2 = true;
      while (stack.length) { var v = stack.pop(); if (seen[v]) continue; seen[v] = 1; comp.push(v);
        if ((adj[v] || []).length !== 2) deg2 = false;
        (adj[v] || []).forEach(function (w) { if (!seen[w]) stack.push(w); }); }
      if (deg2 && comp.length >= 3) {
        var xs = comp.map(function (v) { return nodes[v][0]; }), ys = comp.map(function (v) { return nodes[v][1]; });
        var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
        loops.push({ w: x1 - x0, h: y1 - y0, n: comp.length });
      } else openRuns++;
    });
    return { loops: loops, openRuns: openRuns, edges: edges, tol: tol };
  }
  function readHatchLoops(e, notes) {
    var paths = e.loops || e.paths || e.boundary || e.boundaries || e.boundaryPaths;
    var loops = [];
    if (!paths || !paths.length) return loops;
    paths.forEach(function (p, i) {
      var pts = null;
      if (Array.isArray(p)) {
        pts = readVertices({ pts: p }, notes);
      } else if (p) {
        pts = readVertices({
          vertices: p.vertices, pts: p.pts, points: p.points, coords: p.coords,
          coordStep: p.coordStep, '10': p['10'], '20': p['20'], '42': p['42']
        }, notes);
      }
      if (pts && pts.length >= 3) loops.push({ id: 'h' + i, pts: pts });
    });
    return loops;
  }

  /* One raw entity -> normalized record */
  function normalizeEntity(e, idx, notes) {
    var type = entType(e);
    var rec = {
      id: entId(e, idx),
      type: type,
      layer: entLayer(e),
      kind: 'unsupported',
      pts: null,
      closed: false,
      hatch: null,
      insert: null,
      text: null
    };

    if (type === 'LINE' || type === 'LWPOLYLINE' || type === 'POLYLINE' || type === 'SPLINE' ||
        type === 'CIRCLE' || type === 'ARC' || type === 'ELLIPSE' || type === 'HATCH' ||
        type === 'INSERT' || type === 'TEXT' || type === 'MTEXT' || type === 'ATTRIB' ||
        type === 'DIMENSION' || type === 'LEADER' || type === 'MLEADER' || type === 'POINT' ||
        type === 'XLINE' || type === 'RAY' || type === 'SOLID' || type === '3DFACE' ||
        type === 'VIEWPORT' || type === 'IMAGE' || type === 'WIPEOUT' || type === 'MESH') {
      rec.type = type;
    }

    if (type === 'LINE') {
      var lp = readLinePts(e);
      if (lp) { rec.kind = 'line'; rec.pts = lp; }
      else { rec.kind = 'unsupported'; rec.reason = 'خط بدون نقطتين'; }
      return rec;
    }

    if (type === 'LWPOLYLINE' || type === 'POLYLINE' || type === 'SPLINE' || type === 'ELLIPSE') {
      var vs = readVertices(e, notes);
      if (vs.length >= 2) {
        rec.kind = 'polyline';
        rec.pts = vs;
        rec.closed = isClosedFlag(e);
        if (type === 'SPLINE' || type === 'ELLIPSE') {
          rec.kind = 'unsupported';
          rec.reason = type === 'SPLINE'
            ? 'سبلاين: مش مدعوم في الحصر (الشكل مش بوليلاين)'
            : 'إهليلج: مش مدعوم في الحصر';
        }
      } else {
        rec.kind = 'unsupported';
        rec.reason = 'بوليلاين بدون نقاط كافية';
      }
      return rec;
    }

    if (type === 'CIRCLE') {
      var cx = firstNum(e.cx, e.centerX, e.x, e['10']);
      var cy = firstNum(e.cy, e.centerY, e.y, e['20']);
      if (e.center) { cx = firstNum(e.center.x, cx); cy = firstNum(e.center.y, cy); }
      var r = firstNum(e.r, e.radius, e['40']);
      if (cx === null || cy === null || r === null || r <= 0) {
        rec.kind = 'unsupported'; rec.reason = 'دائرة بدون مركز أو نصف قطر';
        return rec;
      }
      rec.kind = 'polyline';
      rec.closed = true;
      rec.pts = [
        { x: cx + r, y: cy, bulge: 1 },
        { x: cx - r, y: cy, bulge: 1 }
      ];
      rec.radius = r;
      return rec;
    }

    if (type === 'ARC') {
      var acx = firstNum(e.cx, e.centerX, e.x, e['10']);
      var acy = firstNum(e.cy, e.centerY, e.y, e['20']);
      if (e.center) { acx = firstNum(e.center.x, acx); acy = firstNum(e.center.y, acy); }
      var ar = firstNum(e.r, e.radius, e['40']);
      var a0 = firstNum(e.startAngle, e.a0, e['50']);
      var a1 = firstNum(e.endAngle, e.a1, e['51']);
      if (acx === null || acy === null || ar === null || a0 === null || a1 === null) {
        rec.kind = 'unsupported'; rec.reason = 'قوس بدون بيانات كاملة';
        return rec;
      }
      var sweep = a1 - a0;
      while (sweep <= 0) sweep += 360;
      rec.kind = 'arc';
      rec.arc = { x: acx, y: acy, r: ar, sweepDeg: sweep };
      return rec;
    }

    if (type === 'HATCH') {
      var loops = readHatchLoops(e, notes);
      if (loops.length) { rec.kind = 'hatch'; rec.hatch = { loops: loops }; }
      else {
        rec.kind = 'unsupported';
        rec.reason = 'هاتش بدون حدود (boundary) — المساحة مش مقاسة';
      }
      return rec;
    }

    if (type === 'INSERT') {
      var ins = readInsert(e);
      if (ins && ins.block) { rec.kind = 'insert'; rec.insert = ins; }
      else {
        rec.kind = 'unsupported';
        rec.reason = ins ? 'بلوك بدون اسم' : 'بلوك بدون نقطة إدخال';
      }
      return rec;
    }

    if (type === 'TEXT' || type === 'MTEXT' || type === 'ATTRIB') {
      rec.kind = 'text';
      rec.text = e.text !== undefined ? e.text : (e.value !== undefined ? e.value : e.string);
      return rec;
    }

    rec.kind = 'unsupported';
    rec.reason = type ? ('نوع غير مدعوم: ' + type) : 'عنصر بدون نوع';
    return rec;
  }

  /* ------------------------------------------------------------------
   * 5. Block references (INSERT) — expand with scale/rotation
   * ------------------------------------------------------------------ */
  function applyInsert(rec, ins) {
    var rad = (ins.rotation || 0) * Math.PI / 180;
    var cs = Math.cos(rad), sn = Math.sin(rad);
    var flip = (ins.sx * ins.sy) < 0 ? -1 : 1;

    function tx(p) {
      var x = p.x * ins.sx, y = p.y * ins.sy;
      return {
        x: ins.x + x * cs - y * sn,
        y: ins.y + x * sn + y * cs,
        bulge: (p.bulge || 0) * flip
      };
    }

    var out = {
      id: rec.id, type: rec.type, layer: rec.layer, kind: rec.kind,
      closed: rec.closed, text: rec.text, reason: rec.reason, radius: rec.radius
    };
    if (rec.pts) out.pts = rec.pts.map(tx);
    if (rec.hatch) {
      out.hatch = {
        loops: rec.hatch.loops.map(function (lp) {
          return { id: lp.id, pts: lp.pts.map(tx) };
        })
      };
    }
    if (rec.insert) {
      var p = tx({ x: rec.insert.x, y: rec.insert.y });
      out.insert = {
        block: rec.insert.block,
        x: p.x, y: p.y,
        sx: rec.insert.sx * ins.sx,
        sy: rec.insert.sy * ins.sy,
        rotation: rec.insert.rotation + (ins.rotation || 0)
      };
    }
    if (rec.arc) {
      var c = tx({ x: rec.arc.x, y: rec.arc.y });
      out.arc = {
        x: c.x, y: c.y,
        r: rec.arc.r * Math.abs(ins.sx || 1),
        sweepDeg: rec.arc.sweepDeg * (flip < 0 ? -1 : 1)
      };
    }
    return out;
  }

  function blockEntities(blocks, name) {
    if (!blocks || !name) return null;
    var def = blocks[name];
    if (!def && blocks[String(name).toUpperCase()]) def = blocks[String(name).toUpperCase()];
    if (!def) return null;
    if (Array.isArray(def)) return def;
    if (Array.isArray(def.entities)) return def.entities;
    return null;
  }

  /* Flatten inserts into real geometry, keeping a record of every insert. */
  function expandInserts(records, blocks, normFn) {
    normFn = normFn || function (raw, idx, notes) { return normalizeEntity(raw, idx, notes); };
    var flat = [], inserts = [], issues = [];

    function walk(rec, depth, chain) {
      if (rec.kind === 'insert') {
        if (depth === 0) {
          inserts.push({ id: rec.id, layer: rec.layer, block: rec.insert.block });
        }
        var kids = blockEntities(blocks, rec.insert.block);
        if (!kids) {
          issues.push({ id: rec.id, layer: rec.layer, msg: 'بلوك غير موجود في تعريفات البلوكات: ' + rec.insert.block });
          return;
        }
        if (depth >= 8) {
          issues.push({ id: rec.id, layer: rec.layer, msg: 'تداخل بلوكات أعمق من 8 مستويات — تم الوقوف' });
          return;
        }
        if (chain.indexOf(rec.insert.block) >= 0) {
          issues.push({ id: rec.id, layer: rec.layer, msg: 'بلوك بيدخل نفسه (تكرار دائري): ' + rec.insert.block });
          return;
        }
        var notes = [];
        kids.forEach(function (k, i) {
          var child = normFn(k, i, notes);
          var placed = applyInsert(child, rec.insert);
          if (!placed.layer || placed.layer === '0') placed.layer = rec.layer;
          walk(placed, depth + 1, chain.concat([rec.insert.block]));
        });
        return;
      }
      flat.push(rec);
    }

    records.forEach(function (r) { walk(r, 0, []); });
    return { entities: flat, inserts: inserts, issues: issues };
  }

  /* ------------------------------------------------------------------
   * 6. Per-layer measurement (pure geometry, no rules yet)
   * ------------------------------------------------------------------ */
  function measureLayer(entities, inserts) {
    var out = {
      closedLoops: [],     /* closed polylines + circles */
      hatchGroups: [],     /* each hatch with its own loops */
      lines: [],           /* straight LINEs */
      openPolylines: [],   /* open polylines / arcs */
      insertIds: [],
      textIds: [],
      unsupported: [],
      counts: { line: 0, polyline: 0, closed: 0, hatch: 0, insert: 0, text: 0, unsupported: 0 }
    };

    /* 0.31.527 (main, 20/12): per layer, what was measured and by which entity type, so a row can be argued with
       instead of taken on trust. A surveyor who sees "arcs: 8400, 12.4 km; lines: 191, 0.06 km" can challenge a number;
       one who sees 342 km cannot. */
    out.byType = {};
    var _T = function (k, len) { var t = out.byType[k] || (out.byType[k] = { n: 0, len: 0 }); t.n++; if (isFinite(len)) t.len += len; };

    entities.forEach(function (e) {
      if (e.kind === 'line') {
        var m = polyMetrics(e.pts, false);
        _T('line', m.length);
        out.lines.push({ id: e.id, len: m.length, pts: e.pts });
        out.counts.line++;
        out.counts.polyline++;
      } else if (e.kind === 'polyline') {
        if (e.closed) {
          out.closedLoops.push({ id: e.id, pts: e.pts });
          out.counts.closed++;
        } else {
          var om = polyMetrics(e.pts, false);
          _T('polyline', om.length);
          out.openPolylines.push({ id: e.id, len: om.length, perimeter: om.perimeter });
          out.counts.polyline++;
        }
      } else if (e.kind === 'arc') {
        var arcLen = Math.abs(e.arc.r * e.arc.sweepDeg * Math.PI / 180);
        _T('arc', arcLen);
        out.openPolylines.push({ id: e.id, len: arcLen, perimeter: arcLen, isArc: true });
      } else if (e.kind === 'hatch') {
        out.hatchGroups.push({ id: e.id, loops: e.hatch.loops });
        _T('hatch', 0);
        out.counts.hatch++;
      } else if (e.kind === 'text') {
        out.textIds.push(e.id);
        out.counts.text++;
      } else {
        out.unsupported.push({ id: e.id, type: e.type, reason: e.reason || 'غير مدعوم' });
        out.counts.unsupported++;
      }
    });

    inserts.forEach(function (ins) {
      out.insertIds.push(ins.id);
      out.counts.insert++;
    });

    return out;
  }

  /* Areas in drawing units, honouring the chosen area source. */
  function layerArea(meas, areaSource) {
    var hatchLoops = [];
    meas.hatchGroups.forEach(function (g) {
      var na = netArea(g.loops);
      hatchLoops.push({ id: g.id, net: na });
    });
    var hatchArea = 0, hatchPerim = 0;
    hatchLoops.forEach(function (h) { hatchArea += h.net.area; hatchPerim += h.net.outerPerimeter; });

    var closedNet = netArea(meas.closedLoops);

    var src = areaSource;
    if (src === 'auto') src = meas.hatchGroups.length ? 'hatch' : 'closed';
    if (src === 'hatch' && !meas.hatchGroups.length) src = 'closed';
    if (src === 'closed' && !meas.closedLoops.length && meas.hatchGroups.length) src = 'hatch';

    var res = {
      source: src,
      area: src === 'hatch' ? hatchArea : closedNet.area,
      outerPerimeter: src === 'hatch' ? hatchPerim : closedNet.outerPerimeter,
      closedArea: closedNet.area,
      hatchArea: hatchArea,
      hatchGroups: hatchLoops.length,
      closedLoops: closedNet.loops,
      holes: closedNet.loops.filter(function (l) { return l.depth % 2 === 1; })
        .concat(src === 'hatch' ? [] : [])
    };
    return res;
  }

  function layerLength(meas, lengthSource, allowPerimeter) {
    var src = lengthSource;
    if (src === 'auto') {
      /* 0.31.533 (measured on his sheet 2026-12-20): the old order preferred open polylines and arcs over lines, so
         S-FNDN reported 201.76 m from 106 arcs while its 1,149 lines carry 6,466.77 m - a row that looks measured and
         is 3% of the layer. The source is now the population that actually carries the layer's length. */
      var polyLen = 0; (meas.openPolylines || []).forEach(function (o) { polyLen += (o.len || 0); });
      var lineLen = 0; (meas.lines || []).forEach(function (l) { lineLen += (l.len || 0); });
      if (polyLen > 0 && lineLen > 0) src = (lineLen > polyLen) ? 'line' : 'polyline';
      else if (polyLen > 0) src = 'polyline';
      else if (lineLen > 0) src = 'line';
      else if (allowPerimeter && meas.closedLoops.length) src = 'perimeter';
      else src = 'polyline';
    }
    if (src === 'polyline' && !meas.openPolylines.length && meas.lines.length) src = 'line';
    if (src === 'line' && !meas.lines.length && meas.openPolylines.length) src = 'polyline';
    if (src === 'perimeter' && !meas.closedLoops.length) {
      src = meas.openPolylines.length ? 'polyline' : 'line';
    }
    if (src === 'perimeter' && !allowPerimeter) src = meas.openPolylines.length ? 'polyline' : 'line';

    if (src === 'perimeter') {
      var net = netArea(meas.closedLoops);
      var outer = net.loops.filter(function (l) { return l.depth % 2 === 0; });
      return {
        source: 'perimeter',
        length: net.outerPerimeter,
        ids: outer.map(function (l) { return l.id; }),
        count: outer.length
      };
    }

    var set = src === 'polyline' ? meas.openPolylines : meas.lines;
    var total = 0;
    var ids = [];
    set.forEach(function (s) { total += s.len; ids.push(s.id); });
    return { source: src, length: total, ids: ids, count: set.length };
  }

  /* ------------------------------------------------------------------
   * 7. Layer rules
   * ------------------------------------------------------------------ */
  function emptyRule(layer) {
    return {
      layer: layer === undefined ? '' : layer,
      kind: 'ignore',
      unit: 'm',            /* unit of the drawing's coordinates on this layer */
      sizeUnit: 'mm',       /* unit of the numbers the user types below */
      areaSource: 'auto',
      lengthSource: 'auto',
      thickness: null,
      width: null,
      depth: null,
      height: null,
      faces: { sides: 0, bottom: false, top: false, edge: false, all: false },
      shutterBasis: 'area',
      note: ''
    };
  }

  /* 0.31.527 (main, 20/12): his 17 Dec sheet had 11 of 18 rows with no item because the takeoff was looking for
     walls, doors and windows on a foundation drawing. A default rule per specialisation, matched on the layer name, so a
     layer is measured by what it is rather than dropped for not being a wall. Only what the geometry itself supplies is
     measured - length, area, count. A volume needs a thickness, and no thickness is invented here: the row says what is
     missing instead. The first pattern that matches wins, so foundations are read before the hatch/annotation rule. */
  var DEFAULT_RULES = [
    { name: 'أساسات — قواعد/لبشة', re: /FNDN|FOUND|FOOTING|LBASHA|قواعد|لبشة/i, kind: 'slab' },
    { name: 'بلاطة/سقف', re: /SLAB|SOFFIT|سقف|بلاطة/i, kind: 'slab' },
    { name: 'أعمدة', re: /(^|[-_ ])COLS?([-_ ]|$)|COLUMN|أعمدة/i, kind: 'column' },
    { name: 'خوازيق', re: /PILE|خوازيق|خازوق/i, kind: 'column' },
    { name: 'حوائط', re: /WALL|(^|[-_ ])WAL([-_ ]|$)|حوائط|حيطة/i, kind: 'wall' },
    { name: 'كمرات', re: /BEAM|كمر/i, kind: 'beam' },
    { name: 'أعمال معدنية', re: /STEEL|METAL|حديد|معدني/i, kind: 'beam' },
    { name: 'كهربا/سباكة/ميكانيكا', re: /ELEC|PLUMB|MECH|PIPE|DUCT|CONDUIT|CABLE|كهربا|سباكة|ميكانيكا/i, kind: 'beam' },
    { name: 'طرق/بنية تحتية', re: /ROAD|PAVE|KERB|CURB|DRAIN|MANHOLE|SEWER|طريق|صرف/i, kind: 'beam' },
    { name: 'محاور/شيت/ملاحظات — استبعاد', re: /GRID|AXIS|ANNO|NOTE|TEXT|TITLE|LEGN|SYMB|MATC|DIM|HATCH|VIEWPORT|DEFPOINTS|محاور|ملاحظات/i, kind: 'ignore' }
  ];
  function defaultRule(layer, unit) {
    var l = String(layer || '');
    for (var i = 0; i < DEFAULT_RULES.length; i++) {
      if (DEFAULT_RULES[i].re.test(l)) return { rule: { layer: layer, kind: DEFAULT_RULES[i].kind, unit: unit || 'm', sizeUnit: 'mm' }, name: DEFAULT_RULES[i].name };
    }
    return null;
  }
  /* 0.31.527 (main, 20/12): the file measures itself. Every DIMENSION carries the distance it was drawn over and the
     value it prints; their ratio is the drawing's own scale, with no assumption. When the dimensions agree, that
     evidence outranks the unit in the header, which can be wrong - his sheet declares millimetres while 71 of its 72
     dimensions print metre-sized values over metre-sized distances. A refusal is for the case where the dimensions are
     absent, or disagree with each other, and then the spread is named rather than averaged. */
  function dimScale(raw, declaredUnit) {
    var rs = [], vals = [];
    (raw || []).forEach(function (r) {
      if (!r || r.type !== 'DIMENSION') return;
      var c = {}; (r.pairs || []).forEach(function (p) { c[p[0]] = p[1]; });
      var m = parseFloat(c[42]), x13 = parseFloat(c[13]), y13 = parseFloat(c[23]), x14 = parseFloat(c[14]), y14 = parseFloat(c[24]);
      if (!isFinite(m) || m <= 0 || !isFinite(x13) || !isFinite(x14)) return;
      var d = Math.hypot(x14 - x13, y14 - y13);
      if (!(d > 0)) return;
      rs.push(m / d); vals.push(m);
    });
    if (rs.length < 3) return { ok: false, count: rs.length, msg: 'الرسمة مش مقولة بمقياس معروف: مفيش قياسات كفاية فيها (' + rs.length + ')' };
    var sorted = rs.slice().sort(function (a, b) { return a - b; });
    var med = sorted[Math.floor(sorted.length / 2)];
    var near = sorted.filter(function (v) { return Math.abs(v - med) <= med * 0.05; }).length;
    var agree = near / sorted.length >= 0.9;
    vals.sort(function (a, b) { return a - b; });
    var mv = vals[Math.floor(vals.length / 2)];
    var out = { ok: true, count: sorted.length, near: near, scale: Math.round(med * 1000) / 1000, agree: agree,
      spread: [Math.round(sorted[0] * 1000) / 1000, Math.round(sorted[sorted.length - 1] * 1000) / 1000], medValue: mv, unit: null, msg: '' };
    if (!agree) { out.ok = false; out.msg = 'القياسات في الرسمة مش متفقة على مقياس: من ' + out.spread[0] + ' لـ ' + out.spread[1] + ' (' + near + ' من ' + sorted.length + ' على ' + out.scale + ')'; return out; }
    /* the ratio says 1:1 or a plot scale; the magnitude of the values says which unit they are written in */
    var implied = declaredUnit;
    if (declaredUnit === 'mm' && mv < 100) implied = 'm';
    else if (declaredUnit === 'm' && mv > 100) implied = 'mm';
    out.unit = implied;
    var W = { mm: 'مم', cm: 'سم', dm: 'دسم', m: 'متر', in: 'بوصة', ft: 'قدم' };
    var w = W[implied] || implied, wd = W[declaredUnit] || declaredUnit;
    if (implied !== declaredUnit) out.msg = 'الملف مكتوب إنه ' + wd + '، لكن ' + near + ' قياس من ' + sorted.length + ' بيقولوا إن الوحدة ' + w + ' — حسبت بال' + w;
    else out.msg = 'القياسات متفقة: مقياس 1:' + Math.round(1 / out.scale) + ' والوحدة ' + w;
    return out;
  }
  function normalizeRule(r) {
    var base = emptyRule(r && r.layer);
    if (!r) return base;
    var out = {
      layer: r.layer === undefined ? base.layer : String(r.layer),
      kind: KIND_BY_ID[r.kind] ? r.kind : 'ignore',
      unit: UNIT_TO_M[r.unit] ? r.unit : base.unit,
      sizeUnit: UNIT_TO_M[r.sizeUnit] ? r.sizeUnit : (UNIT_TO_M[r.unit] ? r.unit : base.sizeUnit),
      areaSource: AREA_SOURCES[r.areaSource] ? r.areaSource : 'auto',
      lengthSource: LENGTH_SOURCES[r.lengthSource] ? r.lengthSource : 'auto',
      thickness: num(r.thickness),
      width: num(r.width),
      depth: num(r.depth),
      height: num(r.height),
      faces: {
        sides: Math.max(0, Math.min(4, num(r.faces && r.faces.sides) === null ? 0 : Math.round(num(r.faces.sides)))),
        bottom: !!(r.faces && r.faces.bottom),
        top: !!(r.faces && r.faces.top),
        edge: !!(r.faces && r.faces.edge),
        all: !!(r.faces && r.faces.all)
      },
      shutterBasis: r.shutterBasis === 'length*height' ? 'length*height' : 'area',
      note: r.note ? String(r.note) : ''
    };
    return out;
  }

  function ruleDimsText(rule) {
    var parts = [];
    ['thickness', 'width', 'depth', 'height'].forEach(function (k) {
      if (num(rule[k]) !== null) {
        var ar = { thickness: 'السمك', width: 'العرض', depth: 'العمق', height: 'الارتفاع' }[k];
        parts.push(ar + ' ' + fmt(num(rule[k])) + ' ' + arUnit(rule.sizeUnit));
      }
    });
    return parts.join('، ');
  }

  /* ------------------------------------------------------------------
   * 8. Take-off computation
   * ------------------------------------------------------------------ */
  function dimM(rule, key) {
    var v = num(rule[key]);
    if (v === null || v <= 0) return null;
    var f = UNIT_TO_M[rule.sizeUnit];
    return f ? v * f : null;
  }

  function computeTakeoff(input) {
    input = input || {};
    var readNotes = [];
    /* optional hook: let the app map its own entity shape before we read it */
    var mapEntity = typeof input.mapEntity === 'function' ? input.mapEntity : null;
    function norm(raw, idx, notes) {
      var e = mapEntity ? mapEntity(raw) : raw;
      return normalizeEntity(e, idx, notes);
    }
    var records = (input.entities || []).map(function (e, i) { return norm(e, i, readNotes); });
    var exp = expandInserts(records, input.blocks || {}, norm);

    var rules = (input.rules || []).map(normalizeRule);
    var ruleByLayer = {};
    rules.forEach(function (r) { ruleByLayer[r.layer] = r; });

    var entsByLayer = {};
    exp.entities.forEach(function (e) {
      if (!entsByLayer[e.layer]) entsByLayer[e.layer] = [];
      entsByLayer[e.layer].push(e);
    });
    var insByLayer = {};
    exp.inserts.forEach(function (i) {
      if (!insByLayer[i.layer]) insByLayer[i.layer] = [];
      insByLayer[i.layer].push(i);
    });

    var layerNames = uniq(Object.keys(entsByLayer).concat(Object.keys(insByLayer))).sort();

    /* the drawing's own span, used to sanity-check a row whose total could not exist */
    var drawSpan = 0;
    try {
      var _dx = [], _dy = [], _ee = exp.entities || [];
      for (var _q = 0; _q < _ee.length; _q += Math.max(1, Math.floor(_ee.length / 3000))) {
        var _z = _ee[_q], _pp = [];
        if (_z.a) _pp.push(_z.a); if (_z.b) _pp.push(_z.b); if (_z.pts) _pp = _pp.concat(_z.pts);
        for (var _w = 0; _w < _pp.length; _w++) if (_pp[_w] && isFinite(_pp[_w][0]) && isFinite(_pp[_w][1])) { _dx.push(_pp[_w][0]); _dy.push(_pp[_w][1]); }
      }
      if (_dx.length) { _dx.sort(function (a, b) { return a - b; }); _dy.sort(function (a, b) { return a - b; });
        /* 5-95 percentile, not min/max: a few stray entities sit hundreds of thousands of units away in his file and
           would make every total look small by comparison. */
        var _lo = Math.floor(_dx.length * 0.05), _hi = Math.ceil(_dx.length * 0.95) - 1;
        drawSpan = Math.max(_dx[_hi] - _dx[_lo], _dy[_hi] - _dy[_lo]); }
    } catch (e) { drawSpan = 0; }

    var items = [];
    var layers = [];
    var excluded = [];
    var assumptions = [];

    /* global assumptions, always printed */
    assumptions.push('الحصر ده قياس هندسي من الرسم — مش تصميم إنشائي، ومش بيعتمد على أي كود تصميم.');
    assumptions.push('مفيش أي قيمة بتتخمن: أي بُعد مش مكتوب في القاعدة بيخلي البند "غير محسوب" ومكتوب ناقص إيه.');
    assumptions.push('وحدة الرسم بتتحدد لكل طبقة على حدة (مم/سم/م/بوصة/قدم)، وكل الأطوال والمساحات بتحول للمتر.');
    assumptions.push('أرقام السمك/العرض/العمق/الارتفاع اللي بتدخلها بتتحول بوحدة "وحدة الأبعاد" المختارة لكل طبقة.');
    assumptions.push('الطول من البوليلاين المفتوحة لو موجودة على الطبقة، وإلا من الخطوط؛ الخطوط المتوازية (حدود العنصر) مش بتتجمع لو فيه بوليلاين.');
    assumptions.push('المساحة من الهاتش لو موجود، وإلا من البوليلاين المغلقة؛ البوليلاين المغلقة المتداخلة تُخصم كفتحات (ترتيب فردي/زوجي).');
    assumptions.push('النصوص والأبعاد والبلوكات الفارغة مش بتتحسب؛ أنواع مش مدعومة بتتسجل في التقرير باسمها.');
    assumptions.push('الحديد من جدول أنت بتدخله (قطر، عدد، طول، وزن/م) — البرنامج بيجمع بس، ومش بيقترح أقطار ولا تفاصيل تسليح.');
    assumptions.push('الطبقة اللي ملهاش قاعدة بتظهر في "طبقات مستبعدة" وكمياتها مش داخلة في الإجمالي.');

    layerNames.forEach(function (layer) {
      var meas = measureLayer(entsByLayer[layer] || [], insByLayer[layer] || []);
      var rule = ruleByLayer[layer];
      var entry = {
        layer: layer,
        entityCount: (entsByLayer[layer] || []).length + (insByLayer[layer] || []).length,
        counts: meas.counts,
        byType: meas.byType || {},
        unsupported: meas.unsupported
      };

      if (!rule) {
        var _d = defaultRule(layer, input.unit);
        if (_d) { rule = normalizeRule(_d.rule); entry.defaulted = true; entry.ruleName = _d.name; }
      }
      if (!rule) {
        entry.reason = 'مفيش قاعدة للطبقة — مستبعدة';
        excluded.push(entry);
        /* 0.31.527: a layer that matches nothing is a row in the sheet, not a silent absence. */
        items.push({ itemKey: null, item: 'طبقة مش مطابقة لأي قاعدة', qty: null, unit: '', formula: '',
          layer: layer, kind: '', kindAr: '', entityCount: entry.entityCount,
          notes: ['الطبقة دي مش داخلة في الإجمالي — سمّيها باسم قياسي أو اربطها بقاعدة'] });
        return;
      }
      if (rule.kind === 'ignore') {
        entry.reason = 'القاعدة: استبعاد';
        excluded.push(entry);
        return;
      }

      var k = UNIT_TO_M[rule.unit];
      var areaInfo = layerArea(meas, rule.areaSource);
      var allowPerimeter = rule.kind === 'beam' || rule.kind === 'wall' ||
        (rule.kind === 'shutter' && rule.shutterBasis === 'length*height');
      var lenInfo = layerLength(meas, rule.lengthSource, allowPerimeter);
      var lengthM = lenInfo.length * k;
      var areaM2 = areaInfo.area * k * k;
      var count = meas.insertIds.length || meas.closedLoops.length;

      entry.rule = rule;
      entry.lengthM = lengthM;
      entry.areaM2 = areaM2;
      entry.areaSource = areaInfo.source;
      entry.lengthSource = lenInfo.source;
      entry.count = count;
      entry.countSource = meas.insertIds.length ? 'بلوكات (INSERT)' : (meas.closedLoops.length ? 'أشكال مغلقة' : 'لا يوجد');
      entry.dimsText = ruleDimsText(rule);
      layers.push(entry);

      /* 0.31.527 (main, 20/12): a row must not print a number when the geometry on that layer does not look like the
         thing the rule classified it as. His S-COLS carries 5509 lines totalling 4.9 m with a median line under a
         millimetre - stipple or exploded hatch, not columns. The test is scale-free: a layer whose median line is under
         1/200 of its own span is debris, whatever unit the drawing is in. */
      var medLine = 0, spanU = 0;
      try {
        var _L2 = (entsByLayer[layer] || []).filter(function (e) { return e.t === 'LINE' && e.a && e.b; });
        if (_L2.length >= 20) {
          var _lens = _L2.map(function (e) { return Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]); }).sort(function (a, b) { return a - b; });
          medLine = _lens[Math.floor(_lens.length / 2)];
          var _xs = [], _ys = [];
          _L2.forEach(function (e) { _xs.push(e.a[0], e.b[0]); _ys.push(e.a[1], e.b[1]); });
          _xs.sort(function (a, b) { return a - b; }); _ys.sort(function (a, b) { return a - b; });
          spanU = Math.max(_xs[_xs.length - 1] - _xs[0], _ys[_ys.length - 1] - _ys[0]);
        }
      } catch (e) { medLine = 0; spanU = 0; }
      var debris = (medLine > 0 && spanU > 0 && medLine < spanU / 200);
      /* 0.31.527 (main, 20/12: "a number that is right describes something that could exist"). A second, softer check:
         a length far beyond the drawing's own span is kept, but the row says so, so a surveyor can see it before quoting. */
      var spanAll = 0;
      try {
        var _xs2 = [], _ys2 = [], _all = entsByLayer[layer] || [];
        for (var _i = 0; _i < _all.length; _i += Math.max(1, Math.floor(_all.length / 1500))) {
          var _e = _all[_i], _p = [];
          if (_e.a) _p.push(_e.a); if (_e.b) _p.push(_e.b); if (_e.pts) _p = _p.concat(_e.pts);
          for (var _j = 0; _j < _p.length; _j++) { if (_p[_j] && isFinite(_p[_j][0])) { _xs2.push(_p[_j][0]); _ys2.push(_p[_j][1]); } }
        }
        if (_xs2.length) { _xs2.sort(function (a, b) { return a - b; }); _ys2.sort(function (a, b) { return a - b; });
          spanAll = Math.max(_xs2[_xs2.length - 1] - _xs2[0], _ys2[_ys2.length - 1] - _ys2[0]); }
      } catch (e) { spanAll = 0; }

      var layerItems = [];
      function push(o) {
        if (typeof o.qty === 'number') o.qty = roundQty(o.qty);
        /* 0.31.527 (main, 20/12): every row says how many shapes it came from. A row reading 4.78 m from 1149 lines
           tells him the measurement is wrong; a row reading 342 m from 40 columns tells him it is right. */
        if (typeof o.shapes !== 'number') o.shapes = (typeof o.entityCount === 'number') ? o.entityCount : 0;
        if (!debris && drawSpan > 0 && o.unit === 'م' && typeof o.qty === 'number') {
          var kk = UNIT_TO_M[rule.unit] || 1, spanM = drawSpan * kk;
          if (spanM > 0 && o.qty > spanM * 50) {
            o.notes = (o.notes || []).concat(['الرقم أكبر من مسقط الرسمة (' + (Math.round(spanM * 100) / 100) + ' م) بـ ' +
              Math.round(o.qty / spanM) + ' مرة — راجعه قبل ما تحاسب عليه']);
          }
        }
        if (debris && typeof o.qty === 'number') {
          o.notes = (o.notes || []).concat(['الهندسة على الطبقة دي مش شكل ' + KIND_BY_ID[rule.kind].ar +
            ': وسيط طول الخط ' + (Math.round(medLine * 1000) / 1000) + ' والطبقة عرضها ' + (Math.round(spanU * 100) / 100) +
            ' بوحدة الرسم — الرقم مش مقاس ومش داخل في الإجمالي']);
          o.qty = null;
          o.debris = true;
        }
        o.layer = layer;
        o.kind = rule.kind;
        o.kindAr = KIND_BY_ID[rule.kind].ar;
        layerItems.push(o);
      }

      /* 0.31.529 (his sheet, measured): S-COLS-TERM is 8400 arcs and 191 lines, and the arcs are not columns - the row
         printed 342 km of "column length" from them. A layer whose measurable shapes are almost all arcs, classified as a
         column layer, says what it is instead of printing a quantity. */
      var _bt = meas.byType || {};
      var _arcOnly = _bt.arc && _bt.arc.n >= 100 && (_bt.arc.n / Math.max(1, _bt.arc.n + ((_bt.line && _bt.line.n) || 0) + ((_bt.polyline && _bt.polyline.n) || 0))) >= 0.9;
      if (_arcOnly && rule.kind === 'column') {
        push({ itemKey: null, item: 'الطبقة دي أقواس مش أعمدة', qty: null, unit: 'م',
          formula: _bt.arc.n + ' قوس و ' + ((_bt.line && _bt.line.n) || 0) + ' خط',
          entityCount: _bt.arc.n, shapes: _bt.arc.n, entityIds: [],
          notes: ['مفيش أعمدة مقاسة على الطبقة دي: الشكل الغالب أقواس (نهايات/رموز)، والطول مش مقاس — راجع الطبقة قبل ما تحاسب عليها'] });
        var layerItems0 = layerItems; layerItems = layerItems0;
      } else if (lenInfo.count > 0) {
        push({
          itemKey: 'length',
          item: 'الطول المقاس',
          qty: lengthM,
          unit: 'م',
          formula: 'مجموع أطوال ' + lenInfo.count + ' عنصر = ' + fmt(lenInfo.length) + ' ' + arUnit(rule.unit) + ' ← م',
          entityCount: lenInfo.count,
          entityIds: lenInfo.ids,
          /* 0.31.533 (found comparing the rows with the drawing): the engine keeps arcs in the same list as open
             polylines, so a layer measured from 24 arcs said «بوليلاين مفتوحة» - a shape he cannot find on his sheet.
             The row now names what it actually measured. */
          notes: [lenInfo.source === 'polyline'
            ? ((meas.openPolylines.length && meas.openPolylines.every(function (o) { return o.isArc; }))
              ? 'المصدر: أقواس' + (meas.lines.length ? ' — تم تجاهل ' + meas.lines.length + ' خط على نفس الطبقة' : '')
              : 'المصدر: بوليلاين مفتوحة' + (meas.lines.length ? ' — تم تجاهل ' + meas.lines.length + ' خط على نفس الطبقة' : ''))
            : (lenInfo.source === 'perimeter'
              ? 'المصدر: محيط الأشكال المغلقة (مفيش بوليلاين مفتوحة ولا خطوط على الطبقة)'
              : 'المصدر: خطوط' + (meas.openPolylines.length ? ' — تم تجاهل ' + meas.openPolylines.length + ' بوليلاين' : ''))]
        });
      }

      /* --- measured area --- */
      if (areaInfo.area > 0) {
        var aNotes = [];
        aNotes.push(areaInfo.source === 'hatch'
          ? 'المصدر: ' + areaInfo.hatchGroups + ' هاتش'
          : 'المصدر: بوليلاين مغلقة (' + areaInfo.closedLoops.length + ' شكل)');
        if (areaInfo.holes && areaInfo.holes.length) {
          aNotes.push('تم خصم ' + areaInfo.holes.length + ' فتحة/شكل داخلي');
        }
        /* 0.31.534: an area carried by one or two shapes on a layer that has hundreds of lines is a shape, not the
           layer's area - say so instead of letting the row read as if the whole layer had been measured. */
        var _shapeCount = areaInfo.source === 'hatch' ? areaInfo.hatchGroups : areaInfo.closedLoops.length;
        if (_shapeCount > 0 && _shapeCount <= 2 && (meas.lines || []).length >= 100) {
          aNotes.push('المساحة دي جاية من ' + _shapeCount + ' شكل بس على طبقة فيها ' + meas.lines.length + ' خط — راجعها قبل ما تحاسب عليها');
        }
        if (areaInfo.source === 'hatch' && areaInfo.closedArea > 0) {
          aNotes.push('فيه بوليلاين مغلقة مساحتها ' + fmt(areaInfo.closedArea * k * k) + ' م² مش محسوبة (اتفترض إنها حدود الهاتش نفسه)');
        }
        push({
          itemKey: 'area',
          item: 'المساحة المقاسة',
          qty: areaM2,
          unit: 'م²',
          formula: 'مساحة الأشكال بوحدة الرسم (' + arUnit(rule.unit) + ') ← م²',
          entityCount: areaInfo.source === 'hatch' ? areaInfo.hatchGroups : areaInfo.closedLoops.length,
          entityIds: [],
          notes: aNotes
        });
      } else {
        /* 0.31.527: 0.00 m² on a foundations sheet is not an answer. The layer says what it has instead. */
        push({
          itemKey: null,
          item: 'مفيش مساحات مقفولة على الطبقة دي',
          qty: null,
          unit: 'م²',
          formula: '',
          entityCount: (meas.lines || []).length,
          shapes: (meas.closedLoops || []).length + (meas.hatchGroups || 0),
          entityIds: [],
          notes: ['الطبقة فيها ' + ((meas.lines || []).length) + ' خط و ' + ((meas.openPolylines || []).length) + ' بوليلاين مفتوحة، ومفيش هاتش ولا شكل مقفول — المساحة مش مقاسة'
            + ((meas.openPolylines && meas.openPolylines.length && meas.openPolylines.every(function (o) { return o.isArc; })) ? ' (الـ' + meas.openPolylines.length + ' دول أقواس، مش بوليلاين)' : '')]
        });
      }

      /* --- columns drawn as separate lines (his sheet) --- */
      var colAsm = null;
      if (rule.kind === 'column' && (meas.lines || []).length >= 20) {
        var _asm = assembleLineLoops(meas.lines, 0.001);
        var MIN = 0.15, MAX = 1.2;
        var sized = _asm.loops.filter(function (l) { return l.w >= MIN && l.w <= MAX && l.h >= MIN && l.h <= MAX; });
        var rest = _asm.loops.length - sized.length;
        colAsm = { loops: _asm.loops.length, sized: sized.length, rest: rest, openRuns: _asm.openRuns,
          area: sized.reduce(function (t, l) { return t + l.w * l.h; }, 0), tol: _asm.tol };
        if (!colAsm.loops) {
          push({ itemKey: null, item: 'ما قدرتش أقفل حدود الأعمدة', qty: null, unit: 'عدد',
            formula: _asm.edges + ' خط اتقفلوا على تسامح ١ مم',
            notes: ['الخطوط على الطبقة دي مش بتقفل حدود على تسامح ١ مم، ومفيش بوليلاين مقفولة ولا بلوكات — عدد الأعمدة مش مقاس'] });
        } else {
          push({ itemKey: 'columnLoops', item: 'أعمدة من خطوط الطبقة', qty: sized.length, unit: 'عدد',
            formula: colAsm.loops + ' حلقة مقفولة على تسامح ١ مم، منها ' + sized.length + ' في مقاس عمود (٠٫١٥–١٫٢ م للضلع)',
            entityCount: meas.lines.length, entityIds: [],
            notes: ['التسامح ١ مم: الخطوط بتتقفل عليه، وعلى ٥ مم نفس الخطوط بتلتحم في عقد والحلقات بتختفي'] });
          if (rest > 0) {
            push({ itemKey: null, item: rest + ' حلقة مش في مقاس عمود', qty: null, unit: 'عدد', formula: '',
              notes: [rest + ' حلقة على نفس الطبقة مش في مقاس عمود — ماتحسبتش'] });
          }
          push({ itemKey: 'columnFootArea', item: 'مساحة قواعد الأعمدة', qty: roundQty(colAsm.area), unit: 'م²',
            formula: 'مجموع مساحات ' + sized.length + ' قاعدة (من الحلقات المقفولة على تسامح ١ مم)',
            entityCount: sized.length, entityIds: [], notes: [] });
        }
      }

      /* --- element count (columns) --- */
      if (rule.kind === 'column' && count > 0) {
        push({
          itemKey: 'count',
          item: 'عدد العناصر',
          qty: count,
          unit: 'عدد',
          formula: meas.insertIds.length
            ? count + ' بلوك على الطبقة (كل بلوك = عمود)'
            : count + ' شكل مغلق على الطبقة',
          entityCount: meas.insertIds.length || meas.closedLoops.length,
          entityIds: meas.insertIds.slice(),
          notes: []
        });
      }

      /* --- concrete + shuttering per element kind --- */
      var t = dimM(rule, 'thickness');
      var w = dimM(rule, 'width');
      var dp = dimM(rule, 'depth');
      var h = dimM(rule, 'height');
      var f = rule.faces;

      if (rule.kind === 'slab') {
        if (t === null) {
          push({ itemKey: null, item: 'خرسانة البلاطة', qty: null, unit: 'م³',
            formula: 'المساحة × السمك', notes: ['السمك مش مُدخل في القاعدة — البند مش محسوب'] });
        } else if (areaM2 > 0) {
          push({ itemKey: 'concrete', item: 'خرسانة البلاطة', qty: areaM2 * t, unit: 'م³',
            formula: fmt(areaM2) + ' م² × ' + fmt(t) + ' م',
            entityCount: 0, entityIds: [], notes: ['السمك من القاعدة: ' + fmt(num(rule.thickness)) + ' ' + arUnit(rule.sizeUnit)] });
        }
        if (f.bottom && areaM2 > 0) {
          push({ itemKey: 'shuttering', item: 'شدة سطح سفلي', qty: areaM2, unit: 'م²',
            formula: 'نفس مساحة البلاطة = ' + fmt(areaM2) + ' م²', entityCount: 0, entityIds: [],
            notes: ['الوجه السفلي مكشوف (محدد في القاعدة)'] });
        }
        if (f.edge && areaInfo.outerPerimeter > 0 && t !== null) {
          var perimM = areaInfo.outerPerimeter * k;
          push({ itemKey: 'shuttering', item: 'شدة حواف البلاطة', qty: perimM * t, unit: 'م²',
            formula: 'المحيط الخارجي ' + fmt(perimM) + ' م × السمك ' + fmt(t) + ' م', entityCount: 0, entityIds: [],
            notes: ['محيط الأشكال الخارجية فقط (الفتحات مش داخلة)'] });
        }
      }

      if (rule.kind === 'beam') {
        if (w === null || h === null) {
          push({ itemKey: null, item: 'خرسانة الكمرات', qty: null, unit: 'م³',
            formula: 'الطول × العرض × الارتفاع',
            notes: ['ناقص: ' + (w === null ? 'العرض ' : '') + (h === null ? 'الارتفاع' : '') + ' — البند مش محسوب'] });
        } else if (lengthM > 0) {
          push({ itemKey: 'concrete', item: 'خرسانة الكمرات', qty: lengthM * w * h, unit: 'م³',
            formula: fmt(lengthM) + ' م × ' + fmt(w) + ' م × ' + fmt(h) + ' م', entityCount: 0, entityIds: [],
            notes: ['العرض ' + fmt(num(rule.width)) + ' ' + arUnit(rule.sizeUnit) + '، الارتفاع ' + fmt(num(rule.height)) + ' ' + arUnit(rule.sizeUnit)] });
        }
        var shFactor = h !== null ? h * (f.sides || 0) : 0;
        if (f.bottom) shFactor += (w || 0);
        if (f.top) shFactor += (w || 0);
        if (shFactor > 0 && lengthM > 0) {
          var facesTxt = [];
          if (f.sides) facesTxt.push(f.sides + ' جانب');
          if (f.bottom) facesTxt.push('قاع');
          if (f.top) facesTxt.push('سطح علوي');
          push({ itemKey: 'shuttering', item: 'شدة الكمرات', qty: lengthM * shFactor, unit: 'م²',
            formula: fmt(lengthM) + ' م × (' + facesTxt.join(' + ') + ') = ' + fmt(lengthM) + ' × ' + fmt(shFactor),
            entityCount: 0, entityIds: [], notes: ['الأوجه المكشوفة من القاعدة'] });
        } else if (f.sides || f.bottom || f.top) {
          push({ itemKey: null, item: 'شدة الكمرات', qty: null, unit: 'م²',
            formula: 'الطول × الأوجه المكشوفة', notes: ['ناقص الارتفاع أو العرض — الشدة مش محسوبة'] });
        }
      }

      if (rule.kind === 'column' && colAsm && colAsm.sized > 0) {
        if (h === null) {
          push({ itemKey: null, item: 'خرسانة الأعمدة', qty: null, unit: 'م³',
            formula: 'مساحة القواعد × الارتفاع',
            notes: ['الارتفاع مش معروف في الملف — المساحة محسوبة (' + fmt(roundQty(colAsm.area)) + ' م²) والحجم لأ'] });
        } else {
          push({ itemKey: 'concrete', item: 'خرسانة الأعمدة', qty: roundQty(colAsm.area * h), unit: 'م³',
            formula: fmt(roundQty(colAsm.area)) + ' م² × ' + fmt(h) + ' م', entityCount: colAsm.sized, entityIds: [],
            notes: ['المساحة من ' + colAsm.sized + ' قاعدة مقفولة على تسامح ١ مم'] });
        }
      } else if (rule.kind === 'column') {
        if (w === null || dp === null || h === null) {
          push({ itemKey: null, item: 'خرسانة الأعمدة', qty: null, unit: 'م³',
            formula: 'العدد × العرض × العمق × الارتفاع',
            notes: ['ناقص: ' + (w === null ? 'العرض ' : '') + (dp === null ? 'العمق ' : '') + (h === null ? 'الارتفاع' : '') + ' — البند مش محسوب'] });
        } else if (count > 0) {
          push({ itemKey: 'concrete', item: 'خرسانة الأعمدة', qty: count * w * dp * h, unit: 'م³',
            formula: count + ' × ' + fmt(w) + ' × ' + fmt(dp) + ' × ' + fmt(h), entityCount: count,
            entityIds: meas.insertIds.slice(), notes: ['كل بلوك على الطبقة = عمود واحد'] });
        }
        if (f.all && w !== null && dp !== null && h !== null && count > 0) {
          push({ itemKey: 'shuttering', item: 'شدة الأعمدة', qty: count * 2 * (w + dp) * h, unit: 'م²',
            formula: count + ' × 2 × (' + fmt(w) + ' + ' + fmt(dp) + ') × ' + fmt(h), entityCount: count,
            entityIds: meas.insertIds.slice(),
            notes: ['محيط المقطع كامل لكل عمود — لو عمود ملاصق لحائط لازم تخصم الوش المخفي يدويًا'] });
        } else if (f.all) {
          push({ itemKey: null, item: 'شدة الأعمدة', qty: null, unit: 'م²',
            formula: 'العدد × المحيط × الارتفاع', notes: ['ناقص العرض/العمق/الارتفاع — الشدة مش محسوبة'] });
        }
      }

      if (rule.kind === 'wall') {
        if (t === null || h === null) {
          push({ itemKey: null, item: 'خرسانة الحوائط', qty: null, unit: 'م³',
            formula: 'الطول × السمك × الارتفاع',
            notes: ['ناقص: ' + (t === null ? 'السمك ' : '') + (h === null ? 'الارتفاع' : '') + ' — البند مش محسوب'] });
        } else if (lengthM > 0) {
          push({ itemKey: 'concrete', item: 'خرسانة الحوائط', qty: lengthM * t * h, unit: 'م³',
            formula: fmt(lengthM) + ' م × ' + fmt(t) + ' م × ' + fmt(h) + ' م', entityCount: 0, entityIds: [], notes: [] });
        }
        if (f.sides && h !== null && lengthM > 0) {
          push({ itemKey: 'shuttering', item: 'شدة الحوائط', qty: lengthM * h * f.sides, unit: 'م²',
            formula: fmt(lengthM) + ' م × ' + fmt(h) + ' م × ' + f.sides + ' وش', entityCount: 0, entityIds: [],
            notes: ['عدد الأوش المكشوفة من القاعدة'] });
        }
      }

      if (rule.kind === 'shutter') {
        if (rule.shutterBasis === 'area') {
          if (areaM2 > 0) {
            push({ itemKey: 'shuttering', item: 'شدة (مساحة مقاسة)', qty: areaM2, unit: 'م²',
              formula: 'مساحة الهندسة = ' + fmt(areaM2) + ' م²', entityCount: 0, entityIds: [], notes: [] });
          } else {
            push({ itemKey: null, item: 'شدة (مساحة مقاسة)', qty: null, unit: 'م²',
              formula: 'مساحة الهندسة', notes: ['مفيش أشكال مغلقة أو هاتش على الطبقة — الشدة مش محسوبة'] });
          }
        } else {
          if (h === null) {
            push({ itemKey: null, item: 'شدة (طول × ارتفاع)', qty: null, unit: 'م²',
              formula: 'الطول × الارتفاع', notes: ['الارتفاع مش مُدخل في القاعدة'] });
          } else if (lengthM > 0) {
            push({ itemKey: 'shuttering', item: 'شدة (طول × ارتفاع)', qty: lengthM * h, unit: 'م²',
              formula: fmt(lengthM) + ' م × ' + fmt(h) + ' م', entityCount: 0, entityIds: [], notes: [] });
          }
        }
      }

      if (rule.note) {
        layerItems.forEach(function (it) { it.notes.push('ملاحظة القاعدة: ' + rule.note); });
      }

      layerItems.forEach(function (it) { items.push(it); });
    });

    /* ---- steel from the user's own bar schedule ---- */
    var steel = computeSteel(input.steel || []);

    /* ---- numbering + totals ---- */
    items.forEach(function (it, i) { it.no = i + 1; });

    var totals = {
      lengthM: roundQty(sumOf(items, 'length')),
      areaM2: roundQty(sumOf(items, 'area')),
      concreteM3: roundQty(sumOf(items, 'concrete')),
      shutteringM2: roundQty(sumOf(items, 'shuttering')),
      steelLengthM: steel.totalLengthM,
      steelWeightKg: steel.totalWeightKg
    };

    var unsupported = [];
    layers.forEach(function (l) {
      l.unsupported.forEach(function (u) { unsupported.push({ layer: l.layer, id: u.id, type: u.type, reason: u.reason }); });
    });
    excluded.forEach(function (l) {
      (l.unsupported || []).forEach(function (u) { unsupported.push({ layer: l.layer, id: u.id, type: u.type, reason: u.reason }); });
    });
    exp.issues.forEach(function (iss) {
      unsupported.push({ layer: iss.layer, id: iss.id, type: 'INSERT', reason: iss.msg });
    });
    readNotes.forEach(function (n) { assumptions.push(n); });

    /* 0.31.531 (main's instruction 2026-12-20: the sheet has to state its unit). dimScale reads the drawing's own
       DIMENSION records and says whether the declared unit agrees with what those measurements imply. It was written
       months ago and never called, so no row ever carried a unit statement. It rides on the result now. */
    var unitInfo = null;
    try { unitInfo = dimScale((input.meta && input.meta.raw) || [], (input.meta && input.meta.unit) || 'm'); } catch (ue) { unitInfo = null; }
    var result = {
      version: VERSION,
      meta: input.meta || {},
      unit: unitInfo,
      items: items,
      layers: layers,
      excluded: excluded,
      steel: steel,
      totals: totals,
      unsupported: unsupported,
      assumptions: assumptions,
      issues: exp.issues
    };
    result.report = buildReport(result);
    return result;
  }

  /* Quantities are rounded to 9 decimals so the printed number is the number. */
  function roundQty(x) {
    if (typeof x !== 'number' || !isFinite(x)) return x;
    return Math.round(x * 1e9) / 1e9;
  }

  function sumOf(items, key) {
    var t = 0;
    items.forEach(function (it) { if (it.itemKey === key && typeof it.qty === 'number') t += it.qty; });
    return t;
  }

  function computeSteel(rows) {
    var items = [], byDia = {}, totalLen = 0, totalW = 0, missing = 0;
    var list = (rows || []).filter(function (r) {
      return r && (num(r.diameter) !== null || (r.mark && String(r.mark).trim() !== ''));
    });

    list.forEach(function (r, i) {
      var d = num(r.diameter);
      var n = num(r.count);
      var L = num(r.lengthM !== undefined ? r.lengthM : r.length);
      var wpm = num(r.weightPerM);
      var notes = [];
      var len = null, wgt = null;

      if (n === null) notes.push('العدد مش مُدخل');
      if (L === null) notes.push('الطول مش مُدخل');
      if (n !== null && L !== null) len = roundQty(n * L);
      if (wpm === null) notes.push('وزن المتر مش مُدخل — الوزن مش محسوب');
      if (len !== null && wpm !== null) wgt = roundQty(len * wpm);
      if (wgt === null) missing++;

      var item = {
        no: i + 1,
        mark: r.mark ? String(r.mark) : '',
        layer: r.layer ? String(r.layer) : '',
        diameter: d,
        count: n,
        lengthM: L,
        weightPerM: wpm,
        totalLengthM: len,
        totalWeightKg: wgt,
        notes: notes
      };
      items.push(item);

      if (len !== null) totalLen += len;
      if (wgt !== null) totalW += wgt;
      var key = d === null ? 'بدون قطر' : String(d);
      if (!byDia[key]) byDia[key] = { diameter: d, totalLengthM: 0, totalWeightKg: 0, rows: 0 };
      byDia[key].rows++;
      if (len !== null) byDia[key].totalLengthM = roundQty(byDia[key].totalLengthM + len);
      if (wgt !== null) byDia[key].totalWeightKg = roundQty(byDia[key].totalWeightKg + wgt);
    });

    var groups = Object.keys(byDia).map(function (k) { return byDia[k]; })
      .sort(function (a, b) { return (a.diameter || 0) - (b.diameter || 0); });

    return {
      items: items,
      byDiameter: groups,
      totalLengthM: roundQty(totalLen),
      totalWeightKg: roundQty(totalW),
      rowsMissingWeight: missing
    };
  }

  /* ------------------------------------------------------------------
   * 9. Report — every number carries where it came from
   * ------------------------------------------------------------------ */
  function buildReport(result) {
    var lines = [];
    var m = result.meta || {};
    var head = 'حصر كميات من الرسم';
    if (m.project) head += ' — ' + m.project;
    if (m.drawing) head += ' — ' + m.drawing;
    lines.push(head);
    lines.push('='.repeat(46));
    lines.push('');

    lines.push('١) البنود');
    if (!result.items.length) {
      lines.push('   مفيش بنود محسوبة — راجع قواعد الطبقات.');
    }
    result.items.forEach(function (it) {
      var q = (typeof it.qty === 'number') ? fmt(it.qty) + ' ' + it.unit : 'غير محسوب';
      var src = it.entityCount ? ' | العناصر: ' + it.entityCount + (it.entityIds && it.entityIds.length ? ' [' + it.entityIds.slice(0, 6).join(', ') + (it.entityIds.length > 6 ? '…' : '') + ']' : '') : '';
      lines.push('   ' + it.no + ') ' + it.layer + ' — ' + it.kindAr + ' — ' + it.item + ': ' + q);
      lines.push('      المعادلة: ' + it.formula + src);
      (it.notes || []).forEach(function (n) { lines.push('      ملاحظة: ' + n); });
    });
    lines.push('');

    lines.push('٢) الإجماليات');
    lines.push('   أطوال: ' + fmt(result.totals.lengthM) + ' م');
    lines.push('   مساحات: ' + fmt(result.totals.areaM2) + ' م²');
    lines.push('   خرسانة: ' + fmt(result.totals.concreteM3) + ' م³');
    lines.push('   شدة: ' + fmt(result.totals.shutteringM2) + ' م²');
    lines.push('   حديد: ' + fmt(result.totals.steelWeightKg) + ' كجم (طول ' + fmt(result.totals.steelLengthM) + ' م)');
    if (result.steel.rowsMissingWeight) {
      lines.push('   تنبيه: ' + result.steel.rowsMissingWeight + ' سطر حديد بدون وزن/م — الطول محسوب والوزن لأ');
    }
    lines.push('');

    lines.push('٣) جدول الحديد (من إدخالك)');
    if (!result.steel.items.length) {
      lines.push('   الجدول فاضي.');
    }
    result.steel.items.forEach(function (s) {
      lines.push('   ' + s.no + ') ' +
        (s.mark ? s.mark + ' — ' : '') +
        (s.diameter !== null ? 'قطر ' + fmt(s.diameter, 2) + ' مم — ' : '') +
        (s.count !== null ? s.count + ' سيخ' : 'عدد؟') +
        (s.lengthM !== null ? ' × ' + fmt(s.lengthM) + ' م' : '') +
        ' = ' + (s.totalLengthM !== null ? fmt(s.totalLengthM) + ' م' : '—') +
        '، ' + (s.totalWeightKg !== null ? fmt(s.totalWeightKg) + ' كجم' : 'وزن غير محسوب'));
      (s.notes || []).forEach(function (n) { lines.push('      ملاحظة: ' + n); });
    });
    result.steel.byDiameter.forEach(function (g) {
      lines.push('   إجمالي ' + (g.diameter !== null ? 'قطر ' + fmt(g.diameter, 2) + ' مم' : 'بدون قطر') +
        ': ' + fmt(g.totalLengthM) + ' م، ' + fmt(g.totalWeightKg) + ' كجم (' + g.rows + ' سطر)');
    });
    lines.push('');

    lines.push('٤) الطبقات المستبعدة');
    if (!result.excluded.length) lines.push('   مفيش.');
    result.excluded.forEach(function (e) {
      lines.push('   ' + e.layer + ': ' + e.reason + ' — ' + e.entityCount + ' عنصر (' +
        'خطوط ' + e.counts.line + '، بوليلاين ' + e.counts.polyline + '، هاتش ' + e.counts.hatch +
        '، بلوكات ' + e.counts.insert + '، نصوص ' + e.counts.text + ')');
    });
    lines.push('');

    if (result.unsupported.length) {
      lines.push('٥) عناصر مش مدعومة أو ناقصة');
      result.unsupported.forEach(function (u) {
        lines.push('   ' + u.layer + ' / ' + u.id + ': ' + u.reason);
      });
      lines.push('');
    }

    lines.push('٦) الافتراضات (مطبوعة بالكامل)');
    result.assumptions.forEach(function (a, i) { lines.push('   ' + (i + 1) + '. ' + a); });
    return { lines: lines, text: lines.join('\n') };
  }

  /* ------------------------------------------------------------------
   * 10. CSV
   * ------------------------------------------------------------------ */
  function csvCell(v) {
    if (v === null || v === undefined) return '';
    var s = String(v);
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function csvRows(rows) {
    return rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
  }

  function toCSV(result) {
    var rows = [];
    var m = result.meta || {};
    rows.push(['حصر كميات من الرسم — قياس هندسي، مش تصميم إنشائي']);
    rows.push(['المشروع', m.project || '']);
    rows.push(['الرسم', m.drawing || '']);
    rows.push(['التاريخ', m.date || '']);
    rows.push([]);
    rows.push(['البنود']);
    rows.push(['م', 'الطبقة', 'نوع العنصر', 'البند', 'المعادلة', 'الكمية', 'الوحدة', 'عدد العناصر', 'ملاحظات']);
    result.items.forEach(function (it) {
      rows.push([
        it.no, it.layer, it.kindAr, it.item, it.formula,
        (typeof it.qty === 'number') ? +it.qty.toFixed(6) : '',
        it.unit, it.entityCount || '',
        (it.notes || []).join(' | ')
      ]);
    });
    rows.push([]);
    rows.push(['الإجماليات']);
    rows.push(['البند', 'القيمة', 'الوحدة']);
    rows.push(['أطوال', +result.totals.lengthM.toFixed(6), 'م']);
    rows.push(['مساحات', +result.totals.areaM2.toFixed(6), 'م²']);
    rows.push(['خرسانة', +result.totals.concreteM3.toFixed(6), 'م³']);
    rows.push(['شدة', +result.totals.shutteringM2.toFixed(6), 'م²']);
    rows.push(['حديد — وزن', +result.totals.steelWeightKg.toFixed(6), 'كجم']);
    rows.push(['حديد — طول', +result.totals.steelLengthM.toFixed(6), 'م']);
    rows.push([]);
    rows.push(['جدول الحديد (إدخال المستخدم)']);
    rows.push(['م', 'العلامة', 'القطر (مم)', 'العدد', 'طول السيخ (م)', 'وزن/م (كجم)', 'الطول الكلي (م)', 'الوزن الكلي (كجم)', 'ملاحظات']);
    result.steel.items.forEach(function (s) {
      rows.push([s.no, s.mark, s.diameter === null ? '' : s.diameter, s.count === null ? '' : s.count,
        s.lengthM === null ? '' : s.lengthM, s.weightPerM === null ? '' : s.weightPerM,
        s.totalLengthM === null ? '' : +s.totalLengthM.toFixed(6),
        s.totalWeightKg === null ? '' : +s.totalWeightKg.toFixed(6),
        (s.notes || []).join(' | ')]);
    });
    result.steel.byDiameter.forEach(function (g) {
      rows.push(['', 'إجمالي', g.diameter === null ? '' : g.diameter, '', '', '',
        +g.totalLengthM.toFixed(6), +g.totalWeightKg.toFixed(6), g.rows + ' سطر']);
    });
    rows.push([]);
    rows.push(['الطبقات المستبعدة']);
    rows.push(['الطبقة', 'السبب', 'عدد العناصر']);
    result.excluded.forEach(function (e) { rows.push([e.layer, e.reason, e.entityCount]); });
    rows.push([]);
    if (result.unsupported.length) {
      rows.push(['عناصر مش مدعومة أو ناقصة']);
      rows.push(['الطبقة', 'المعرّف', 'السبب']);
      result.unsupported.forEach(function (u) { rows.push([u.layer, u.id, u.reason]); });
      rows.push([]);
    }
    rows.push(['الافتراضات']);
    rows.push(['م', 'الافتراض']);
    result.assumptions.forEach(function (a, i) { rows.push([i + 1, a]); });

    return '\ufeff' + csvRows(rows);
  }

  /* ------------------------------------------------------------------
   * 11. XLSX (minimal, self-contained: no libraries)
   * ------------------------------------------------------------------ */
  function buildSheets(result) {
    var m = result.meta || {};
    var s1 = {
      name: 'البنود',
      cols: [5, 16, 14, 20, 46, 12, 7, 11, 44],
      rows: []
    };
    s1.rows.push([{ v: 'حصر كميات من الرسم — قياس هندسي، مش تصميم إنشائي', h: true }]);
    s1.rows.push([{ v: 'المشروع: ' + (m.project || '') }]);
    s1.rows.push([{ v: 'الرسم: ' + (m.drawing || '') }]);
    s1.rows.push([]);
    s1.rows.push(['م', 'الطبقة', 'نوع العنصر', 'البند', 'المعادلة', 'الكمية', 'الوحدة', 'عدد العناصر', 'ملاحظات'].map(function (v) { return { v: v, h: true }; }));
    result.items.forEach(function (it) {
      s1.rows.push([
        { v: it.no, n: true },
        it.layer, it.kindAr, it.item, it.formula,
        (typeof it.qty === 'number') ? { v: +it.qty.toFixed(6), n: true } : 'غير محسوب',
        it.unit,
        it.entityCount ? { v: it.entityCount, n: true } : '',
        (it.notes || []).join(' | ')
      ]);
    });

    var s2 = {
      name: 'الإجماليات',
      cols: [26, 14, 8],
      rows: [[{ v: 'البند', h: true }, { v: 'القيمة', h: true }, { v: 'الوحدة', h: true }]]
    };
    [
      ['أطوال', result.totals.lengthM, 'م'],
      ['مساحات', result.totals.areaM2, 'م²'],
      ['خرسانة', result.totals.concreteM3, 'م³'],
      ['شدة', result.totals.shutteringM2, 'م²'],
      ['حديد — وزن', result.totals.steelWeightKg, 'كجم'],
      ['حديد — طول', result.totals.steelLengthM, 'م']
    ].forEach(function (r) {
      s2.rows.push([r[0], { v: +r[1].toFixed(6), n: true }, r[2]]);
    });

    var s3 = {
      name: 'الحديد',
      cols: [5, 14, 12, 8, 13, 13, 15, 15, 40],
      rows: [[
        { v: 'م', h: true }, { v: 'العلامة', h: true }, { v: 'القطر (مم)', h: true },
        { v: 'العدد', h: true }, { v: 'طول السيخ (م)', h: true }, { v: 'وزن/م (كجم)', h: true },
        { v: 'الطول الكلي (م)', h: true }, { v: 'الوزن الكلي (كجم)', h: true }, { v: 'ملاحظات', h: true }
      ]]
    };
    result.steel.items.forEach(function (s) {
      s3.rows.push([
        { v: s.no, n: true }, s.mark,
        s.diameter === null ? '' : { v: s.diameter, n: true },
        s.count === null ? '' : { v: s.count, n: true },
        s.lengthM === null ? '' : { v: s.lengthM, n: true },
        s.weightPerM === null ? '' : { v: s.weightPerM, n: true },
        s.totalLengthM === null ? '' : { v: +s.totalLengthM.toFixed(6), n: true },
        s.totalWeightKg === null ? '' : { v: +s.totalWeightKg.toFixed(6), n: true },
        (s.notes || []).join(' | ')
      ]);
    });
    result.steel.byDiameter.forEach(function (g) {
      s3.rows.push(['', 'إجمالي', g.diameter === null ? '' : { v: g.diameter, n: true }, '', '', '',
        { v: +g.totalLengthM.toFixed(6), n: true }, { v: +g.totalWeightKg.toFixed(6), n: true }, g.rows + ' سطر']);
    });

    var s4 = {
      name: 'الطبقات المستبعدة',
      cols: [18, 40, 12, 10, 12, 8, 10, 8],
      rows: [[
        { v: 'الطبقة', h: true }, { v: 'السبب', h: true }, { v: 'عدد العناصر', h: true },
        { v: 'خطوط', h: true }, { v: 'بوليلاين', h: true }, { v: 'هاتش', h: true },
        { v: 'بلوكات', h: true }, { v: 'نصوص', h: true }
      ]]
    };
    result.excluded.forEach(function (e) {
      s4.rows.push([e.layer, e.reason, { v: e.entityCount, n: true },
        { v: e.counts.line, n: true }, { v: e.counts.polyline, n: true }, { v: e.counts.hatch, n: true },
        { v: e.counts.insert, n: true }, { v: e.counts.text, n: true }]);
    });

    var s5 = {
      name: 'الافتراضات',
      cols: [5, 110],
      rows: [[{ v: 'م', h: true }, { v: 'الافتراض', h: true }]]
    };
    result.assumptions.forEach(function (a, i) { s5.rows.push([{ v: i + 1, n: true }, a]); });
    if (result.unsupported.length) {
      s5.rows.push([]);
      s5.rows.push([{ v: 'عناصر مش مدعومة أو ناقصة', h: true }]);
      s5.rows.push([{ v: 'الطبقة', h: true }, { v: 'المعرّف / السبب', h: true }]);
      result.unsupported.forEach(function (u) { s5.rows.push([u.layer, u.id + ': ' + u.reason]); });
    }

    return [s1, s2, s3, s4, s5];
  }

  function utf8(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
    var out = [], i, c;
    for (i = 0; i < str.length; i++) {
      c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else if (c >= 0xd800 && c <= 0xdbff) {
        var c2 = str.charCodeAt(++i);
        var cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return new Uint8Array(out);
  }

  var CRC_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  /* Minimal ZIP writer (stored, no compression) — enough for XLSX. */
  function zipStore(files) {
    var parts = [], central = [], offset = 0;
    var DOS_TIME = 0, DOS_DATE = ((2020 - 1980) << 9) | (1 << 5) | 1;

    function u16(v) { return [v & 0xff, (v >> 8) & 0xff]; }
    function u32(v) { return [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff]; }

    files.forEach(function (f) {
      var nameBytes = utf8(f.name);
      var data = f.data;
      var crc = crc32(data);
      var local = []
        .concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(DOS_TIME), u16(DOS_DATE))
        .concat(u32(crc), u32(data.length), u32(data.length))
        .concat(u16(nameBytes.length), u16(0));
      parts.push(new Uint8Array(local), nameBytes, data);
      central.push({ name: nameBytes, crc: crc, size: data.length, offset: offset });
      offset += local.length + nameBytes.length + data.length;
    });

    var cdStart = offset, cdSize = 0, cdParts = [];
    central.forEach(function (c) {
      var hdr = []
        .concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(DOS_TIME), u16(DOS_DATE))
        .concat(u32(c.crc), u32(c.size), u32(c.size))
        .concat(u16(c.name.length), u16(0), u16(0), u16(0), u16(0))
        .concat(u32(0), u32(c.offset));
      cdParts.push(new Uint8Array(hdr), c.name);
      cdSize += hdr.length + c.name.length;
    });
    var eocd = new Uint8Array([]
      .concat(u32(0x06054b50), u16(0), u16(0), u16(central.length), u16(central.length))
      .concat(u32(cdSize), u32(cdStart), u16(0)));

    var all = parts.concat(cdParts, [eocd]);
    var total = all.reduce(function (a, b) { return a + b.length; }, 0);
    var out = new Uint8Array(total), pos = 0;
    all.forEach(function (b) { out.set(b, pos); pos += b.length; });
    return out;
  }

  function xmlEsc(s) {
    return String(s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }

  function colLetter(i) {
    var s = '';
    i = i + 1;
    while (i > 0) {
      var r = (i - 1) % 26;
      s = String.fromCharCode(65 + r) + s;
      i = Math.floor((i - 1) / 26);
    }
    return s;
  }

  function sheetXML(sheet) {
    var rows = [];
    sheet.rows.forEach(function (row, ri) {
      if (!row || !row.length) { rows.push('<row r="' + (ri + 1) + '"/>'); return; }
      var cells = [];
      row.forEach(function (cell, ci) {
        var ref = colLetter(ci) + (ri + 1);
        if (cell === null || cell === undefined) return;
        if (typeof cell === 'object' && cell !== null && !Array.isArray(cell)) {
          if (cell.n) {
            cells.push('<c r="' + ref + '"' + (cell.h ? ' s="1"' : '') + '><v>' + cell.v + '</v></c>');
          } else {
            cells.push('<c r="' + ref + '" t="inlineStr"' + (cell.h ? ' s="1"' : '') +
              '><is><t xml:space="preserve">' + xmlEsc(cell.v) + '</t></is></c>');
          }
        } else {
          cells.push('<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + xmlEsc(cell) + '</t></is></c>');
        }
      });
      rows.push('<row r="' + (ri + 1) + '">' + cells.join('') + '</row>');
    });
    var cols = '';
    if (sheet.cols) {
      cols = '<cols>' + sheet.cols.map(function (w, i) {
        return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>';
      }).join('') + '</cols>';
    }
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetViews><sheetView rightToLeft="1" workbookViewId="0"/></sheetViews>' +
      '<sheetFormatPr defaultRowHeight="15"/>' + cols +
      '<sheetData>' + rows.join('') + '</sheetData></worksheet>';
  }

  function toXLSX(result) {
    var sheets = buildSheets(result);
    var files = [];
    var ctOverrides = sheets.map(function (s, i) {
      return '<Override PartName="/xl/worksheets/sheet' + (i + 1) +
        '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';
    }).join('');

    files.push({
      name: '[Content_Types].xml',
      data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        ctOverrides + '</Types>')
    });
    files.push({
      name: '_rels/.rels',
      data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>')
    });
    files.push({
      name: 'xl/workbook.xml',
      data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        '<sheets>' + sheets.map(function (s, i) {
          return '<sheet name="' + xmlEsc(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>';
        }).join('') + '</sheets></workbook>')
    });
    files.push({
      name: 'xl/_rels/workbook.xml.rels',
      data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        sheets.map(function (s, i) {
          return '<Relationship Id="rId' + (i + 1) +
            '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" ' +
            'Target="worksheets/sheet' + (i + 1) + '.xml"/>';
        }).join('') +
        '<Relationship Id="rId' + (sheets.length + 1) +
        '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        '</Relationships>')
    });
    files.push({
      name: 'xl/styles.xml',
      data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font>' +
        '<font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
        '<fills count="2"><fill><patternFill patternType="none"/></fill>' +
        '<fill><patternFill patternType="gray125"/></fill></fills>' +
        '<borders count="1"><border/></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
        '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
        '</styleSheet>')
    });
    sheets.forEach(function (s, i) {
      files.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: utf8(sheetXML(s)) });
    });

    return zipStore(files);
  }

  /* ------------------------------------------------------------------
   * 12. Saving rule sets (localStorage in the app, memory in tests)
   * ------------------------------------------------------------------ */
  function memoryStorage() {
    var data = {};
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
      setItem: function (k, v) { data[k] = String(v); },
      removeItem: function (k) { delete data[k]; },
      key: function (i) { return Object.keys(data)[i]; },
      get length() { return Object.keys(data).length; }
    };
  }

  var STORE_PREFIX = 'osacad.takeoff.ruleset.';

  function TakeoffStore(storage) {
    var st = storage;
    var fallback = null;
    if (!st) {
      try {
        if (typeof localStorage !== 'undefined' && localStorage) {
          localStorage.setItem('__osacad_probe__', '1');
          localStorage.removeItem('__osacad_probe__');
          st = localStorage;
        }
      } catch (e) { st = null; }
    }
    if (!st) { fallback = memoryStorage(); st = fallback; }

    function keys() {
      var out = [];
      for (var i = 0; i < st.length; i++) {
        var k = st.key(i);
        if (k && k.indexOf(STORE_PREFIX) === 0) out.push(k.slice(STORE_PREFIX.length));
      }
      return out.sort();
    }

    return {
      inMemory: !!fallback,
      list: keys,
      save: function (name, ruleset) {
        if (!name) throw new Error('اكتب اسم للقواعد الأول');
        var payload = {
          version: VERSION,
          name: name,
          savedAt: new Date().toISOString(),
          rules: (ruleset.rules || []).map(normalizeRule),
          steel: ruleset.steel || []
        };
        st.setItem(STORE_PREFIX + name, JSON.stringify(payload));
        return payload;
      },
      load: function (name) {
        var raw = st.getItem(STORE_PREFIX + name);
        if (!raw) return null;
        try {
          var p = JSON.parse(raw);
          p.rules = (p.rules || []).map(normalizeRule);
          return p;
        } catch (e) { return null; }
      },
      remove: function (name) { st.removeItem(STORE_PREFIX + name); },
      toJSON: function (ruleset) {
        return JSON.stringify({
          version: VERSION,
          rules: (ruleset.rules || []).map(normalizeRule),
          steel: ruleset.steel || []
        }, null, 2);
      },
      fromJSON: function (text) {
        var p = JSON.parse(text);
        p.rules = (p.rules || []).map(normalizeRule);
        return p;
      }
    };
  }

  /* ------------------------------------------------------------------
   * 13. Public API
   * ------------------------------------------------------------------ */
  return {
    VERSION: VERSION,
    UNITS: UNIT_TO_M,
    UNIT_AR: UNIT_AR,
    UNIT_KEYS: UNIT_KEYS,
    KINDS: KINDS,
    AREA_SOURCES: AREA_SOURCES,
    LENGTH_SOURCES: LENGTH_SOURCES,
    emptyRule: emptyRule,
    dimScale: dimScale,
    normalizeRule: normalizeRule,
    normalizeEntity: normalizeEntity,
    computeTakeoff: computeTakeoff,
    computeSteel: computeSteel,
    buildReport: buildReport,
    toCSV: toCSV,
    toXLSX: toXLSX,
    buildSheets: buildSheets,
    TakeoffStore: TakeoffStore,
    /* geometry helpers, exposed for tests and for the app's own preview */
    polyMetrics: polyMetrics,
    netArea: netArea,
    segArc: segArc,
    fmt: fmt
  };
});
