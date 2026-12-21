// The module owner's caveat: the real OSACAD file had no INSERT and no DIMENSION, so the block and dimstyle
// checks passed without a real case. This drives them with a fixture that has both, then breaks each one.
const D = require('/tmp/osacad-new/cad/dxfcheck.js');
const fs = require('fs');
const FIX = '/tmp/osacad-new/cad/dxfcheck_fixtures/';
let fail = 0;
const ok = (n, c) => { if (!c) fail++; console.log((c ? 'ok   ' : 'FAIL ') + n); };
const find = (r, id) => (r.findings || []).find(f => f.id === id) || {};

const good = fs.readFileSync(FIX + 'good_r2010.dxf', 'utf8');
const pairs = t => { const L = t.split(/\r?\n/), p = []; for (let i = 0; i + 1 < L.length; i += 2) p.push([L[i].trim(), L[i + 1]]); return p; };

const g = D.check(good);
ok('the R2010 fixture passes every check (' + JSON.stringify(g.counts) + ')', g.counts.error === 0 && g.counts.warning === 0);

// what block does an INSERT use, and what dimstyle does the DIMENSION use
const P = pairs(good);
const insertBlock = (() => { for (let i = 0; i < P.length; i++) if (P[i][0] === '0' && P[i][1].trim() === 'INSERT') for (let j = i + 1; j < i + 8; j++) if (P[j][0] === '2') return P[j][1].trim(); })();
const dimStyle = (() => { for (let i = 0; i < P.length; i++) if (P[i][0] === '0' && P[i][1].trim() === 'DIMENSION') for (let j = i + 1; j < i + 14; j++) if (P[j][0] === '3') return P[j][1].trim(); })();
ok('the fixture has an INSERT of a real block (' + insertBlock + ')', !!insertBlock);
ok('the fixture has a DIMENSION using a real dimstyle (' + dimStyle + ')', !!dimStyle);

// break it: rename the BLOCK record only, leaving the INSERT pointing at the old name
let done = false;
const noBlock = P.map(([c, v], i) => {
  if (!done && c === '0' && v.trim() === 'BLOCK') {
    for (let j = i + 1; j < i + 6; j++) if (P[j][0] === '2' && P[j][1].trim() === insertBlock) { done = true; }
  }
  return [c, v];
});
const rebuild = (arr, patchAt) => { const o = []; arr.forEach(([c, v], i) => { if (patchAt && patchAt.i === i) { o.push(c, patchAt.v); return; } o.push(c, v); }); return o.join('\n'); };
let patched = -1;
for (let i = 0; i < P.length && patched < 0; i++) {
  if (P[i][0] === '0' && P[i][1].trim() === 'BLOCK') for (let j = i + 1; j < i + 14; j++) if (P[j][0] === '2' && P[j][1].trim() === insertBlock) { patched = j; break; }
}
ok('the block record was found to rename', patched > 0);
const t1 = rebuild(P, { i: patched, v: 'RENAMED_BLOCK\n' });
const r1 = D.check(t1);
ok('a block record that no longer matches its INSERT is reported (' + (find(r1, 'blockref.exists').severity || find(r1, 'tables.block_record').severity) + ')',
   ['error', 'warning'].includes(find(r1, 'blockref.exists').severity) || ['error', 'warning'].includes(find(r1, 'tables.block_record').severity));

// break it: rename the DIMSTYLE record the dimension uses
let dp = -1;
for (let i = 0; i < P.length && dp < 0; i++) {
  if (P[i][0] === '0' && P[i][1].trim() === 'DIMSTYLE') for (let j = i + 1; j < i + 10; j++) if (P[j][0] === '2' && P[j][1].trim() === dimStyle) { dp = j; break; }
}
ok('the dimstyle record was found to rename', dp > 0);
const t2 = rebuild(P, { i: dp, v: 'RENAMED_DIMSTYLE\n' });
const r2 = D.check(t2);
ok('a dimension whose dimstyle is gone is reported (' + (find(r2, 'dimstyle.exists').severity || 'none') + ')', ['error', 'warning'].includes(find(r2, 'dimstyle.exists').severity));

console.log(fail ? 'DXF REAL CASES: ' + fail + ' FAILED' : 'DXF REAL CASES: all checks passed');
process.exit(fail ? 1 : 0);
