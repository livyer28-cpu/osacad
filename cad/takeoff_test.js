/* =====================================================================
 * OSACAD — tests for the quantity take-off module (cad/takeoff.js)
 * Run:  node cad/takeoff_test.js
 *
 * Every expected number below is computed by hand in the comment next to
 * it. The drawings are generated here, so the true quantities are known
 * exactly before the module ever sees them.
 * ===================================================================== */
'use strict';

var T = require('./takeoff.js');

var passed = 0, failed = 0;
var failures = [];

function ok(name, cond, detail) {
  if (cond) { passed++; console.log('PASS  ' + name); }
  else {
    failed++;
    failures.push(name + (detail ? ' — ' + detail : ''));
    console.log('FAIL  ' + name + (detail ? ' — ' + detail : ''));
  }
}

function eq(name, actual, expected, tol) {
  tol = (tol === undefined) ? 1e-12 : tol;
  var good = typeof actual === 'number' && isFinite(actual) && Math.abs(actual - expected) <= tol;
  ok(name, good, 'expected ' + expected + ', got ' + actual);
}

function eqExact(name, actual, expected) {
  ok(name, actual === expected, 'expected exactly ' + expected + ', got ' + actual);
}

/* ---------- drawing builders ---------- */
function rectPts(x0, y0, x1, y1) {
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

function poly(layer, pts, closed) {
  return { type: 'LWPOLYLINE', layer: layer, pts: pts, closed: !!closed };
}

function line(layer, x1, y1, x2, y2) {
  return { type: 'LINE', layer: layer, x1: x1, y1: y1, x2: x2, y2: y2 };
}

function slabRule(layer, unit, sizeUnit, thickness, extra) {
  var r = T.emptyRule(layer);
  r.kind = 'slab'; r.unit = unit; r.sizeUnit = sizeUnit; r.thickness = thickness;
  r.faces = { sides: 0, bottom: true, top: false, edge: false, all: false };
  if (extra) Object.keys(extra).forEach(function (k) { r[k] = extra[k]; });
  return r;
}

/* =====================================================================
 * TEST 1 — plain rectangular slab, drawing in mm
 * 6000 x 10000 mm = 6 x 10 m = 60 m2
 * thickness 200 mm = 0.2 m  ->  60 x 0.2 = 12 m3
 * soffit = 60 m2
 * ===================================================================== */
(function test1() {
  var res = T.computeTakeoff({
    entities: [poly('SLAB', rectPts(0, 0, 6000, 10000), true)],
    rules: [slabRule('SLAB', 'mm', 'mm', 200)],
    meta: { project: 'اختبار 1', drawing: 'بلاطة 6x10' }
  });
  eq('T1 area m2 = 60', res.totals.areaM2, 60);
  eqExact('T1 concrete m3 = 12 (exact)', res.totals.concreteM3, 12);
  eq('T1 shuttering m2 = 60', res.totals.shutteringM2, 60);
  eq('T1 length of closed loop = 0', res.totals.lengthM, 0);
  ok('T1 one layer counted', res.layers.length === 1);
  ok('T1 report has a formula line', /المعادلة:/.test(res.report.text));
  ok('T1 report prints the assumption list', /الافتراضات/.test(res.report.text));
})();

/* =====================================================================
 * TEST 2 — slab with a rectangular hole (nested closed polylines)
 * outer 10 x 6 = 60, hole 2 x 2 = 4  ->  net 56 m2
 * thickness 0.2 -> 11.2 m3
 * ===================================================================== */
(function test2() {
  var res = T.computeTakeoff({
    entities: [
      poly('SLAB', rectPts(0, 0, 10, 6), true),
      poly('SLAB', rectPts(4, 2, 6, 4), true)
    ],
    rules: [slabRule('SLAB', 'm', 'm', 0.2)]
  });
  eq('T2 net area = 56 (hole deducted)', res.totals.areaM2, 56);
  eqExact('T2 concrete = 11.2 (exact)', res.totals.concreteM3, 11.2);
  ok('T2 report mentions the deducted hole', /خصم 1 فتحة/.test(res.report.text));
})();

/* =====================================================================
 * TEST 3 — arcs / bulges (stadium shape)
 * pts (0,0) - (10,0) straight, semicircle r=2 to (10,4), straight to (0,4),
 * semicircle back to (0,0).
 * area    = 10*4 + 2 * (pi*2^2/2) = 40 + 4*pi = 52.5663706143592
 * perimeter = 10 + 10 + 2*(pi*2) = 20 + 4*pi = 32.5663706143592
 * ===================================================================== */
(function test3() {
  var pts = [
    { x: 0, y: 0, bulge: 0 },
    { x: 10, y: 0, bulge: 1 },
    { x: 10, y: 4, bulge: 0 },
    { x: 0, y: 4, bulge: 1 }
  ];
  var m = T.polyMetrics(pts, true);
  eq('T3 stadium area = 40 + 4π', m.area, 40 + 4 * Math.PI, 1e-9);
  eq('T3 stadium perimeter = 20 + 4π', m.perimeter, 20 + 4 * Math.PI, 1e-9);

  var res = T.computeTakeoff({
    entities: [{ type: 'LWPOLYLINE', layer: 'TANK', vertices: pts, closed: true }],
    rules: [slabRule('TANK', 'm', 'm', 0.25)]
  });
  eq('T3 slab area with arcs', res.totals.areaM2, 40 + 4 * Math.PI, 1e-9);
  eq('T3 concrete with arcs = area × 0.25', res.totals.concreteM3, (40 + 4 * Math.PI) * 0.25, 1e-9);

  /* full circle drawn as a 2-vertex bulge polyline: r = 2.5 */
  var circ = { type: 'CIRCLE', layer: 'C', cx: 0, cy: 0, r: 2.5 };
  var res2 = T.computeTakeoff({
    entities: [circ],
    rules: [slabRule('C', 'm', 'm', 0.3)]
  });
  eq('T3 circle area = π r²', res2.totals.areaM2, Math.PI * 2.5 * 2.5, 1e-9);
  eq('T3 circle concrete = area × 0.3', res2.totals.concreteM3, Math.PI * 2.5 * 2.5 * 0.3, 1e-9);
})();

/* =====================================================================
 * TEST 4 — HATCH boundary with an island, plus a duplicate closed
 * polyline of the same outline (must not be counted twice)
 * hatch outer 8 x 5 = 40, island 1 x 1 = 1 -> 39 m2
 * thickness 0.15 -> 5.85 m3
 * ===================================================================== */
(function test4() {
  var hatch = {
    type: 'HATCH', layer: 'FLOOR',
    loops: [
      rectPts(0, 0, 8, 5).map(function (p) { return { x: p[0], y: p[1] }; }),
      rectPts(3, 2, 4, 3).map(function (p) { return { x: p[0], y: p[1] }; })
    ]
  };
  var res = T.computeTakeoff({
    entities: [hatch, poly('FLOOR', rectPts(0, 0, 8, 5), true)],
    rules: [slabRule('FLOOR', 'm', 'm', 0.15)]
  });
  eq('T4 hatch area with island = 39', res.totals.areaM2, 39);
  eqExact('T4 concrete = 5.85 (exact)', res.totals.concreteM3, 5.85);
  ok('T4 duplicate polyline not double counted', /مش محسوبة/.test(res.report.text));
})();

/* =====================================================================
 * TEST 5 — block references (INSERT) as columns
 * block COL = 0.4 x 0.4 closed polyline at origin (metres)
 * 12 inserts, one rotated 30°, one scaled 1.0
 * count = 12
 * concrete = 12 × 0.4 × 0.4 × 3 = 5.76 m3
 * shuttering (4 faces) = 12 × 2 × (0.4+0.4) × 3 = 57.6 m2
 * ===================================================================== */
(function test5() {
  var blocks = {
    COL: { entities: [poly('0', rectPts(0, 0, 0.4, 0.4), true)] }
  };
  var ents = [];
  for (var i = 0; i < 12; i++) {
    ents.push({
      type: 'INSERT', layer: 'COLS', block: 'COL',
      x: i * 3, y: 0, sx: 1, sy: 1, rotationDeg: (i === 0 ? 30 : 0)
    });
  }
  var rule = T.emptyRule('COLS');
  rule.kind = 'column'; rule.unit = 'm'; rule.sizeUnit = 'm';
  rule.width = 0.4; rule.depth = 0.4; rule.height = 3;
  rule.faces = { sides: 4, bottom: false, top: false, edge: false, all: true };

  var res = T.computeTakeoff({ entities: ents, blocks: blocks, rules: [rule] });
  eqExact('T5 column count = 12', res.layers[0].count, 12);
  eqExact('T5 columns concrete = 5.76 (exact)', res.totals.concreteM3, 5.76);
  eqExact('T5 columns shuttering = 57.6 (exact)', res.totals.shutteringM2, 57.6);
  eq('T5 block geometry area measured once per column = 12 × 0.16', res.totals.areaM2, 1.92);
})();

/* =====================================================================
 * TEST 6 — beams as open polylines, with stray edge lines on the layer
 * 3 beams × 6 m = 18 m
 * w = 0.25, h = 0.6
 * concrete  = 18 × 0.25 × 0.6 = 2.7 m3
 * shuttering = 18 × (2×0.6 + 0.25) = 18 × 1.45 = 26.1 m2
 * ===================================================================== */
(function test6() {
  var ents = [
    poly('BEAM', [[0, 0], [6, 0]], false),
    poly('BEAM', [[0, 2], [6, 2]], false),
    poly('BEAM', [[0, 4], [6, 4]], false)
  ];
  /* six stray lines (the beam edges) — must NOT be added to the length */
  for (var i = 0; i < 3; i++) {
    ents.push(line('BEAM', 0, i * 2 - 0.1, 6, i * 2 - 0.1));
    ents.push(line('BEAM', 0, i * 2 + 0.1, 6, i * 2 + 0.1));
  }
  var rule = T.emptyRule('BEAM');
  rule.kind = 'beam'; rule.unit = 'm'; rule.sizeUnit = 'm';
  rule.width = 0.25; rule.height = 0.6;
  rule.faces = { sides: 2, bottom: true, top: false, edge: false, all: false };

  var res = T.computeTakeoff({ entities: ents, rules: [rule] });
  eqExact('T6 beam length = 18 (polylines only)', res.totals.lengthM, 18);
  eqExact('T6 beam concrete = 2.7 (exact)', res.totals.concreteM3, 2.7);
  eqExact('T6 beam shuttering = 26.1 (exact)', res.totals.shutteringM2, 26.1);
  ok('T6 report says the 6 lines were ignored', /تم تجاهل 6 خط/.test(res.report.text));
})();

/* =====================================================================
 * TEST 7 — a layer with no rule is excluded, never guessed
 * ===================================================================== */
(function test7() {
  var res = T.computeTakeoff({
    entities: [
      poly('SLAB', rectPts(0, 0, 10, 6), true),
      poly('MISC', rectPts(0, 0, 50, 50), true),
      line('OTHER', 0, 0, 100, 0)
    ],
    rules: [slabRule('SLAB', 'm', 'm', 0.2)]
  });
  eq('T7 only the ruled layer is measured', res.totals.areaM2, 60);
  eqExact('T7 concrete only from the ruled layer', res.totals.concreteM3, 12);
  ok('T7 two layers reported as excluded', res.excluded.length === 2);
  ok('T7 excluded layers listed in the report', /الطبقات المستبعدة[\s\S]*MISC[\s\S]*OTHER/.test(res.report.text));

  /* rule set to "ignore" is also excluded, not measured */
  var r2 = slabRule('MISC', 'm', 'm', 0.2);
  r2.kind = 'ignore';
  var res2 = T.computeTakeoff({
    entities: [poly('MISC', rectPts(0, 0, 50, 50), true)],
    rules: [r2]
  });
  eq('T7 ignore rule measures nothing', res2.totals.areaM2, 0);
  ok('T7 ignore rule shows as excluded', res2.excluded.length === 1);
})();

/* =====================================================================
 * TEST 8 — drawing in cm, sizes entered in cm
 * 600 x 1000 cm = 60 m2, thickness 20 cm = 0.2 m -> 12 m3
 * ===================================================================== */
(function test8() {
  var res = T.computeTakeoff({
    entities: [poly('SLAB', rectPts(0, 0, 600, 1000), true)],
    rules: [slabRule('SLAB', 'cm', 'cm', 20)]
  });
  eq('T8 area in cm drawing = 60 m2', res.totals.areaM2, 60);
  eqExact('T8 concrete in cm drawing = 12 (exact)', res.totals.concreteM3, 12);
})();

/* =====================================================================
 * TEST 9 — steel from the user's own bar schedule
 * row1: 20 bars × 6.0 m × 1.578 kg/m = 120 m, 189.36 kg
 * row2: 10 bars × 12.0 m × 0.888 kg/m = 120 m, 106.56 kg
 * totals: 240 m, 295.92 kg
 * row3: no weight/m -> length only, weight not invented
 * ===================================================================== */
(function test9() {
  var res = T.computeTakeoff({
    entities: [],
    rules: [],
    steel: [
      { mark: 'B1', diameter: 16, count: 20, lengthM: 6, weightPerM: 1.578 },
      { mark: 'B2', diameter: 12, count: 10, lengthM: 12, weightPerM: 0.888 },
      { mark: 'B3', diameter: 8, count: 5, lengthM: 4 }
    ]
  });
  eq('T9 steel total length = 120+120+20 = 260', res.totals.steelLengthM, 260, 1e-9);
  eq('T9 steel total weight = 189.36+106.56', res.totals.steelWeightKg, 295.92, 1e-9);
  ok('T9 third row weight is null, not zero', res.steel.items[2].totalWeightKg === null);
  ok('T9 report flags the row without weight/m', /وزن المتر مش مُدخل/.test(res.report.text));
  ok('T9 steel grouped per diameter', res.steel.byDiameter.length === 3);
})();

/* =====================================================================
 * TEST 10 — CSV and XLSX output
 * ===================================================================== */
(function test10() {
  var res = T.computeTakeoff({
    entities: [
      poly('SLAB', rectPts(0, 0, 10, 6), true),
      poly('BEAM', [[0, 0], [6, 0]], false)
    ],
    rules: [
      slabRule('SLAB', 'm', 'm', 0.2),
      (function () {
        var r = T.emptyRule('BEAM');
        r.kind = 'beam'; r.unit = 'm'; r.sizeUnit = 'm'; r.width = 0.25; r.height = 0.6;
        r.faces = { sides: 2, bottom: true, top: false, edge: false, all: false };
        return r;
      })()
    ],
    steel: [{ mark: 'B1', diameter: 16, count: 20, lengthM: 6, weightPerM: 1.578 }],
    meta: { project: 'مشروع اختبار', drawing: 'رسم 1', date: '2026-12-12' }
  });

  var csv = T.toCSV(res);
  ok('T10 CSV starts with UTF-8 BOM', csv.charCodeAt(0) === 0xFEFF);
  ok('T10 CSV has the items header', csv.indexOf('الطبقة,نوع العنصر') >= 0);
  ok('T10 CSV has concrete 12', /,12,م³/.test(csv));
  ok('T10 CSV has the steel row', csv.indexOf('B1') >= 0);

  var xlsx = T.toXLSX(res);
  ok('T10 XLSX is a zip (PK signature)', xlsx[0] === 0x50 && xlsx[1] === 0x4b);

  /* minimal zip reader: walk local file headers */
  function readZip(bytes) {
    var files = {}, pos = 0;
    while (pos + 4 <= bytes.length) {
      var sig = bytes[pos] | (bytes[pos + 1] << 8) | (bytes[pos + 2] << 16) | (bytes[pos + 3] << 24);
      if (sig !== 0x04034b50) break;
      var method = bytes[pos + 8] | (bytes[pos + 9] << 8);
      var compSize = bytes[pos + 18] | (bytes[pos + 19] << 8) | (bytes[pos + 20] << 16) | (bytes[pos + 21] << 24);
      var nameLen = bytes[pos + 26] | (bytes[pos + 27] << 8);
      var extraLen = bytes[pos + 28] | (bytes[pos + 29] << 8);
      var name = '';
      for (var i = 0; i < nameLen; i++) name += String.fromCharCode(bytes[pos + 30 + i]);
      var start = pos + 30 + nameLen + extraLen;
      var data = bytes.subarray(start, start + compSize);
      files[name] = { method: method, data: data };
      pos = start + compSize;
    }
    return files;
  }

  var z = readZip(xlsx);
  var names = Object.keys(z);
  ok('T10 zip has [Content_Types].xml', !!z['[Content_Types].xml']);
  ok('T10 zip has xl/workbook.xml', !!z['xl/workbook.xml']);
  ok('T10 zip has 5 worksheets', names.filter(function (n) { return /^xl\/worksheets\/sheet\d+\.xml$/.test(n); }).length === 5);
  ok('T10 all entries stored uncompressed', names.every(function (n) { return z[n].method === 0; }));

  function text(u8) {
    var s = '';
    for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
    try { return decodeURIComponent(escape(s)); } catch (e) { return s; }
  }
  var sheet1 = text(z['xl/worksheets/sheet1.xml'].data);
  ok('T10 sheet1 has the items header row', sheet1.indexOf('نوع العنصر') >= 0);
  ok('T10 sheet1 has the slab row', sheet1.indexOf('خرسانة البلاطة') >= 0);
  var wb = text(z['xl/workbook.xml'].data);
  ok('T10 workbook lists the sheet names', wb.indexOf('البنود') >= 0 && wb.indexOf('الحديد') >= 0);
  ok('T10 sheets are right-to-left', sheet1.indexOf('rightToLeft="1"') >= 0);
})();

/* =====================================================================
 * TEST 11 — text ignored, unsupported types reported by name
 * ===================================================================== */
(function test11() {
  var res = T.computeTakeoff({
    entities: [
      poly('SLAB', rectPts(0, 0, 10, 6), true),
      { type: 'TEXT', layer: 'SLAB', text: 'سقف الدور الأول', x: 1, y: 1 },
      { type: 'SPLINE', layer: 'SLAB', pts: [[0, 0], [1, 1], [2, 0]] },
      { type: 'DIMENSION', layer: 'SLAB' }
    ],
    rules: [slabRule('SLAB', 'm', 'm', 0.2)]
  });
  eq('T11 text/spline do not change the area', res.totals.areaM2, 60);
  ok('T11 spline reported as unsupported', res.unsupported.some(function (u) { return u.type === 'SPLINE'; }));
  ok('T11 report lists unsupported items', /عناصر مش مدعومة/.test(res.report.text));
  eqExact('T11 text counted in the layer stats', res.layers[0].counts.text, 1);
})();

/* =====================================================================
 * TEST 12 — degenerate geometry never produces NaN
 * ===================================================================== */
(function test12() {
  var res = T.computeTakeoff({
    entities: [
      { type: 'LWPOLYLINE', layer: 'X', pts: [[0, 0], [0, 0], [0, 0]], closed: true },
      { type: 'LINE', layer: 'X', x1: 5, y1: 5, x2: 5, y2: 5 },
      { type: 'ARC', layer: 'X', cx: 0, cy: 0, r: 2, startAngle: 0, endAngle: 90 }
    ],
    rules: [slabRule('X', 'm', 'm', 0.2)]
  });
  var anyNaN = res.items.some(function (it) { return typeof it.qty === 'number' && !isFinite(it.qty); });
  ok('T12 no NaN or Infinity in quantities', !anyNaN);
  eq('T12 degenerate loop area = 0', res.totals.areaM2, 0);
  eq('T12 quarter arc length = 2 × π/2', res.totals.lengthM, Math.PI, 1e-9);
})();

/* =====================================================================
 * TEST 13 — missing dimension: the line is reported, not computed
 * slab with no thickness -> concrete not computed, area still measured
 * ===================================================================== */
(function test13() {
  var res = T.computeTakeoff({
    entities: [poly('SLAB', rectPts(0, 0, 10, 6), true)],
    rules: [slabRule('SLAB', 'm', 'm', null)]
  });
  eq('T13 area still measured = 60', res.totals.areaM2, 60);
  eqExact('T13 concrete total = 0, not guessed', res.totals.concreteM3, 0);
  var line = res.items.filter(function (it) { return it.item === 'خرسانة البلاطة'; })[0];
  ok('T13 concrete line exists with no quantity', !!line && line.qty === null);
  ok('T13 report says the thickness is missing', /السمك مش مُدخل/.test(res.report.text));
})();

/* =====================================================================
 * TEST 14 — combined drawing: totals are the exact sum of the parts
 * slab 60 m2 × 0.2 = 12
 * beams 18 m × 0.25 × 0.6 = 2.7
 * columns 12 × 0.4 × 0.4 × 3 = 5.76
 * total concrete = 20.46 m3
 * ===================================================================== */
(function test14() {
  var ents = [
    poly('SLAB', rectPts(0, 0, 10, 6), true),
    poly('BEAM', [[0, 0], [6, 0]], false),
    poly('BEAM', [[0, 2], [6, 2]], false),
    poly('BEAM', [[0, 4], [6, 4]], false)
  ];
  for (var i = 0; i < 12; i++) {
    ents.push({ type: 'INSERT', layer: 'COLS', block: 'COL', x: i * 3, y: 0, sx: 1, sy: 1 });
  }
  var beam = T.emptyRule('BEAM');
  beam.kind = 'beam'; beam.unit = 'm'; beam.sizeUnit = 'm'; beam.width = 0.25; beam.height = 0.6;
  beam.faces = { sides: 2, bottom: true, top: false, edge: false, all: false };
  var col = T.emptyRule('COLS');
  col.kind = 'column'; col.unit = 'm'; col.sizeUnit = 'm';
  col.width = 0.4; col.depth = 0.4; col.height = 3;
  col.faces = { sides: 4, bottom: false, top: false, edge: false, all: true };

  var res = T.computeTakeoff({
    entities: ents,
    blocks: { COL: { entities: [poly('0', rectPts(0, 0, 0.4, 0.4), true)] } },
    rules: [slabRule('SLAB', 'm', 'm', 0.2), beam, col]
  });
  eq('T14 concrete = 12 + 2.7 + 5.76', res.totals.concreteM3, 12 + 2.7 + 5.76, 1e-12);
  eq('T14 shuttering = 60 + 26.1 + 57.6', res.totals.shutteringM2, 60 + 26.1 + 57.6, 1e-12);
  eq('T14 length = 18', res.totals.lengthM, 18, 1e-12);
  ok('T14 three layers measured', res.layers.length === 3);
  var sumItems = res.items.filter(function (it) { return it.itemKey === 'concrete'; })
    .reduce(function (a, b) { return a + b.qty; }, 0);
  eq('T14 total equals the sum of the printed item lines', sumItems, res.totals.concreteM3, 1e-12);
})();

/* =====================================================================
 * TEST 15 — saving and loading a rule set
 * ===================================================================== */
(function test15() {
  var store = T.TakeoffStore();
  var rules = [slabRule('SLAB', 'mm', 'mm', 200)];
  var steel = [{ mark: 'B1', diameter: 16, count: 20, lengthM: 6, weightPerM: 1.578 }];
  store.save('مشروع فيلا', { rules: rules, steel: steel });
  ok('T15 rule set appears in the list', store.list().indexOf('مشروع فيلا') >= 0);
  var back = store.load('مشروع فيلا');
  ok('T15 rule set loads back', !!back && back.rules.length === 1);
  eq('T15 loaded thickness is kept', back.rules[0].thickness, 200);
  ok('T15 loaded steel row is kept', back.steel.length === 1 && back.steel[0].count === 20);
  var json = store.toJSON({ rules: rules, steel: steel });
  var again = store.fromJSON(json);
  ok('T15 JSON round-trip keeps the layer unit', again.rules[0].unit === 'mm');
  store.remove('مشروع فيلا');
  ok('T15 rule set removed', store.load('مشروع فيلا') === null);
})();

/* =====================================================================
 * TEST 16 — wall with two exposed faces and a shutter-only layer
 * wall: length 12 m, thickness 0.25, height 3
 *   concrete = 12 × 0.25 × 3 = 9 m3, shuttering = 12 × 3 × 2 = 72 m2
 * shutter-only: area 20 m2, no concrete
 * ===================================================================== */
(function test16() {
  var wall = T.emptyRule('WALL');
  wall.kind = 'wall'; wall.unit = 'm'; wall.sizeUnit = 'm';
  wall.thickness = 0.25; wall.height = 3;
  wall.faces = { sides: 2, bottom: false, top: false, edge: false, all: false };

  var sh = T.emptyRule('SHUT');
  sh.kind = 'shutter'; sh.unit = 'm'; sh.sizeUnit = 'm'; sh.shutterBasis = 'area';

  var res = T.computeTakeoff({
    entities: [
      poly('WALL', [[0, 0], [12, 0]], false),
      poly('SHUT', rectPts(0, 0, 5, 4), true)
    ],
    rules: [wall, sh]
  });
  eqExact('T16 wall concrete = 9 (exact)', res.totals.concreteM3, 9);
  eqExact('T16 wall shuttering = 72 (exact)', res.totals.shutteringM2, 72 + 20);
  ok('T16 shutter layer adds no concrete', res.items.filter(function (it) {
    return it.layer === 'SHUT' && it.itemKey === 'concrete';
  }).length === 0);
})();

/* =====================================================================
 * TEST 17 — block with nested block and layer-0 children inheriting
 * the insert layer; missing block reported, not silently dropped
 * ===================================================================== */
(function test17() {
  var blocks = {
    INNER: { entities: [poly('0', rectPts(0, 0, 1, 1), true)] },
    OUTER: { entities: [{ type: 'INSERT', block: 'INNER', x: 0, y: 0 }] }
  };
  var res = T.computeTakeoff({
    entities: [
      { type: 'INSERT', layer: 'SHAPES', block: 'OUTER', x: 0, y: 0 },
      { type: 'INSERT', layer: 'SHAPES', block: 'NOPE', x: 0, y: 0 }
    ],
    blocks: blocks,
    rules: [slabRule('SHAPES', 'm', 'm', 0.1)]
  });
  eq('T17 nested block area = 1 m2', res.totals.areaM2, 1);
  eqExact('T17 concrete = 0.1 (exact)', res.totals.concreteM3, 0.1);
  ok('T17 missing block is reported', res.unsupported.some(function (u) { return /بلوك غير موجود/.test(u.reason); }));
  eqExact('T17 two inserts counted', res.layers[0].counts.insert, 2);
})();

/* =====================================================================
 * TEST 18 — circular wall: length from the perimeter of the closed loop
 * r = 3 m -> perimeter = 2π×3 = 18.8495559 m
 * thickness 0.2, height 2.5 -> concrete = 9.42477796 m3
 * shuttering 2 faces = 18.8495559 × 2.5 × 2 = 94.2477796 m2
 * ===================================================================== */
(function test18() {
  var wall = T.emptyRule('TANK');
  wall.kind = 'wall'; wall.unit = 'm'; wall.sizeUnit = 'm';
  wall.thickness = 0.2; wall.height = 2.5;
  wall.faces = { sides: 2, bottom: false, top: false, edge: false, all: false };

  var res = T.computeTakeoff({
    entities: [{ type: 'CIRCLE', layer: 'TANK', cx: 0, cy: 0, r: 3 }],
    rules: [wall]
  });
  eq('T18 wall length = perimeter 2πr', res.totals.lengthM, 2 * Math.PI * 3, 1e-9);
  eq('T18 circular wall concrete', res.totals.concreteM3, 2 * Math.PI * 3 * 0.2 * 2.5, 1e-9);
  eq('T18 circular wall shuttering', res.totals.shutteringM2, 2 * Math.PI * 3 * 2.5 * 2, 1e-9);
  ok('T18 report names the perimeter source', /محيط الأشكال المغلقة/.test(res.report.text));
})();

/* =====================================================================
 * TEST 19 — mapEntity hook: the app's own entity shape is mapped first
 * ===================================================================== */
(function test19() {
  var res = T.computeTakeoff({
    entities: [{ shape: 'rect', lay: 'A', x0: 0, y0: 0, x1: 10, y1: 6 }],
    mapEntity: function (e) {
      if (e && e.shape === 'rect') {
        return {
          type: 'LWPOLYLINE', layer: e.lay, closed: true,
          pts: [[e.x0, e.y0], [e.x1, e.y0], [e.x1, e.y1], [e.x0, e.y1]]
        };
      }
      return e;
    },
    rules: [slabRule('A', 'm', 'm', 0.2)]
  });
  eq('T19 mapped entity area = 60', res.totals.areaM2, 60);
  eqExact('T19 mapped entity concrete = 12 (exact)', res.totals.concreteM3, 12);
})();

/* ---------- summary ---------- */
console.log('');
console.log('=====================================');
console.log('PASSED: ' + passed + '   FAILED: ' + failed);
if (failed) {
  console.log('');
  failures.forEach(function (f) { console.log('  ✗ ' + f); });
  process.exit(1);
}
console.log('ALL TESTS OK');

