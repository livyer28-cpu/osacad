// Polygon geometry for the layout board and the sketch reader. Pure functions, no DOM, no network.
// A room is a closed polygon: area comes from the outline (shoelace) rather than a bounding box, so an L, a U
// or a five-sided room reports its real area. A point-in-shape test lets the uncovered-area measure count only
// cells that fall inside a room, so the edges follow the boundary instead of overshooting it.
const POLY = (function () {
  function signed(pts) { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
  function area(pts) { return Math.abs(signed(pts)); }
  function inside(pts, x, y) { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1]; if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) c = !c; } return c; }
  function bbox(pts) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; pts.forEach(p => { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }); return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; }
  function centroid(pts) { const a = signed(pts); if (!a) { const b = bbox(pts); return [b.x + b.w / 2, b.y + b.h / 2]; } let cx = 0, cy = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length], f = p[0] * q[1] - q[0] * p[1]; cx += (p[0] + q[0]) * f; cy += (p[1] + q[1]) * f; } return [cx / (6 * a), cy / (6 * a)]; }
  // ---- edges: the walls of a polygon room, and what the generator needs to place openings on them ----
  // every side as [p, q] in the order the outline runs, so a wall is a real segment, not a bounding box
  function edges(pts) { const o = []; for (let i = 0; i < pts.length; i++) o.push([pts[i], pts[(i + 1) % pts.length]]); return o; }
  function edgeLen(e) { return Math.hypot(e[1][0] - e[0][0], e[1][1] - e[0][1]); }
  // the part of one room's wall that the neighbouring room also has, so a door can sit on it:
  // two edges count as the same wall when they lie on one line (within tol) and overlap
  function shared(a, b, tol) {
    tol = tol == null ? 0.02 : tol; const out = [];
    edges(a).forEach(ea => {
      const [a1, a2] = ea, ax = a2[0] - a1[0], ay = a2[1] - a1[1], al = Math.hypot(ax, ay); if (al < tol) return;
      edges(b).forEach(eb => {
        const [b1, b2] = eb, bx = b2[0] - b1[0], by = b2[1] - b1[1], bl = Math.hypot(bx, by); if (bl < tol) return;
        if (Math.abs(ax * by - ay * bx) > tol * al * bl) return;              // not parallel
        if (Math.abs((b1[0] - a1[0]) * ay - (b1[1] - a1[1]) * ax) / al > tol) return; // not on the same line
        const ux = ax / al, uy = ay / al;
        const t1 = (b1[0] - a1[0]) * ux + (b1[1] - a1[1]) * uy, t2 = (b2[0] - a1[0]) * ux + (b2[1] - a1[1]) * uy;
        const lo = Math.max(0, Math.min(t1, t2)), hi = Math.min(al, Math.max(t1, t2));
        if (hi - lo <= tol) return;
        out.push({ a: [a1[0] + ux * lo, a1[1] + uy * lo], b: [a1[0] + ux * hi, a1[1] + uy * hi], len: hi - lo });
      });
    });
    return out;
  }
  // which of a room's walls lie on the edge of the plot, and on which side, so windows and the entrance go there
  function onBoundary(pts, L, W, tol) {
    tol = tol == null ? 0.02 : tol;
    return edges(pts).map(e => {
      const [p, q] = e, mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
      const vert = Math.abs(p[0] - q[0]) <= tol, horiz = Math.abs(p[1] - q[1]) <= tol;
      let side = null;
      if (horiz && Math.abs(my) <= tol) side = "S"; else if (horiz && Math.abs(my - W) <= tol) side = "N";
      else if (vert && Math.abs(mx) <= tol) side = "W"; else if (vert && Math.abs(mx - L) <= tol) side = "E";
      return { e, side, len: edgeLen(e) };
    });
  }
  // a point a given distance along a wall, from its first end
  function along(e, d) { const l = edgeLen(e) || 1, ux = (e[1][0] - e[0][0]) / l, uy = (e[1][1] - e[0][1]) / l; return [e[0][0] + ux * d, e[0][1] + uy * d]; }
  // a wall with its openings taken out: openings are {at, len} distances from the wall's first end,
  // and what comes back is the pieces of wall that are actually built
  function wallSegs(e, openings, tol) {
    tol = tol == null ? 1e-6 : tol;
    const L = edgeLen(e); let iv = (openings || []).map(o => [Math.max(0, o.at), Math.min(L, o.at + o.len)]).filter(q => q[1] - q[0] > tol).sort((a, b) => a[0] - b[0]);
    const out = []; let at = 0;
    iv.forEach(([a, b]) => { if (a - at > tol) out.push({ a: along(e, at), b: along(e, a), len: a - at }); at = Math.max(at, b); });
    if (L - at > tol) out.push({ a: along(e, at), b: along(e, L), len: L - at });
    return out;
  }
  // one wall where two rooms both report it: collinear overlapping pieces are merged, so a shared wall is built once
  function mergeEdges(list, tol) {
    tol = tol == null ? 0.02 : tol;
    const groups = [];
    list.forEach(seg => {
      const [p1, p2] = [seg.a, seg.b], dx = p2[0] - p1[0], dy = p2[1] - p1[1], l = Math.hypot(dx, dy);
      if (l < tol) return;
      let ux = dx / l, uy = dy / l; if (ux < -1e-9 || (Math.abs(ux) <= 1e-9 && uy < 0)) { ux = -ux; uy = -uy; } // one direction per line, so the same wall reported the other way round still matches
      const c = p1[0] * uy - p1[1] * ux;
      const g = groups.find(q => Math.abs(q.c - c) <= tol && Math.abs(q.ux * ux + q.uy * uy) >= 1 - 1e-9);
      const t1 = p1[0] * ux + p1[1] * uy, t2 = p2[0] * ux + p2[1] * uy;
      if (g) g.iv.push([Math.min(t1, t2), Math.max(t1, t2)]);
      else groups.push({ c, ux, uy, iv: [[Math.min(t1, t2), Math.max(t1, t2)]] });
    });
    const out = [];
    groups.forEach(g => {
      const iv = g.iv.sort((a, b) => a[0] - b[0]), u = [];
      iv.forEach(([a, b]) => { const last = u[u.length - 1]; if (last && a <= last[1] + tol) last[1] = Math.max(last[1], b); else u.push([a, b]); });
      u.forEach(([a, b]) => { if (b - a > tol) out.push({ a: [a * g.ux - g.c * g.uy, a * g.uy + g.c * g.ux], b: [b * g.ux - g.c * g.uy, b * g.uy + g.c * g.ux], len: b - a }); });
    });
    return out;
  }
  function rect(x, y, w, h) { return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]; }
  function scale(pts, sx, sy, ox, oy) { return pts.map(p => [ox + (p[0] - ox) * sx, oy + (p[1] - oy) * sy]); }
  function move(pts, dx, dy) { return pts.map(p => [p[0] + dx, p[1] + dy]); }
  function norm(pts) { const out = []; pts.forEach(p => { const q = out[out.length - 1]; if (!q || Math.abs(q[0] - p[0]) > 1e-9 || Math.abs(q[1] - p[1]) > 1e-9) out.push([p[0], p[1]]); }); if (out.length > 1) { const a = out[0], b = out[out.length - 1]; if (Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9) out.pop(); } return out; }
  // remove the flattest vertex until every remaining vertex is more than tol from the line through its neighbours:
  // a hand-drawn diagonal collapses to one edge, a real corner stays because its deviation is large
  function simplify(pts, tol) {
    let p = norm(pts); tol = tol == null ? 0 : tol;
    for (let pass = 0; pass < 500; pass++) {
      if (p.length <= 3) break;
      let best = -1, bestd = Infinity;
      for (let i = 0; i < p.length; i++) {
        const a = p[(i - 1 + p.length) % p.length], b = p[i], c = p[(i + 1) % p.length];
        const ca = Math.hypot(a[0] - c[0], a[1] - c[1]);
        const cross = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
        const d = ca > 1e-12 ? cross / ca : 0;
        if (d < bestd) { bestd = d; best = i; }
      }
      if (bestd > tol || best < 0) break;
      p = p.filter((_, i) => i !== best);
    }
    return p;
  }
  // closed boundary of one filled region of a label grid, in pixel coordinates (y down), as the fewest corners
  function contour(lab, w, h, n, tol) {
    const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && lab[y * w + x] === n;
    const edges = new Map(), key = (x, y) => x * 100003 + y;
    const add = (x1, y1, x2, y2) => { const k = key(x1, y1), a = edges.get(k); if (a) a.push([x2, y2]); else edges.set(k, [[x2, y2]]); };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!on(x, y)) continue;
      if (!on(x, y - 1)) add(x, y, x + 1, y);
      if (!on(x + 1, y)) add(x + 1, y, x + 1, y + 1);
      if (!on(x, y + 1)) add(x + 1, y + 1, x, y + 1);
      if (!on(x - 1, y)) add(x, y + 1, x, y);
    }
    if (!edges.size) return null;
    let best = null, guard0 = 0;
    while (edges.size && guard0++ < 100000) {
      const k0 = edges.keys().next().value, sx = Math.floor(k0 / 100003), sy = k0 % 100003;
      let cur = [sx, sy]; const loop = [[sx, sy]]; let guard = 0;
      while (guard++ < 8 * w * h) {
        const kk = key(cur[0], cur[1]), arr = edges.get(kk);
        if (!arr || !arr.length) break;
        const nx = arr.shift(); if (!arr.length) edges.delete(kk);
        if (nx[0] === sx && nx[1] === sy) break;
        loop.push(nx); cur = nx;
      }
      if (loop.length >= 3 && (!best || loop.length > best.length)) best = loop;
    }
    return best ? simplify(best, tol == null ? 1.2 : tol) : null;
  }
  return { area, signed, inside, bbox, centroid, rect, scale, move, simplify, norm, contour, edges, edgeLen, shared, onBoundary, along, wallSegs, mergeEdges };
})();
if (typeof module !== "undefined") module.exports = POLY;
