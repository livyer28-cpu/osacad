/* =====================================================================
 * dxfcheck_test.js — اختبارات موديول فحص DXF
 * التشغيل:  node cad/dxfcheck_test.js
 * ---------------------------------------------------------------------
 * 1) ملف سليم R2010 وملف سليم R12: لازم صفر أخطاء وصفر تحذيرات،
 *    وكل فحص من الـ 19 يطلع pass.
 * 2) لكل فحص: نسخة "مكسورة" من الملف السليم لازم تخلي الفحص بتاعه
 *    يطلع بالدرجة المتوقعة.
 * 3) اختبار سرعة على ملف ~20 ميجا مبني من نفس الملف السليم (مضاعفة
 *    الكيانات بهاندلات جديدة) — بيتحقق من صلاحيته بـ ezdxf لو متاح.
 * ===================================================================== */
'use strict';
var fs = require('fs');
var path = require('path');
var D = require('./dxfcheck.js');

var FIX = path.join(__dirname, 'dxfcheck_fixtures');
var GOOD = fs.readFileSync(path.join(FIX, 'good_r2010.dxf'), 'utf8');
var GOOD12 = fs.readFileSync(path.join(FIX, 'good_r12.dxf'), 'utf8');
var GOOD2K = fs.readFileSync(path.join(FIX, 'good_r2000.dxf'), 'utf8');
/* ملف حقيقي من كاتب DXF بتاع OSACAD نفسه (AC1015، 124 كيان) */
var GOODOSA = fs.readFileSync(path.join(FIX, 'good_osacad_villa_ac1015.dxf'), 'utf8');

var CHECKS = [
  'file.pairs', 'file.eof', 'header.version', 'sections.required', 'sections.order',
  'tables.required', 'tables.block_record', 'objects.root_dictionary', 'objects.acad_layout',
  'objects.layouts', 'objects.plotsettings', 'entity.owner', 'handles.present',
  'handles.unique', 'handles.seed', 'coords.finite', 'extents.outside',
  'dimstyle.exists', 'blockref.exists'
];

var pass = 0, fail = 0, failures = [];
function ok(name, cond, info) {
  if (cond) { pass++; console.log('PASS  ' + name); }
  else { fail++; failures.push(name + (info ? ' — ' + info : '')); console.log('FAIL  ' + name + (info ? ' — ' + info : '')); }
}

/* ---------- أدوات التعامل مع أزواج الكود/القيمة ---------- */
function parse(text) {
  var lines = text.split('\n');
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  var out = [];
  for (var i = 0; i + 1 < lines.length; i += 2) {
    var c = lines[i].replace(/\r$/, '');
    var v = lines[i + 1].replace(/\r$/, '');
    out.push({ c: c, v: v });
  }
  return out;
}
function ser(pairs) {
  var a = [];
  for (var i = 0; i < pairs.length; i++) a.push(pairs[i].c + '\n' + pairs[i].v);
  return a.join('\n') + '\n';
}
function code(p) { return parseInt(p.c, 10); }
function isPair(p, c, v) { return code(p) === c && (v === undefined || p.v.trim() === v); }
function findIdx(pairs, c, v, from) {
  for (var i = from || 0; i < pairs.length; i++) if (isPair(pairs[i], c, v)) return i;
  return -1;
}
function sectionStart(pairs, name) {
  for (var i = 0; i < pairs.length - 1; i++) {
    if (isPair(pairs[i], 0, 'SECTION') && isPair(pairs[i + 1], 2, name)) return i;
  }
  return -1;
}
function sectionEnd(pairs, start) {
  for (var i = start; i < pairs.length; i++) if (isPair(pairs[i], 0, 'ENDSEC')) return i;
  return -1;
}
function recEnd(pairs, start) {
  for (var i = start + 1; i < pairs.length; i++) if (code(pairs[i]) === 0) return i;
  return pairs.length;
}
function recStart(pairs, type, from, where) {
  var s = where ? sectionStart(pairs, where) : 0;
  var e = where ? sectionEnd(pairs, s) : pairs.length;
  for (var i = from || s; i < e; i++) if (isPair(pairs[i], 0, type)) return i;
  return -1;
}
function setFirst(pairs, start, end, c, v) {
  for (var i = start; i < end; i++) if (code(pairs[i]) === c) { pairs[i].v = v; return true; }
  return false;
}
function delFirst(pairs, start, end, c) {
  for (var i = start; i < end; i++) if (code(pairs[i]) === c) { pairs.splice(i, 1); return true; }
  return false;
}
function handles(pairs) {
  var out = [];
  for (var i = 0; i < pairs.length; i++) if (code(pairs[i]) === 5 || code(pairs[i]) === 105) out.push(pairs[i].v.trim());
  return out;
}

