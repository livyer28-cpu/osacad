// Guarded SPLINE flattening. spline.js (supplied checkpoint, unchanged) does the maths; this wrapper adds a hard work budget.
// The tolerance is never changed: if it cannot be met inside the budget the call fails with an error, returns NO points,
// and (only as information) a calculated looser tolerance that WOULD fit. The budget is checked while generating, so memory stays bounded.
const SPLINEGUARD = (function (S) {
  const DEF = { maxPts: 50000, maxEvals: 100000 };
  class Budget extends Error {}
  function flatten(s, tol, opt) {
    const o = Object.assign({}, DEF, opt || {});
    try {
      const errs = S.validate(s);
      if (typeof tol !== "number" || !isFinite(tol) || tol <= 0) errs.push("tol is required and must be a finite number > 0");
      if (!(o.maxPts >= 2) || !(o.maxEvals >= 2)) errs.push("budget must be at least 2");
      if (errs.length) return { pts: [], errors: errs };
      const p = s.degree, n = s.ctrl.length, k = s.knots; let evals = 0; const pts = [];
      const ev = t => { if (++evals > o.maxEvals) throw new Budget("evals"); return S.evalAt(s, t); };
      const push = q => { const l = pts[pts.length - 1]; if (!l || l[0] !== q[0] || l[1] !== q[1]) { if (pts.length >= o.maxPts) throw new Budget("points"); pts.push(q); } };
      const dist = (q, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy; let u = L ? ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L : 0; u = Math.max(0, Math.min(1, u)); return Math.hypot(q[0] - a[0] - u * dx, q[1] - a[1] - u * dy); };
      const sub = (ta, pa, tb, pb, d) => { const tm = (ta + tb) / 2, pm = ev(tm);
        if (d < 24 && (d < 3 || dist(pm, pa, pb) > tol)) { sub(ta, pa, tm, pm, d + 1); sub(tm, pm, tb, pb, d + 1); } else push(pb); };
      const us = []; for (let i = p; i <= n; i++) if (!us.length || k[i] > us[us.length - 1]) us.push(k[i]);
      let prev = ev(us[0]); push(prev);
      for (let a = 0; a + 1 < us.length; a++) { const end = ev(us[a + 1]); sub(us[a], prev, us[a + 1], end, 0); prev = end; }
      return { pts, errors: [], evals };
    } catch (x) {
      if (x instanceof Budget) return { pts: [], errors: ["SPLINE needs more than the work budget (" + o.maxPts + " points / " + o.maxEvals + " evaluations) at tolerance " + tol + "; nothing was generated"], over: true };
      return { pts: [], errors: ["flatten failed: " + (x && x.message ? x.message : String(x))] };
    }
  }
  // Information only: the smallest tolerance (tried in x2 steps above the requested one) that fits the budget. Never applied automatically.
  function suggestTol(s, tol, opt) { let t = tol; for (let i = 0; i < 60; i++) { t *= 2; const r = flatten(s, t, opt); if (!r.errors.length) return t; if (!r.over) return null; } return null; }
  return { flatten, suggestTol, DEF };
})(typeof SPLINE !== "undefined" ? SPLINE : require("./spline.js"));
if (typeof module !== "undefined") module.exports = SPLINEGUARD;
