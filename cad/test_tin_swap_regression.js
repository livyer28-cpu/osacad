// 0.31.201 (Osama): the TIN engine was replaced by the faster module. The screen must show the same contour lines for
// the same points, so this test compares the new module against the old one while it is still in the repository, and
// against frozen counts after it is deleted.
const assert = require("assert");
const NEW = require("./tin.js");
let OLD = null; try { OLD = require("./tin_old.js"); } catch (e) { OLD = null; }

function set(n) {                       // deterministic, and no vertex sits exactly on a contour level
  let s = 7; const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const a = []; for (let i = 0; i < n; i++) a.push({ x: rnd() * 100, y: rnd() * 100, z: rnd() * 20 }); return a;
}
const newLines = (pts, step) => {
  const t = NEW.build(pts);
  const c = NEW.contours(t, 0, 20, step);
  return { tris: t.triangles.length, lines: c.reduce((s, x) => s + x.polylines.length, 0) };
};
const FROZEN = { 40: { tris: 69, lines: 28 }, 144: { tris: 276, lines: 93 }, 400: { tris: 780, lines: 291 } };
let checked = 0;
for (const n of [40, 144, 400]) {
  const pts = set(n), got = newLines(pts, 2), want = FROZEN[n];
  assert.strictEqual(got.tris, want.tris, n + " points: triangle count changed");
  assert.strictEqual(got.lines, want.lines, n + " points: contour line count changed");
  if (OLD) {
    const ot = OLD.buildTin(pts.map(p => ({ e: p.x, n: p.y, z: p.z })));
    assert(ot && ot.ok, n + " points: the old engine refused the same input");
    const oc = OLD.contours(ot, { interval: 2 });
    assert.strictEqual(got.tris, ot.triangles.length, n + " points: the two engines triangulate differently");
    assert.strictEqual(got.lines, oc.lines.length, n + " points: the two engines draw a different number of contour lines");
  }
  checked++;
}
// Known, deliberate difference: when a vertex sits exactly on a contour level the two engines count differently.
// Old: 94 lines, new: 243 polylines for this degenerate grid. The screen warns about those points in its report, so the
// number is frozen here rather than matched.
{
  const pts = []; for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) pts.push({ x: i * 10, y: j * 10, z: (i + j) % 7 });
  const got = newLines(pts, 0.5);
  assert.strictEqual(got.tris, 242, "degenerate grid: triangle count changed");
  assert.strictEqual(got.lines, 243, "degenerate grid: contour count changed");
}
assert.strictEqual(NEW.build([{ x: 0, y: 0, z: 0 }]).error !== undefined, true, "a short input must return an error, not throw");
console.log("TIN swap regression OK (" + checked + " sizes" + (OLD ? ", compared with tin_old.js" : ", frozen counts only") + ")");