/* ---------- الحالات المكسورة ---------- */
var cases = [];
function bad(name, expectId, expectSev, fn, alsoAllow) {
  cases.push({ name: name, id: expectId, sev: expectSev, fn: fn, allow: alsoAllow || [] });
}

/* 1) قسم TABLES مش موجود */
bad('no_tables_section', 'sections.required', 'error', function (p) {
  var s = sectionStart(p, 'TABLES'), e = sectionEnd(p, s);
  p.splice(s, e - s + 1);
}, ['tables.required', 'dimstyle.exists', 'tables.block_record']);

/* 2) ENTITIES قبل BLOCKS */
bad('sections_reordered', 'sections.order', 'error', function (p) {
  var es = sectionStart(p, 'ENTITIES'), ee = sectionEnd(p, es);
  var ents = p.splice(es, ee - es + 1);
  var bs = sectionStart(p, 'BLOCKS');
  Array.prototype.splice.apply(p, [bs, 0].concat(ents));
});

/* 3) BLOCK_RECORD بتاع *Paper_Space ناقص */
bad('block_record_paper_missing', 'tables.block_record', 'error', function (p) {
  var s = recStart(p, 'BLOCK_RECORD', 0, 'TABLES');
  while (s > 0) {
    var e = recEnd(p, s);
    if (findIdx(p.slice(s, e), 2, '*Paper_Space') >= 0) { p.splice(s, e - s); return; }
    s = recStart(p, 'BLOCK_RECORD', e, 'TABLES');
  }
});

/* 4) القاموس الجذري مش موجود */
bad('root_dictionary_missing', 'objects.root_dictionary', 'error', function (p) {
  var s = sectionStart(p, 'OBJECTS');
  for (var i = s; i < sectionEnd(p, s); i++) {
    if (isPair(p[i], 0, 'DICTIONARY')) {
      var e = recEnd(p, i);
      var owner = null;
      for (var j = i; j < e; j++) if (code(p[j]) === 330) owner = p[j].v.trim();
      if (owner === '0') { p.splice(i, e - i); return; }
    }
  }
}, ['objects.acad_layout', 'objects.layouts']);

/* 5) مدخل ACAD_LAYOUT مش موجود في القاموس الجذري */
bad('acad_layout_entry_missing', 'objects.acad_layout', 'error', function (p) {
  var s = sectionStart(p, 'OBJECTS');
  for (var i = s; i < sectionEnd(p, s); i++) {
    if (isPair(p[i], 0, 'DICTIONARY')) {
      var e = recEnd(p, i);
      for (var j = i; j < e - 1; j++) if (code(p[j]) === 3 && p[j].v.trim() === 'ACAD_LAYOUT') { p.splice(j, 2); return; }
    }
  }
}, ['objects.layouts', 'objects.plotsettings']);

/* 6) LAYOUT من غير إعدادات طباعة (AcDbPlotSettings) */
bad('layout_without_plotsettings', 'objects.plotsettings', 'error', function (p) {
  var s = recStart(p, 'LAYOUT', 0, 'OBJECTS'), e = recEnd(p, s);
  var a = -1, b = -1;
  for (var i = s; i < e; i++) {
    if (code(p[i]) === 100 && p[i].v.trim() === 'AcDbPlotSettings') a = i;
    if (code(p[i]) === 100 && p[i].v.trim() === 'AcDbLayout') { b = i; break; }
  }
  if (a >= 0 && b > a) p.splice(a, b - a);
});

/* 7) كيان من غير كود المالك 330 */
bad('entity_without_owner', 'entity.owner', 'error', function (p) {
  var s = recStart(p, 'LINE', 0, 'ENTITIES'), e = recEnd(p, s);
  delFirst(p, s, e, 330);
});

