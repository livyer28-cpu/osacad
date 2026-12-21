/* dxfcheck.js - فحص مستند الرسم الداخلي قبل الحفظ، بلا تبعيات خارجية. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.DxfCheck = Object.assign(typeof DxfCheck !== "undefined" && DxfCheck ? DxfCheck : {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var TYPES = { LINE:1, CIRCLE:1, ARC:1, PLINE:1, TEXT:1, INSERT:1, HATCH:1,
    ELLIPSE:1, DIM:1, POINT:1, SOLID:1 };
  var SEV_RANK = { error: 0, warn: 1, info: 2 };
  var DEFAULTS = { tolerance: 1e-6, maxIssues: 500, ignoreLayers: [] };
  var FIX = {
    ZERO_LENGTH: 'راجع نقاط العنصر أو نصف القطر.',
    DUPLICATE: 'احذف النسخة المكررة أو اترك واحدة فقط.',
    LAYER_MISSING: 'عيّن للعنصر ليرًا صالحًا قبل الحفظ.',
    UNDEFINED_LAYER: 'أضف اللير لجدول الليرز أو انقل العنصر للير موجود.',
    TEXT_EMPTY: 'اكتب نصًا أو احذف العنصر الفارغ.',
    COORD_RANGE: 'راجع الإحداثيات؛ يجب أن تكون ضمن ±1e9.',
    UNSUPPORTED_TYPE: 'حوّل العنصر لنوع مدعوم أو احذفه.',
    MISSING_BLOCK: 'أنشئ البلوك المطلوب أو صحّح اسم المرجع.',
    NON_FINITE: 'استبدل NaN أو Infinity بقيمة رقمية صالحة.'
  };

  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function finite(n) { return typeof n === 'number' && isFinite(n); }
  function text(v) { return v == null ? '' : String(v); }
  function layerOf(e) { return e && e.layer != null ? String(e.layer) : ''; }
  function idOf(e, fallback) { return e && e.id != null ? String(e.id) : String(fallback); }
  function handleOf(e) { return e && e.handle != null ? String(e.handle) : ''; }
  function ignored(layer, list) { return list.indexOf(layer) !== -1; }
  function walkNumbers(v, fn) {
    if (typeof v === 'number') fn(v);
    else if (Array.isArray(v)) for (var i = 0; i < v.length; i++) walkNumbers(v[i], fn);
    else if (v && typeof v === 'object') for (var k in v) if (own(v, k)) walkNumbers(v[k], fn);
  }
  function rounded(n, tol) {
    if (!finite(n)) return String(n);
    var q = Math.round(n / tol) * tol;
    return String(Number(q.toPrecision(15)));
  }
  function stable(v, tol) {
    if (typeof v === 'number') return rounded(v, tol);
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(function (x) { return stable(x, tol); }).join(',') + ']';
    var keys = Object.keys(v).sort(), out = [];
    for (var i = 0; i < keys.length; i++) out.push(JSON.stringify(keys[i]) + ':' + stable(v[keys[i]], tol));
    return '{' + out.join(',') + '}';
  }
  function dist(a, b) {
    return a && b && finite(a[0]) && finite(a[1]) ? Math.hypot(a[0] - b[0], a[1] - b[1]) : Infinity;
  }
  function pointArea(points) {
    if (!Array.isArray(points) || points.length < 3) return 0;
    var a = 0;
    for (var i = 0; i < points.length; i++) {
      var p = points[i] || [], q = points[(i + 1) % points.length] || [];
      a += Number(p[0]) * Number(q[1]) - Number(q[0]) * Number(p[1]);
    }
    return Math.abs(a) / 2;
  }
  function zeroPointList(points, tol, min) {
    if (!Array.isArray(points) || points.length < min) return true;
    for (var i = 1; i < points.length; i++) if (dist(points[i - 1], points[i]) <= tol) return true;
    return false;
  }
  function geometryOf(e) {
    var out = {}, keys = Object.keys(e || {});
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (k !== 't' && k !== 'layer' && k !== 'id' && k !== 'handle') out[k] = e[k];
    }
    return out;
  }
  function entityZero(e, type, tol) {
    var a = e.a, b = e.b, c = e.c, p = e.p, pts = e.pts;
    if (type === 'LINE') return dist(a, b) <= tol;
    if (type === 'CIRCLE') return !finite(e.r) || e.r <= tol;
    if (type === 'ARC') return !finite(e.r) || e.r <= tol || Math.abs(Number(e.a1) - Number(e.a0)) <= tol;
    if (type === 'PLINE') return zeroPointList(pts, tol, 2) || (e.closed && pointArea(pts) <= tol);
    if (type === 'HATCH') return zeroPointList(pts, tol, 3) || pointArea(pts) <= tol;
    if (type === 'SOLID') return zeroPointList(pts, tol, 3) || pointArea(pts) <= tol;
    if (type === 'ELLIPSE') return !Array.isArray(e.m) || dist(e.m, [0, 0]) <= tol || !finite(e.ratio) || e.ratio <= tol;
    if (type === 'DIM') return !e.lastResolved || zeroPointList(e.lastResolved.points, tol, 2);
    if (type === 'POINT') return !Array.isArray(p) || p.length < 2;
    return false;
  }

  function checkDrawing(doc, options) {
    doc = doc && typeof doc === 'object' ? doc : {};
    options = options && typeof options === 'object' ? options : {};
    var tol = finite(options.tolerance) && options.tolerance > 0 ? options.tolerance : DEFAULTS.tolerance;
    var max = finite(options.maxIssues) && options.maxIssues >= 0 ? Math.floor(options.maxIssues) : DEFAULTS.maxIssues;
    var ignoredLayers = Array.isArray(options.ignoreLayers) ? options.ignoreLayers.map(String) : DEFAULTS.ignoreLayers;
    var layers = doc.layers && typeof doc.layers === 'object' ? doc.layers : {};
    var blocks = doc.blocks && typeof doc.blocks === 'object' ? doc.blocks : {};
    var all = [], ents = Array.isArray(doc.ents) ? doc.ents : [], k, i, b, be;
    for (i = 0; i < ents.length; i++) all.push({ e: ents[i] || {}, index: i });
    for (b in blocks) if (own(blocks, b)) {
      be = blocks[b] && Array.isArray(blocks[b].ents) ? blocks[b].ents : [];
      for (i = 0; i < be.length; i++) all.push({ e: be[i] || {}, index: ents.length + i });
    }
    var issues = [], duplicateMap = Object.create(null);
    function add(code, severity, rec, message) {
      if (issues.length >= max) return;
      var e = rec.e;
      issues.push({ code: code, severity: severity, entityId: idOf(e, rec.index), handle: handleOf(e), layer: layerOf(e),
        message: message, fixHint: FIX[code] || 'راجع العنصر قبل الحفظ.' });
    }
    for (var x = 0; x < all.length; x++) {
      var rec = all[x], e = rec.e, lay = layerOf(e), type = text(e.t).toUpperCase(), bad = false, out = false;
      if (ignored(lay, ignoredLayers)) continue;
      walkNumbers(e, function (n) { if (!finite(n)) bad = true; else if (Math.abs(n) > 1e9) out = true; });
      if (bad) add('NON_FINITE', 'error', rec, 'فيه قيمة رقمية غير صالحة في هندسة العنصر.');
      if (bad || out) add('COORD_RANGE', 'error', rec, 'إحداثي خارج النطاق المسموح أو غير صالح.');
      if (!lay || lay === '0') add('LAYER_MISSING', 'error', rec, 'العنصر من غير لير صالح.');
      else if (!own(layers, lay)) add('UNDEFINED_LAYER', 'error', rec, 'اللير المستخدم مش موجود في جدول الليرز.');
      if (!own(TYPES, type)) add('UNSUPPORTED_TYPE', 'error', rec, 'نوع العنصر غير مدعوم.');
      if (type === 'TEXT' && !text(e.s).trim()) add('TEXT_EMPTY', 'warn', rec, 'النص فاضي أو عبارة عن مسافات.');
      if (type === 'INSERT' && !own(blocks, text(e.name))) add('MISSING_BLOCK', 'error', rec, 'الـ INSERT بيشير لبلوك مش موجود.');
      if (own(TYPES, type) && entityZero(e, type, tol)) add('ZERO_LENGTH', 'error', rec, 'العنصر طوله أو مساحته صفر.');
      if (own(TYPES, type)) {
        var key = type + '|' + stable(geometryOf(e), tol);
        if (duplicateMap[key]) add('DUPLICATE', 'warn', rec, 'العنصر مطابق هندسيًا لعنصر سابق.');
        else duplicateMap[key] = rec.index + 1;
      }
    }
    issues.sort(function (a, b) {
      var s = SEV_RANK[a.severity] - SEV_RANK[b.severity];
      if (s) return s;
      var ai = parseInt(a.entityId, 10), bi = parseInt(b.entityId, 10);
      if (isFinite(ai) && isFinite(bi) && ai !== bi) return ai - bi;
      return String(a.entityId).localeCompare(String(b.entityId));
    });
    var counts = { error: 0, warn: 0, info: 0 };
    for (i = 0; i < issues.length; i++) counts[issues[i].severity]++;
    return { ok: counts.error === 0, counts: counts, issues: issues };
  }

  function selftest() {
    var pass = 0, fail = 0;
    function run(name, doc, code, opts, clean) {
      var r = checkDrawing(doc, opts), found = code && r.issues.some(function (x) { return x.code === code; });
      var ok = clean ? r.ok && r.issues.length === 0 : !!found;
      console.log((ok ? 'PASS ' : 'FAIL ') + name); if (ok) pass++; else fail++;
    }
    var good = { layers: { A: { color: 7, off: false } }, blocks: { DOOR: { ents: [] } }, ents: [] };
    run('مستند سليم', good, null, null, true);
    run('خط صفر', {layers:{A:{}},blocks:{},ents:[{t:'LINE',layer:'A',id:1,a:[0,0],b:[0,0]}]}, 'ZERO_LENGTH');
    run('دائرة سالبة', {layers:{A:{}},blocks:{},ents:[{t:'CIRCLE',layer:'A',id:2,c:[0,0],r:-1}]}, 'ZERO_LENGTH');
    run('قوس زاويته صفر', {layers:{A:{}},blocks:{},ents:[{t:'ARC',layer:'A',id:3,c:[0,0],r:2,a0:10,a1:10}]}, 'ZERO_LENGTH');
    run('Polyline نقاط متطابقة', {layers:{A:{}},blocks:{},ents:[{t:'PLINE',layer:'A',id:4,pts:[[0,0],[0,0]],closed:false}]}, 'ZERO_LENGTH');
    run('Ellipse محور صفر', {layers:{A:{}},blocks:{},ents:[{t:'ELLIPSE',layer:'A',id:5,c:[0,0],m:[0,0],ratio:1}]}, 'ZERO_LENGTH');
    run('Dimension ناقص', {layers:{A:{}},blocks:{},ents:[{t:'DIM',layer:'A',id:6,lastResolved:{points:[[1,1],[1,1]]},kind:'x',offset:1}]}, 'ZERO_LENGTH');
    run('Point صالح', {layers:{A:{}},blocks:{},ents:[{t:'POINT',layer:'A',id:7,p:[1,2]}]}, null, null, true);
    run('Solid مساحة صفر', {layers:{A:{}},blocks:{},ents:[{t:'SOLID',layer:'A',id:8,pts:[[0,0],[1,0],[2,0]]}]}, 'ZERO_LENGTH');
    run('تكرار', {layers:{A:{}},blocks:{},ents:[{t:'CIRCLE',layer:'A',id:9,c:[1,2],r:3},{t:'CIRCLE',layer:'A',id:10,c:[1.0000001,2],r:3}]}, 'DUPLICATE');
    run('لير 0', {layers:{A:{}},blocks:{},ents:[{t:'LINE',layer:'0',id:11,a:[0,0],b:[1,1]}]}, 'LAYER_MISSING');
    run('لير غير معرف', {layers:{A:{}},blocks:{},ents:[{t:'LINE',layer:'B',id:12,a:[0,0],b:[1,1]}]}, 'UNDEFINED_LAYER');
    run('نص فاضي', {layers:{A:{}},blocks:{},ents:[{t:'TEXT',layer:'A',id:13,p:[0,0],s:'  ',h:2}]}, 'TEXT_EMPTY');
    run('بلوك ناقص', {layers:{A:{}},blocks:{},ents:[{t:'INSERT',layer:'A',id:14,name:'NOPE',p:[0,0],s:1}]}, 'MISSING_BLOCK');
    run('رقم غير صالح', {layers:{A:{}},blocks:{},ents:[{t:'POINT',layer:'A',id:15,p:[NaN,0]}]}, 'NON_FINITE');
    run('نوع غير مدعوم', {layers:{A:{}},blocks:{},ents:[{t:'BEZIER',layer:'A',id:16}]}, 'UNSUPPORTED_TYPE');
    run('تجاهل لير', {layers:{},blocks:{},ents:[{t:'LINE',layer:'SKIP',id:17,a:[0,0],b:[0,0]}]}, null, {ignoreLayers:['SKIP']}, true);
    console.log('النتيجة: ' + pass + ' PASS، ' + fail + ' FAIL');
    return fail ? 1 : 0;
  }
  return { checkDrawing: checkDrawing, selftest: selftest };
});

if (typeof module === 'object' && module.exports && require.main === module && process.argv.indexOf('--selftest') !== -1) {
  process.exit(module.exports.selftest());
}
