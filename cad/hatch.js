// TASK: implement HATCH.validate and HATCH.fill. Pure functions, no DOM, no dependencies, plain JS (ES2018). See BRIEF.md for the exact rules.
const HATCH = (function () {
  const isNum = v => typeof v === "number" && isFinite(v);

  function validate(spec) {
    if (!spec || typeof spec !== "object" || Array.isArray(spec)) return ["spec must be an object"];
    const e = [];
    const { loops, angle, spacing, origin, maxSegs } = spec;
    if (!Array.isArray(loops) || loops.length === 0) e.push("loops must be a non-empty array");
    else {
      loops.forEach((L, i) => {
        if (!Array.isArray(L) || L.length < 3) { e.push("loop " + i + " must be an array of at least 3 points"); return; }
        if (!L.every(p => Array.isArray(p) && p.length >= 2 && isNum(p[0]) && isNum(p[1]))) e.push("loop " + i + " has a point that is not [x,y] with finite numbers");
      });
    }
    if (!isNum(angle)) e.push("angle must be a finite number (degrees)");
    if (!isNum(spacing) || !(spacing > 0)) e.push("spacing must be a finite number > 0");
    if (!Array.isArray(origin) || origin.length !== 2 || !isNum(origin[0]) || !isNum(origin[1])) e.push("origin must be [x,y] with two finite numbers");
    if (!Number.isInteger(maxSegs) || maxSegs < 1) e.push("maxSegs must be an integer >= 1");
    return e;
  }

  function fill(spec) {
    try {
      const errs = validate(spec);
      if (errs.length) return { segs: [], errors: errs };
      const { loops, spacing, maxSegs } = spec, ox = spec.origin[0], oy = spec.origin[1];
      const snap = v => (Math.abs(v) <= 1e-15 ? 0 : Math.abs(v - 1) <= 1e-15 ? 1 : Math.abs(v + 1) <= 1e-15 ? -1 : v);
      const th = spec.angle * Math.PI / 180, c = snap(Math.cos(th)), s = snap(Math.sin(th));
      // frame where the hatch lines run along X: rotate by -angle around the origin
      const edges = []; let ymin = Infinity, ymax = -Infinity;
      loops.forEach(L => L.forEach((a, i) => {
        const b = L[(i + 1) % L.length];
        const ax = a[0] - ox, ay = a[1] - oy, bx = b[0] - ox, by = b[1] - oy;
        const x1 = c * ax + s * ay, y1 = -s * ax + c * ay, x2 = c * bx + s * by, y2 = -s * bx + c * by;
        ymin = Math.min(ymin, y1, y2); ymax = Math.max(ymax, y1, y2);
        if (y1 !== y2) edges.push([x1, y1, x2, y2]);
      }));
      // work limit, decided from boundary size and spacing before anything is generated
      const kmin = Math.ceil(ymin / spacing), kmax = Math.ceil(ymax / spacing) - 1;
      const lines = kmax - kmin + 1;
      if (!isFinite(lines) || lines > maxSegs) return { segs: [], errors: ["fill needs about " + lines + " hatch lines, more than maxSegs " + maxSegs + "; increase spacing or maxSegs"] };
      const segs = [];
      for (let k = kmin - 1; k <= kmax + 1; k++) {
        const h = k * spacing, xs = [];
        for (const [x1, y1, x2, y2] of edges) {
          const lo = Math.min(y1, y2), hi = Math.max(y1, y2);
          if (lo <= h && h < hi) xs.push(x1 + (h - y1) * (x2 - x1) / (y2 - y1));
        }
        xs.sort((p, q) => p - q);
        for (let i = 0; i + 1 < xs.length; i += 2) {
          const xa = xs[i], xb = xs[i + 1];
          if (xb - xa < 1e-12) continue;
          if (segs.length >= maxSegs) return { segs: [], errors: ["fill needs more than maxSegs " + maxSegs + " segments"] };
          segs.push([ox + c * xa - s * h, oy + s * xa + c * h, ox + c * xb - s * h, oy + s * xb + c * h]);
        }
      }
      return { segs, errors: [] };
    } catch (x) {
      return { segs: [], errors: ["fill failed: " + (x && x.message ? x.message : String(x))] };
    }
  }

  return { validate, fill };
})();
if (typeof module !== "undefined") module.exports = HATCH;