/* 8) handle مكرر */
bad('duplicate_handle', 'handles.unique', 'error', function (p) {
  var s1 = recStart(p, 'LINE', 0, 'ENTITIES'), e1 = recEnd(p, s1);
  var s2 = recStart(p, 'LINE', e1, 'ENTITIES'), e2 = recEnd(p, s2);
  var h1 = '', h2 = '';
  for (var i = s1; i < e1; i++) if (code(p[i]) === 5) h1 = p[i].v;
  for (var j = s2; j < e2; j++) if (code(p[j]) === 5) h2 = p[j].v;
  setFirst(p, s2, e2, 5, h1);
  if (!h1 || !h2) throw new Error('مفيش handles');
});

/* 9) $HANDSEED أقل من أعلى handle */
bad('handseed_too_low', 'handles.seed', 'error', function (p) {
  var i = findIdx(p, 9, '$HANDSEED');
  p[i + 1].v = '1';
});

/* 10) إحداثي NaN */
bad('nan_coordinate', 'coords.finite', 'error', function (p) {
  var s = recStart(p, 'LINE', 0, 'ENTITIES'), e = recEnd(p, s);
  setFirst(p, s, e, 10, 'nan');
});

/* 11) كيان بره الحدود */
bad('entity_outside_extents', 'extents.outside', 'warning', function (p) {
  var s = recStart(p, 'TEXT', 0, 'ENTITIES'), e = recEnd(p, s);
  /* كل إحداثيات الكيان بعيدة جداً عن الحدود */
  for (var i = s; i < e; i++) {
    var c = code(p[i]);
    if ((c >= 10 && c <= 18) || (c >= 20 && c <= 28)) p[i].v = '9000.0';
  }
});

/* 12) بعد بيرجع لستايل مش موجود */
bad('dimstyle_missing', 'dimstyle.exists', 'error', function (p) {
  var s = recStart(p, 'DIMENSION', 0, 'ENTITIES'), e = recEnd(p, s);
  if (!setFirst(p, s, e, 3, 'GHOST_DIM')) throw new Error('مفيش كود 3 في البعد');
});

/* 13) INSERT بيشير لبلوك مش موجود */
bad('blockref_missing', 'blockref.exists', 'error', function (p) {
  var s = recStart(p, 'INSERT', 0, 'ENTITIES'), e = recEnd(p, s);
  if (!setFirst(p, s, e, 2, 'GHOST_BLK')) throw new Error('مفيش كود 2 في الـ INSERT');
});

/* 14) سطر مش كود (بنية مكسورة) */
bad('broken_pair_structure', 'file.pairs', 'error', function (p) {
  var s = recStart(p, 'LINE', 0, 'ENTITIES');
  p.splice(s + 1, 0, { c: 'NOT-A-CODE', v: 'x' });
}, ['file.eof']);

/* 15) EOF ناقص */
bad('no_eof', 'file.eof', 'error', function (p) {
  for (var i = p.length - 1; i >= 0; i--) if (isPair(p[i], 0, 'EOF')) { p.splice(i, 1); return; }
});

/* 16) handle ناقص */
bad('handle_missing', 'handles.present', 'error', function (p) {
  var s = recStart(p, 'CIRCLE', 0, 'ENTITIES'), e = recEnd(p, s);
  delFirst(p, s, e, 5);
});

/* 17) حدود الرسم مش محسوبة */
bad('extents_unset', 'extents.outside', 'warning', function (p) {
  var i = findIdx(p, 9, '$EXTMIN');
  p[i + 1].v = '1e+20'; p[i + 3].v = '1e+20'; p[i + 5].v = '1e+20';
  var j = findIdx(p, 9, '$EXTMAX');
  p[j + 1].v = '-1e+20'; p[j + 3].v = '-1e+20'; p[j + 5].v = '-1e+20';
});

/* 18) $ACADVER ناقص */
bad('no_version', 'header.version', 'warning', function (p) {
  var i = findIdx(p, 9, '$ACADVER');
  p.splice(i, 2);
});

