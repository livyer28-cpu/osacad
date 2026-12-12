// TASK: implement SPLINE.validate, SPLINE.evalAt, SPLINE.flatten. Pure functions, no DOM, no dependencies, plain JS (ES2018), same style as the other OSACAD files.
// Input spline object s: { degree: int 1..9, ctrl: [[x,y],...], knots: [numbers], weights: [numbers] | null }   (2D, DXF group codes 71/73/40/10-20/41 already parsed)
// validate(s) -> array of error strings (empty = valid). Checks: degree integer 1..9; ctrl length >= degree+1; knots.length === ctrl.length + degree + 1; knots non-decreasing and not all equal;
//   weights null or same length as ctrl with every weight > 0; every number finite.
// evalAt(s, t) -> [x, y] by de Boor (rational when weights given). t is clamped to [knots[degree], knots[knots.length-degree-1]].
// flatten(s, tol) -> { pts: [[x,y],...], errors: [] }  or { pts: [], errors: [...] }.  tol is REQUIRED (> 0, drawing units, no default: a missing or bad tol is an error).
//   Adaptive subdivision per non-empty knot span: split a parameter interval until the midpoint of the curve is within tol of the chord. First point = curve start, last = curve end, no duplicate points.
//   Never throw on bad input: return errors.
const SPLINE = (function () {
  const isNum = v => typeof v === "number" && isFinite(v);

  function validate(s) {
    const e = [];
    if (!s || typeof s !== "object") return ["spline must be an object"];
    const { degree, ctrl, knots, weights } = s;
    if (!Number.isInteger(degree) || degree < 1 || degree > 9) e.push("degree must be an integer 1..9");
    if (!Array.isArray(ctrl)) e.push("ctrl must be an array");
    else {
      if (Number.isInteger(degree) && ctrl.length < degree + 1) e.push("ctrl length must be >= degree+1");
      if (!ctrl.every(p => Array.isArray(p) && p.length >= 2 && isNum(p[0]) && isNum(p[1]))) e.push("every control point must be [x,y] with finite numbers");
    }
    if (!Array.isArray(knots)) e.push("knots must be an array");
    else {
      if (!knots.every(isNum)) e.push("every knot must be a finite number");
      else {
        if (Array.isArray(ctrl) && Number.isInteger(degree) && knots.length !== ctrl.length + degree + 1) e.push("knots.length must equal ctrl.length + degree + 1");
        let sorted = true;
        for (let i = 1; i < knots.length; i++) if (knots[i] < knots[i - 1]) { sorted = false; break; }
        if (!sorted) e.push("knots must be non-decreasing");
        if (knots.length && knots.every(k => k === knots[0])) e.push("knots must not all be equal");
      }
    }
    if (weights !== null && weights !== undefined) {
      if (!Array.isArray(weights)) e.push("weights must be null or an array");
      else {
        if (Array.isArray(ctrl) && weights.length !== ctrl.length) e.push("weights length must equal ctrl length");
        if (!weights.every(w => isNum(w) && w > 0)) e.push("every weight must be a finite number > 0");
      }
    }
    return e;
  }

  function evalAt(s, t) {
    const p = s.degree, k = s.knots, P = s.ctrl, W = s.weights, n = P.length;
    const lo = k[p], hi = k[k.length - p - 1];
    t = Math.min(hi, Math.max(lo, t));
    // knot span i in [p, n-1] with k[i] <= t < k[i+1] (last non-empty span at t == hi)
    let i;
    if (t >= hi) { i = n - 1; while (i > p && k[i] >= k[i + 1]) i--; }
    else { i = n - 1; while (i > p && k[i] > t) i--; }
    const d = [];
    for (let j = 0; j <= p; j++) {
      const q = P[j + i - p], w = W ? W[j + i - p] : 1;
      d.push([q[0] * w, q[1] * w, w]);
    }
    for (let r = 1; r <= p; r++) {
      for (let j = p; j >= r; j--) {
        const den = k[j + 1 + i - r] - k[j + i - p];
        const a = den === 0 ? 0 : (t - k[j + i - p]) / den;
        d[j] = [(1 - a) * d[j - 1][0] + a * d[j][0], (1 - a) * d[j - 1][1] + a * d[j][1], (1 - a) * d[j - 1][2] + a * d[j][2]];
      }
    }
    const h = d[p];
    return [h[0] / h[2], h[1] / h[2]];
  }

  function flatten(s, tol) {
    try {
      const errs = validate(s);
      if (!isNum(tol) || tol <= 0) errs.push("tol is required and must be a finite number > 0");
      if (errs.length) return { pts: [], errors: errs };
      const p = s.degree, n = s.ctrl.length, k = s.knots;
      const MIN_DEPTH = 3, MAX_DEPTH = 24;
      const pts = [];
      const push = q => {
        const l = pts[pts.length - 1];
        if (!l || l[0] !== q[0] || l[1] !== q[1]) pts.push(q);
      };
      const distSeg = (q, a, b) => {
        const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
        let u = L ? ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L : 0;
        u = Math.max(0, Math.min(1, u));
        return Math.hypot(q[0] - a[0] - u * dx, q[1] - a[1] - u * dy);
      };
      // appends points after pa (already pushed) up to and including pb
      const sub = (ta, pa, tb, pb, depth) => {
        const tm = (ta + tb) / 2, pm = evalAt(s, tm);
        if (depth < MAX_DEPTH && (depth < MIN_DEPTH || distSeg(pm, pa, pb) > tol)) {
          sub(ta, pa, tm, pm, depth + 1);
          sub(tm, pm, tb, pb, depth + 1);
        } else push(pb);
      };
      const us = [];
      for (let i = p; i <= n; i++) if (!us.length || k[i] > us[us.length - 1]) us.push(k[i]);
      let prev = evalAt(s, us[0]);
      push(prev);
      for (let a = 0; a + 1 < us.length; a++) {
        const end = evalAt(s, us[a + 1]);
        sub(us[a], prev, us[a + 1], end, 0);
        prev = end;
      }
      return { pts, errors: [] };
    } catch (x) {
      return { pts: [], errors: ["flatten failed: " + (x && x.message ? x.message : String(x))] };
    }
  }

  return { validate, evalAt, flatten };
})();
if (typeof module !== "undefined") module.exports = SPLINE;
