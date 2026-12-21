const assert = require('assert');
const GM = require('./geomod.js');
const near = (a, b, eps = 1e-8) => assert(Math.abs(a - b) <= eps, `${a} != ${b}`);
const vnear = (a, b) => { near(a[0], b[0]); near(a[1], b[1]); };

// Multiple cutters: TRIM must retain both sides of the selected interval.
{
  const line = { t: 'LINE', a: [0, 0], b: [10, 0] };
  const c = [
    { t: 'LINE', a: [3, -2], b: [3, 2] },
    { t: 'LINE', a: [7, -2], b: [7, 2] },
    { t: 'LINE', a: [9, -2], b: [9, 2] }
  ];
  const a = GM.trim(line, c, [5, 0]);
  const b = GM.trim(line, c.slice().reverse(), [5, 0]);
  assert(a.changed && a.result.length === 2, 'TRIM with three cutters must retain two sides');
  assert(b.changed && b.result.length === 2, 'TRIM result must not depend on cutter order');
  vnear(a.result[0].a, [0, 0]); vnear(a.result[0].b, [3, 0]);
  vnear(a.result[1].a, [7, 0]); vnear(a.result[1].b, [10, 0]);
  vnear(a.result[0].a, b.result[0].a); vnear(a.result[0].b, b.result[0].b);
  vnear(a.result[1].a, b.result[1].a); vnear(a.result[1].b, b.result[1].b);
}

// A pick exactly on a cutter intersection is ambiguous and must be rejected, not silently assigned.
{
  const line = { t: 'LINE', a: [0, 0], b: [10, 0] };
  const cutters = [
    { t: 'LINE', a: [3, -2], b: [3, 2] },
    { t: 'LINE', a: [7, -2], b: [7, 2] }
  ];
  const r = GM.trim(line, cutters, [3, 0]);
  assert.strictEqual(r.changed, false, 'TRIM pick on intersection must be rejected as ambiguous');
  assert(/نقطة الاختيار تقع على حد فاصل/.test(r.reason), 'TRIM must explain boundary ambiguity in Arabic');
}

// ARC TRIM applies the same ambiguity rule when the pick is exactly on an interior intersection.
{
  const arc = { t: 'ARC', c: [0, 0], r: 5, a0: 0, a1: 180 };
  const cutter = { t: 'LINE', a: [0, -10], b: [0, 10] };
  const r = GM.trim(arc, [cutter], [0, 5]);
  assert.strictEqual(r.changed, false, 'ARC TRIM pick exactly on intersection must be rejected');
  assert(/نقطة الاختيار تقع على حد فاصل/.test(r.reason), 'ARC TRIM must explain boundary ambiguity in Arabic');
}

// EXTEND with multiple cutters chooses the nearest forward hit regardless of input order.
{
  const line = { t: 'LINE', a: [0, 0], b: [2, 0] };
  const nearCutter = { t: 'LINE', a: [5, -2], b: [5, 2] };
  const farCutter = { t: 'LINE', a: [8, -2], b: [8, 2] };
  const a = GM.extend(line, [nearCutter, farCutter], [1.9, 0]);
  const b = GM.extend(line, [farCutter, nearCutter], [1.9, 0]);
  assert(a.changed && b.changed, 'EXTEND with multiple cutters must succeed');
  vnear(a.result.b, [5, 0]); vnear(b.result.b, [5, 0]);
}

// If the current endpoint lies exactly on one cutter, EXTEND skips that zero-distance hit and uses the next one.
{
  const line = { t: 'LINE', a: [0, 0], b: [5, 0] };
  const touching = { t: 'LINE', a: [5, -2], b: [5, 2] };
  const next = { t: 'LINE', a: [8, -2], b: [8, 2] };
  const r = GM.extend(line, [touching, next], [4.9, 0]);
  assert(r.changed, 'EXTEND must skip a zero-distance cutter hit and continue to the next boundary');
  vnear(r.result.b, [8, 0]);
}

console.log('PASS: multi-cutter TRIM/EXTEND and exact-intersection boundary cases');