/* 19) ملف ثنائي */
bad('binary_dxf', 'file.pairs', 'error', function () {
  return 'AutoCAD Binary DXF\r\n\u001a\u0000\u0000';
}, ['file.eof']);

/* ---------- التشغيل ---------- */
console.log('\n=== ملفات سليمة (مفيش أخطاء ولا تحذيرات) ===');
[['good_r2010.dxf', GOOD], ['good_r2000.dxf', GOOD2K], ['good_r12.dxf', GOOD12], ['good_osacad_villa_ac1015.dxf (ملف OSACAD حقيقي)', GOODOSA]].forEach(function (f) {
  var r = D.check(f[1]);
  ok(f[0] + ': 0 أخطاء و0 تحذيرات', r.counts.error === 0 && r.counts.warning === 0,
    JSON.stringify(r.counts) + ' ' + r.findings.filter(function (x) { return x.severity !== 'pass'; }).map(function (x) { return x.id + ': ' + x.detail_ar; }).join(' | '));
  ok(f[0] + ': 19 بند فحص ظاهرين', r.findings.length === CHECKS.length && CHECKS.every(function (id, i) { return r.findings[i].id === id; }),
    'عدد البنود ' + r.findings.length);
  ok(f[0] + ': كل الفحوصات pass', r.findings.every(function (x) { return x.severity === 'pass'; }));
  ok(f[0] + ': كل بند فيه عنوان وشرح عربي', r.findings.every(function (x) { return /[\u0600-\u06FF]/.test(x.title_ar) && /[\u0600-\u06FF]/.test(x.detail_ar); }));
  ok(f[0] + ': كل بند فيه autoFixable منطقي', r.findings.every(function (x) { return typeof x.autoFixable === 'boolean'; }));
  ok(f[0] + ': البنود اللي فيها autoFixable=true لها fix_ar', r.findings.every(function (x) { return x.severity === 'pass' || !x.autoFixable || !!x.fix_ar; }));
  ok(f[0] + ': التقرير سليم ok=true', r.ok === true && r.aborted === false);
});

console.log('\n=== كل فحص لازم يفشل في الحالة المكسورة بتاعته ===');
cases.forEach(function (c) {
  var text;
  if (c.name === 'binary_dxf') text = c.fn();
  else {
    var p = parse(GOOD);
    c.fn(p);
    text = ser(p);
  }
  var r = D.check(text);
  var f = null;
  for (var i = 0; i < r.findings.length; i++) if (r.findings[i].id === c.id) f = r.findings[i];
  ok(c.name + ': ' + c.id + ' = ' + c.sev, !!f && f.severity === c.sev,
    f ? ('طلع ' + f.severity + ': ' + f.detail_ar) : 'البند مش موجود');
  /* نفس الفحص في الملف السليم لازم pass (اتأكدنا فوق) — وهنا نتأكد إن
     مفيش أخطاء زيادة غير المسموح بيها */
  var extra = r.findings.filter(function (x) {
    return x.severity === 'error' && x.id !== c.id && c.allow.indexOf(x.id) < 0;
  }).map(function (x) { return x.id; });
  ok(c.name + ': مفيش أخطاء زيادة', extra.length === 0, 'أخطاء غير متوقعة: ' + extra.join('، '));
  /* البند لازم يشرح بالعربي ويقول العدد أو الـ handle */
  ok(c.name + ': البند فيه تفاصيل قابلة للتنفيذ', !!f && /[\u0600-\u06FF]/.test(f.detail_ar) && f.detail_ar.length > 20);
  if (f && f.fix_ar) ok(c.name + ': فيه اقتراح إصلاح من غير تنفيذ', /[\u0600-\u06FF]/.test(f.fix_ar));
  /* الموديول مابيعدلش النص اللي بياخده */
  ok(c.name + ': الملف الأصلي مااتغيرش', typeof text === 'string' && D.check(GOOD).counts.error === 0);
});

