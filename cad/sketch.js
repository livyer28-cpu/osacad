// Sketch to rooms, fully offline. Pure functions on pixel arrays (no network, no model).
// Method: adaptive threshold (ink = clearly darker than its local neighbourhood), close small gaps by dilation,
// label the enclosed paper regions, keep each enclosed region as a rectangle (its bounding box), then snap edges.
// It is an approximation: curved or slanted walls become boxes, a door gap wider than the closing radius merges two rooms.
const SKETCH = (function () {
  const PG = (typeof POLY !== "undefined") ? POLY : (typeof require === "function" ? require("./poly.js") : null);
  function toGray(rgba, w, h) { const g = new Uint8Array(w * h); for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (rgba[j] * 299 + rgba[j + 1] * 587 + rgba[j + 2] * 114) / 1000; return g; }
  function inkMask(g, w, h) { const win = Math.max(9, Math.round(Math.min(w, h) / 10)) | 1, hw = win >> 1, I = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; } }
    const m = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - hw), y1 = Math.min(h, y + hw + 1); for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - hw), x1 = Math.min(w, x + hw + 1); const s = I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]; const mean = s / ((x1 - x0) * (y1 - y0)); if (g[y * w + x] < mean * 0.86 - 3) m[y * w + x] = 1; } }
    return m; }
  function dilate(m, w, h, r) { if (r <= 0) return m; const t = new Uint8Array(w * h), o = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) { let last = -1e9; for (let x = 0; x < w; x++) { if (m[y * w + x]) last = x; if (x - last <= r) t[y * w + x] = 1; } last = 1e9; for (let x = w - 1; x >= 0; x--) { if (m[y * w + x]) last = x; if (last - x <= r) t[y * w + x] = 1; } }
    for (let x = 0; x < w; x++) { let last = -1e9; for (let y = 0; y < h; y++) { if (t[y * w + x]) last = y; if (y - last <= r) o[y * w + x] = 1; } last = 1e9; for (let y = h - 1; y >= 0; y--) { if (t[y * w + x]) last = y; if (last - y <= r) o[y * w + x] = 1; } }
    return o; }
  // returns rooms as pixel boxes. opt: {close: dilation radius in px, minFrac: smallest region as a fraction of the image}
  // tries growing closing radii (so a drawn door gap does not merge two rooms) and keeps the radius that finds the most rooms
  function rooms(g, w, h, opt) { opt = opt || {}; if (opt.close != null) return rooms1(g, w, h, opt); const r0 = Math.max(2, Math.round(Math.min(w, h) / 90)); let best = null;
    [1, 2, 3, 4, 6].forEach(k => { const q = rooms1(g, w, h, Object.assign({}, opt, { close: r0 * k })); if (!best || q.rooms.length > best.rooms.length) best = q; }); return best; }
  function rooms1(g, w, h, opt) { opt = opt || {}; const r = opt.close != null ? opt.close : Math.max(2, Math.round(Math.min(w, h) / 90)), minArea = (opt.minFrac || 0.004) * w * h;
    const ink = dilate(inkMask(g, w, h), w, h, r), lab = new Int32Array(w * h), out = []; let n = 0; const st = new Int32Array(w * h);
    for (let s = 0; s < w * h; s++) { if (ink[s] || lab[s]) continue; n++; let sp = 0, area = 0, x0 = w, y0 = h, x1 = -1, y1 = -1, border = false; st[sp++] = s; lab[s] = n;
      while (sp) { const p = st[--sp], x = p % w, y = (p - x) / w; area++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (x === 0 || y === 0 || x === w - 1 || y === h - 1) border = true;
        if (x > 0 && !ink[p - 1] && !lab[p - 1]) { lab[p - 1] = n; st[sp++] = p - 1; } if (x < w - 1 && !ink[p + 1] && !lab[p + 1]) { lab[p + 1] = n; st[sp++] = p + 1; } if (y > 0 && !ink[p - w] && !lab[p - w]) { lab[p - w] = n; st[sp++] = p - w; } if (y < h - 1 && !ink[p + w] && !lab[p + w]) { lab[p + w] = n; st[sp++] = p + w; } }
      if (border || area < minArea) continue; const bw = x1 - x0 + 1, bh = y1 - y0 + 1; out.push({ n, x0: x0 - r, y0: y0 - r, x1: x1 + 1 + r, y1: y1 + 1 + r, area, fill: area / (bw * bh) }); }
    // the real outline of each room, not its bounding box: an L or a U keeps its shape
    if (PG) { const tolPx = Math.max(1.2, r * 0.45); out.forEach(q => { try { q.pts = PG.contour(lab, w, h, q.n, tolPx); } catch (e) { q.pts = null; } }); }
    return { rooms: out, r, w, h }; }
  // pixel boxes -> metres inside an L x W plot. The outer box of all rooms is stretched to the plot. Edges within tol metres are merged.
  function fit(res, L, W, opt) { opt = opt || {}; const tol = opt.tol || 0.3, R = res.rooms; if (!R.length) return { rooms: [], stretch: 1 };
    const ax = Math.min(...R.map(q => q.x0)), bx = Math.max(...R.map(q => q.x1)), ay = Math.min(...R.map(q => q.y0)), by = Math.max(...R.map(q => q.y1)), sx = L / (bx - ax), sy = W / (by - ay);
    const rm = R.map(q => ({ x0: (q.x0 - ax) * sx, x1: (q.x1 - ax) * sx, y0: W - (q.y1 - ay) * sy, y1: W - (q.y0 - ay) * sy, fill: q.fill, pts: q.pts ? q.pts.slice() : null }));
    const snap = keys => { const v = []; rm.forEach(q => keys.forEach(k => v.push(q[k]))); v.sort((a, b) => a - b); const cl = []; v.forEach(x => { const c = cl[cl.length - 1]; if (c && x - c.last <= tol) { c.s += x; c.n++; c.last = x; } else cl.push({ s: x, n: 1, last: x }); });
      const map = x => { let best = null; cl.forEach(c => { const m = c.s / c.n; if (best === null || Math.abs(m - x) < Math.abs(best - x)) best = m; }); return best; }; rm.forEach(q => keys.forEach(k => { q[k] = Math.round(map(q[k]) * 20) / 20; })); };
    snap(["x0", "x1"]); snap(["y0", "y1"]);
    const lo = (a, b) => Math.min(a, b);
    // the shared outer edges are exactly the plot edges
    const minx = Math.min(...rm.map(q => q.x0)), maxx = Math.max(...rm.map(q => q.x1)), miny = Math.min(...rm.map(q => q.y0)), maxy = Math.max(...rm.map(q => q.y1));
    rm.forEach(q => { if (q.x0 === minx) q.x0 = 0; if (q.x1 === maxx) q.x1 = Math.round(L * 20) / 20; if (q.y0 === miny) q.y0 = 0; if (q.y1 === maxy) q.y1 = Math.round(W * 20) / 20; });
    const rooms = rm.filter(q => q.x1 - q.x0 > 0.3 && q.y1 - q.y0 > 0.3).map(q => {
      const o = { x: Math.round(q.x0 * 20) / 20, y: Math.round(q.y0 * 20) / 20, w: Math.round((q.x1 - q.x0) * 20) / 20, h: Math.round((q.y1 - q.y0) * 20) / 20, approx: q.fill < 0.8 };
      /* 0.31.190: the snapped rectangle is the answer for a clean room. The polygon bbox used to overwrite it for
         every room, so the shared edges the snap had just aligned came back unsnapped (3.8 next to 4.15) and the
         total area came out short. The polygon is only used where the room is not a clean rectangle (approx). */
      if (PG && q.pts && q.pts.length >= 3 && o.approx) {
        let pp = q.pts.map(p => { let X = (p[0] - ax) * sx, Y = W - (p[1] - ay) * sy;
          if (Math.abs(X) < 0.2) X = 0; if (Math.abs(X - L) < 0.2) X = L; if (Math.abs(Y) < 0.2) Y = 0; if (Math.abs(Y - W) < 0.2) Y = W;
          return [Math.round(X * 20) / 20, Math.round(Y * 20) / 20]; });
        pp = PG.simplify(pp, 0.06);
        if (pp.length >= 3) { const b = PG.bbox(pp); o.pts = pp; o.x = Math.round(b.x * 20) / 20; o.y = Math.round(b.y * 20) / 20; o.w = Math.round(b.w * 20) / 20; o.h = Math.round(b.h * 20) / 20; o.approx = PG.area(pp) / Math.max(0.01, o.w * o.h) < 0.8; }
      }
      return o; });
    return { rooms, stretch: (sx / sy) }; }
  return { toGray, inkMask, dilate, rooms, fit };
})();
if (typeof module !== "undefined") module.exports = SKETCH;