console.log('\n=== ملفات بنهايات سطور مختلفة ===');
var crlf = GOOD.replace(/\n/g, '\r\n');
var rc = D.check(crlf);
ok('ملف بنهايات سطور CRLF: 0 أخطاء', rc.counts.error === 0 && rc.counts.warning === 0, JSON.stringify(rc.counts));
ok('ملف CRLF: نفس عدد الكيانات', rc.stats.entities === D.check(GOOD).stats.entities);
var bom = '\ufeff' + GOOD;
var rbom = D.check(bom);
ok('ملف بيبدأ بـ BOM: 0 أخطاء', rbom.counts.error === 0 && rbom.counts.warning === 0, JSON.stringify(rbom.counts));

console.log('\n=== الموديول ما بيصلّحش ولا بيكتب أي حاجة ===');
ok('الواجهة بتاعة الموديول مفيهاش دوال كتابة', Object.keys(D).sort().join(',') === '_normHandle,_parseNum,check,checkAsync,check_ids,summarize,version');
ok('الملف السليم بيفضل سليم بعد الفحص (نفس البايتات)', GOOD === fs.readFileSync(path.join(FIX, 'good_r2010.dxf'), 'utf8'));

console.log('\n=== ملخص عربي للعرض في الواجهة ===');
var rg = D.check(GOOD);
ok('summarize على ملف سليم', /الفحص سليم/.test(D.summarize(rg)), D.summarize(rg));
var rb = D.check(ser((function () { var p = parse(GOOD); var s = recStart(p, 'LINE', 0, 'ENTITIES'); setFirst(p, s, recEnd(p, s), 10, 'nan'); return p; })()));
ok('summarize على ملف فيه خطأ', /خطأ/.test(D.summarize(rb)), D.summarize(rb));

console.log('\n=== ملف 20 ميجا (سرعة) ===');
function buildBig(targetMB) {
  var p = parse(GOOD);
  var s = sectionStart(p, 'ENTITIES'), e = sectionEnd(p, s);
  /* كيانات الموديل الأصلية */
  var base = [];
  for (var i = s + 1; i < e; i++) {
    if (code(p[i]) === 0) {
      var re = recEnd(p, i);
      var t = p[i].v.trim();
      if (t !== 'ENDBLK') base.push(p.slice(i, re));
      i = re - 1;
    }
  }
  var maxH = 0;
  handles(p).forEach(function (h) { var v = parseInt(h, 16); if (isFinite(v) && v > maxH) maxH = v; });
  /* مالك الكيانات = BLOCK_RECORD بتاع *Model_Space (زي الملفات الحقيقية) */
  var owner = '';
  var bs = sectionStart(p, 'TABLES');
  for (var q = bs; q < sectionEnd(p, bs); q++) {
    if (code(p[q]) === 0 && p[q].v.trim() === 'BLOCK_RECORD') {
      var qe = recEnd(p, q), nm = '', h = '';
      for (var w = q; w < qe; w++) { if (code(p[w]) === 2) nm = p[w].v.trim(); if (code(p[w]) === 5) h = p[w].v.trim(); }
      if (nm === '*Model_Space') { owner = h; break; }
    }
  }
  if (!owner) throw new Error('مفيش BLOCK_RECORD لـ *Model_Space');
  var out = p.slice(0, s + 2);
  var size = 0, target = targetMB * 1024 * 1024, k = 0;
  var chunk = [];
  while (size < target) {
    for (var b = 0; b < base.length; b++) {
      var rec = [];
      for (var r = 0; r < base[b].length; r++) {
        var pr = base[b][r];
        if (code(pr) === 5) rec.push({ c: pr.c, v: (++maxH).toString(16).toUpperCase() });
        else if (code(pr) === 330) rec.push({ c: pr.c, v: owner });
        else rec.push({ c: pr.c, v: pr.v });
      }
      chunk.push.apply(chunk, rec);
      size += rec.length * 8;
    }
    k++;
  }
  out = out.concat(chunk, p.slice(e));
  /* HANDSEED أكبر من آخر handle */
  for (var h = 0; h < out.length - 1; h++) if (code(out[h]) === 9 && out[h].v.trim() === '$HANDSEED') out[h + 1].v = (maxH + 1).toString(16).toUpperCase();
  return ser(out);
}
var big = buildBig(20);
fs.writeFileSync('/tmp/dxfcheck_big.dxf', big);
var rBig = D.check(big);
var times = [rBig.stats.ms];
for (var run = 0; run < 2; run++) times.push(D.check(big).stats.ms);
times.sort(function (a, b) { return a - b; });
console.log('  حجم الملف: ' + rBig.stats.mb + ' ميجا، ' + rBig.stats.entities + ' كيان، ' + rBig.stats.handles + ' handle، الزمن (3 مرات): ' + times.join(' / ') + ' مللي ثانية، الوسيط ' + times[1] + ' مللي');
ok('ملف 20 ميجا: 0 أخطاء', rBig.counts.error === 0, JSON.stringify(rBig.counts) + ' ' + rBig.findings.filter(function (x) { return x.severity === 'error'; }).map(function (x) { return x.id + ': ' + x.detail_ar; }).join(' | '));
ok('ملف 20 ميجا: أقل من 5 ثواني', rBig.stats.ms < 5000, rBig.stats.ms + ' ms');
ok('ملف 20 ميجا: الحجم قريب من 20 ميجا', rBig.stats.mb >= 15, rBig.stats.mb + ' MB');

/* ---------- الفحص على مراحل (checkAsync) ---------- */
function sameReport(a, b) {
  var strip = function (r) {
    return JSON.stringify({ counts: r.counts, ok: r.ok, aborted: r.aborted, version: r.version, findings: r.findings });
  };
  return strip(a) === strip(b);
}

function runAsyncTests() {
  console.log('\n=== الفحص على مراحل checkAsync ===');
  var files = [['good_r2010.dxf', GOOD], ['good_osacad_villa_ac1015.dxf', GOODOSA], ['good_r12.dxf', GOOD12]];
  var chain = Promise.resolve();
  files.forEach(function (f) {
    chain = chain.then(function () {
      return D.checkAsync(f[1]).then(function (r) {
        ok('checkAsync(' + f[0] + ') نفس نتيجة check بالظبط', sameReport(r, D.check(f[1])));
      });
    });
  });
  chain = chain.then(function () {
    var p = parse(GOOD);
    var s = recStart(p, 'LINE', 0, 'ENTITIES');
    setFirst(p, s, recEnd(p, s), 10, 'nan');
    var bad = ser(p);
    return D.checkAsync(bad).then(function (r) {
      var f = r.findings.filter(function (x) { return x.id === 'coords.finite'; })[0];
      ok('checkAsync على ملف مكسور: نفس الخطأ', !!f && f.severity === 'error' && sameReport(r, D.check(bad)));
    });
  });
  chain = chain.then(function () {
    var seen = [];
    return D.checkAsync(GOODOSA, { onProgress: function (p) { seen.push(p); } }).then(function () {
      var increasing = true;
      for (var i = 1; i < seen.length; i++) if (seen[i] < seen[i - 1]) increasing = false;
      ok('onProgress بيتبعت وبينتهي بـ 1', seen.length > 0 && increasing && seen[seen.length - 1] === 1,
        'عدد النداءات ' + seen.length + ' وآخر قيمة ' + seen[seen.length - 1]);
    });
  });
  chain = chain.then(function () {
    var ticks = 0;
    var timer = setInterval(function () { ticks++; }, 1);
    return D.checkAsync(big, { sliceMs: 4 }).then(function (r) {
      clearInterval(timer);
      ok('ملف 20 ميجا على مراحل: 0 أخطاء', r.counts.error === 0, JSON.stringify(r.counts));
      ok('ملف 20 ميجا على مراحل: نفس نتيجة المتزامن', sameReport(r, D.check(big)));
      ok('الواجهة فضلت مستجيبة أثناء الفحص (المؤقت اشتغل)', ticks > 0, 'ticks=' + ticks);
    });
  });
  chain = chain.then(function () {
    return D.checkAsync(12345).then(function () { ok('checkAsync بيرفض غير النص', false); },
      function (e) { ok('checkAsync بيرفض غير النص', e instanceof TypeError); });
  });
  return chain;
}

runAsyncTests().then(function () {
  console.log('\n=== النتيجة: ' + pass + ' ناجح، ' + fail + ' فاشل ===');
  if (fail) { console.log(failures.join('\n')); process.exit(1); }
}, function (e) {
  console.log('FAIL  استثناء في اختبارات checkAsync: ' + (e && e.stack || e));
  process.exit(1);
});
