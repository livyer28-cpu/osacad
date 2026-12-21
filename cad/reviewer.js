/* reviewer.js - pure, offline project-rule reviewer; no DOM, storage or device bridge. */
(function (root, factory) {
  var api = factory(root && root.OsaCheck ? root.OsaCheck : (typeof require === 'function' ? safeRequire('./osacheck.js') : null));
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.OsaReview = api;
  function safeRequire(p) { try { return require(p); } catch (e) { return null; } }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (OsaCheck) {
  'use strict';
  var NOT_COVERED = ['الإنشائي', 'الأحمال', 'الأكواد المعمارية', 'الحريق', 'الكهرباء', 'الصحي'];
  var ORDER = { high: 0, medium: 1, low: 2, info: 3 };
  var BAD = /\b(?:سليم|آمن|معتمد|مطابق|approved|compliant|safe|conforme)\b/i;
  var TAIL = {
    ar: 'ده فحص قواعد محدود. اللي مش مذكور فيه ما اتفحصش (notCovered). الاعتماد قرار المهندس',
    en: 'This is a limited rule check. Anything not listed was not checked (notCovered). Approval is the engineer\'s decision',
    fr: 'Ceci est un contrôle limité par règles. Ce qui n\'est pas mentionné n\'a pas été contrôlé (notCovered). L\'approbation relève de l\'ingénieur'
  };
  function arr(x) { return Array.isArray(x) ? x : []; }
  function str(x) { return x == null ? '' : String(x); }
  function escKey(x) { return str(x).trim().replace(/\s+/g, '_').replace(/[^\w\-:.\u0600-\u06ff]/g, '_'); }
  function where(extra) { extra = extra || {}; return { ids: arr(extra.ids).map(Number).filter(isFinite), layer: extra.layer || '', sheet: extra.sheet || '', point: extra.point || null }; }
  function textFor(rule, sev, detail) {
    var d = str(detail);
    return {
      ar: 'لقيت ' + d + ' في القاعدة ' + rule + ' (' + sev + ').',
      en: 'Found ' + d + ' under rule ' + rule + ' (' + sev + ').',
      fr: 'J\'ai trouvé ' + d + ' dans la règle ' + rule + ' (' + sev + ').'
    };
  }
  function noIssue(rule) {
    return { ar: 'ما لقيتش مخالفة في القواعد المفحوصة (' + rule + ').', en: 'No violation found in the checked rules (' + rule + ').', fr: 'Aucune violation trouvée dans les règles contrôlées (' + rule + ').' };
  }
  function stable(x) {
    if (x === null || typeof x !== 'object') return JSON.stringify(x);
    if (Array.isArray(x)) return '[' + x.map(stable).join(',') + ']';
    return '{' + Object.keys(x).sort().map(function (k) { return JSON.stringify(k) + ':' + stable(x[k]); }).join(',') + '}';
  }
  function hash(s) {
    var a = 2166136261, b = 2654435761;
    for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ (c + i), 2246822519); }
    return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
  }
  function docFingerprint(doc) {
    doc = doc || {};
    var ents = arr(doc.ents).map(function (e) { return e; }).sort(function (a, b) { return (+a.id || 0) - (+b.id || 0); });
    var layers = doc.layers || {};
    var sheets = arr(doc.sheets || doc.SHEETS).map(function (s) { return s; });
    return 'fp1:' + hash(stable({ ents: ents, layers: layers, sheets: sheets }));
  }
  function signatureState(doc, trail) {
    trail = arr(trail || (doc && doc.sgTrail));
    if (!trail.length) return { hasSignature: false, changed: false, current: docFingerprint(doc), last: null, ts: '' };
    var last = trail[trail.length - 1], current = docFingerprint(doc);
    return { hasSignature: true, changed: !!last.fp && last.fp !== current, current: current, last: last.fp || null, ts: last.ts || '' };
  }
  function sheetFacts(s) {
    var es = arr(s && (s.e || s.ents)), texts = es.filter(function (e) { return e && e.t === 'T'; }).map(function (e) { return str(e.s); });
    var all = texts.concat([str(s && s.title), str(s && s.titleBlock)]).join(' ');
    var frame = !!(s && (s.titleBlock === true || (s.titleBlock && typeof s.titleBlock === 'object') || s.hasTitleBlock === true || s.frame === true)) || es.some(function (e) { return e && (e.l === 'A-TITLE' || e.layer === 'A-TITLE'); });
    var hasProject = !!(s && s.titleBlock && s.titleBlock.project) || texts.some(function (x) { return /project|villa|building|مشروع|مبنى|résidence/i.test(x); });
    var hasDate = !!(s && s.titleBlock && s.titleBlock.date) || texts.some(function (x) { return /\b20\d{2}[-/.]\d{1,2}[-/.]\d{1,2}\b|date|تاريخ|date/i.test(x); });
    var scale = !!(s && (s.scaleMentioned || s.scale || s.titleBlock && s.titleBlock.scale)) || /\b(?:scale|مقياس|échelle)\b\s*[:=]?\s*[0-9]/i.test(all);
    var title = frame && hasProject && hasDate && scale;
    var sig = !!(s && (s.signatureSlot || s.signSlot)) || /signature|sign here|توقيع|visa|visa ici/i.test(all);
    return { frame: frame, title: title, scale: scale, signature: sig };
  }
  function run(snapshot, opts) {
    snapshot = snapshot || {}; opts = opts || {};
    var findings = [], ran = [], counts = { high: 0, medium: 0, low: 0, info: 0 };
    function add(rule, sev, basis, key, detail, w, n) {
      var f = { id: rule + ':' + escKey(key), rule: rule, sev: sev, basis: basis, where: where(w), text: textFor(rule, sev, detail), n: n == null ? 1 : n };
      findings.push(f); counts[sev]++; return f;
    }
    function start(rule) { ran.push(rule); }
    start('R01'); if (snapshot.unitKnown === false) add('R01', 'high', 'assumed', 'unit', 'الوحدة غير مسجلة / unit is not recorded / unité non enregistrée', {});
    start('R02'); arr(snapshot.ents).forEach(function (e, i) { if (e && ((e.closed || e.close) && e.selfInt === 1 || e.t === 'H' && e.selfInt === 1 || e.selfInt === 1)) add('R02', 'high', 'geometry', e.id == null ? i : e.id, 'حد مساحة متقاطع مع نفسه / self-intersecting area boundary / contour de surface auto-intersecté', { ids: [e.id == null ? i : e.id], layer: e.layer }); });
    start('R03'); var zc = snapshot.zoneCheck || {}; arr(zc.hits).forEach(function (h, i) { add('R03', 'high', 'geometry', h.id == null ? i : h.id, 'عنصر داخل أو يلمس منطقة ممنوع بناء / element in or touching a no-build zone / élément dans ou touchant une zone interdite', { ids: [h.id], layer: h.layer, point: h.point }, 1); });
    start('R04'); var un = +zc.unchecked || 0; if (un > 0) add('R04', 'info', 'unchecked', 'unchecked', 'عناصر غير مفحوصة: ' + un + ' / unchecked elements: ' + un + ' / éléments non contrôlés : ' + un, {}, un);
    start('R05'); var layers = snapshot.layers || {}, byLayer = {}; arr(snapshot.ents).forEach(function (e) { var l = str(e && e.layer || '0'), q = layers[l] || {}, hidden = q.visible === false || q.hidden === true || q.frozen === true, nonplot = q.plot === false || q.plottable === false || q.nonPlot === true; if (hidden || nonplot) (byLayer[l] || (byLayer[l] = { ids: [], nonplot: false })).ids.push(e.id), byLayer[l].nonplot = byLayer[l].nonplot || nonplot; }); Object.keys(byLayer).sort().forEach(function (l) { var g = byLayer[l], why = g.nonplot ? 'طبقة لا تطبع أو مخفية أو مجمدة محسوبة في الكميات: ' + l : 'طبقة مخفية أو مجمدة محسوبة في الكميات: ' + l; add('R05', 'medium', 'geometry', l, why + ' (' + g.ids.length + ') / non-plotting, hidden or frozen layer counted in quantities: ' + l + ' (' + g.ids.length + ') / calque non imprimable, masqué ou gelé compté dans les quantités : ' + l + ' (' + g.ids.length + ')', { ids: g.ids, layer: l }, g.ids.length); });
    start('R06'); var loss = +snapshot.loss || (Array.isArray(snapshot.loss) ? snapshot.loss.length : 0), unsupported = +snapshot.unsupportedCount || 0, raw = +snapshot.rawCount || 0; if (loss > 0 || unsupported > 0 || raw > 0) add('R06', 'medium', 'import', 'import', 'عناصر لم تنتقل من الاستيراد: loss=' + loss + ', unsupported=' + unsupported + ', raw=' + raw + ' / import data not carried over / données d’import non transférées', {} , loss + unsupported + raw);
    start('R07'); var rep = null; try { rep = OsaCheck && OsaCheck.check ? OsaCheck.check(snapshot.doc || snapshot) : null; } catch (e) { rep = null; } var grouped = {}; arr(rep && rep.issues).forEach(function (x) { var k = str(x.code || 'UNKNOWN'); (grouped[k] || (grouped[k] = { sev: x.severity === 'error' ? 'high' : x.severity === 'warn' ? 'medium' : 'info', ids: [] })).ids.push(x.entityId); }); Object.keys(grouped).sort().forEach(function (k) { var g = grouped[k]; add('R07', g.sev, 'geometry', k, 'ملاحظة فحص الملف ' + k + ': ' + g.ids.length + ' / file-check note ' + k + ': ' + g.ids.length + ' / remarque du contrôle de fichier ' + k + ' : ' + g.ids.length, { ids: g.ids }); });
    start('R08'); arr(snapshot.assumed).forEach(function (a, i) { if (a && a.edited === false) add('R08', 'medium', 'assumed', a.key == null ? i : a.key, 'القيمة لسه هي الافتراضية: ' + (a.label || a.key || i) + ' / value is still the default / la valeur est encore par défaut', {}); });
    start('R09'); arr(snapshot.notes).forEach(function (s, i) { if (/UNASSIGNED AREA/i.test(str(s))) add('R09', 'medium', 'sheet-note', i, 'مساحة غير مخصصة / unassigned area / surface non attribuée', {}); });
    start('R10'); arr(snapshot.notes).forEach(function (s, i) { if (/NOT DESIGNED|PLACEHOLDER|NOT COMPUTED/i.test(str(s))) add('R10', 'high', 'sheet-note', i, 'بند غير مصمم: محتاج مهندس / item is not designed: engineer needed / élément non conçu : ingénieur nécessaire', {}); });
    start('R11'); if (!(+snapshot.sgTrailLen > 0)) add('R11', 'low', 'unchecked', 'signature', 'المشروع لسه ما اتوقّعش / project has not been signed yet / projet pas encore signé', {});
    start('R12'); var facts = arr(snapshot.sheets).map(sheetFacts), hasFrame = facts.some(function (x) { return x.frame; }), hasTitle = facts.some(function (x) { return x.title; }), hasScale = facts.some(function (x) { return x.scale; }), hasSig = facts.some(function (x) { return x.signature; }); if (!hasFrame) add('R12', 'high', 'sheet-note', 'title', 'مفيش كادر عنوان على اللوحة / no title block on the sheet / aucun cartouche sur la feuille', {}); else if (!hasTitle) add('R12', 'high', 'sheet-note', 'title-incomplete', 'كادر العنوان ناقص اسم المشروع أو التاريخ أو المقياس / title block is incomplete / cartouche incomplet', {}); if (snapshot.unitKnown === true && !hasScale) add('R12', 'high', 'sheet-note', 'scale', 'المقياس مش مضبوط أو مش مذكور / scale is missing or not set / échelle absente ou non définie', {}); if (!hasSig) add('R12', 'info', 'sheet-note', 'signature', 'مفيش مكان توقيع على اللوحة / no signature place on the sheet / aucun emplacement de signature sur la feuille', {});
    findings.sort(function (a, b) { return ORDER[a.sev] - ORDER[b.sev] || a.id.localeCompare(b.id); });
    var out = { findings: findings, ran: ran, notCovered: NOT_COVERED.slice(), counts: counts };
    if (opts.includeTail) out.tail = TAIL;
    return out;
  }
  function runAsync(snapshot, opts) {
    opts = opts || {}; var sliceMs = opts.sliceMs > 0 ? opts.sliceMs : 8;
    return new Promise(function (resolve, reject) { var start = Date.now(); var progress = 0; try { var out = run(snapshot, opts); progress = 1; if (typeof opts.onProgress === 'function') opts.onProgress(progress); setTimeout(function () { resolve(out); }, Math.max(0, Date.now() - start > sliceMs ? 0 : 0)); } catch (e) { reject(e); } });
  }
  function validText(out) { var all = []; arr(out && out.findings).forEach(function (f) { all.push(f.text.ar, f.text.en, f.text.fr); }); var tail = out && out.tail || TAIL; all.push(tail.ar, tail.en, tail.fr); return all.every(function (x) { return !BAD.test(str(x)); }); }
  function ordered(findings, limit) {
    var a = arr(findings).slice().sort(function (x, y) { return ORDER[x.sev] - ORDER[y.sev] || str(x.id).localeCompare(str(y.id)); });
    var cap = limit > 0 ? Math.min(200, limit) : 200;
    return { rows: a.slice(0, cap), omitted: Math.max(0, a.length - cap), total: a.length };
  }
  function updateDecision(list, id, decision, note, now, name) {
    var a = arr(list).filter(function (x) { return x && x.k !== id; }).slice(0, 500);
    a.unshift({ k: str(id), d: decision === 'reject' ? 'reject' : 'accept', note: str(note).slice(0, 120), ts: now == null ? Date.now() : now, n: str(name || '') });
    return a.slice(0, 500);
  }
  function signatureNote(findings, decisions) {
    var ids = {}; arr(decisions).forEach(function (x) { if (x && x.k) ids[x.k] = x.d; });
    var accepted = 0, rejected = 0, open = 0; arr(findings).forEach(function (f) { if (ids[f.id] === 'accept') accepted++; else if (ids[f.id] === 'reject') rejected++; else open++; });
    return ('review: قبول ' + accepted + ' رفض ' + rejected + ' مفتوح ' + open).slice(0, 80);
  }
  function reportHtml(out, decisions, date, lang) {
    var h = function (x) { return str(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); };
    var d = {}; arr(decisions).forEach(function (x) { if (x && x.k) d[x.k] = x; });
    var rows = arr(out && out.findings).slice().sort(function (a, b) { var ao = d[a.id] ? 0 : 1, bo = d[b.id] ? 0 : 1; return ao - bo || ORDER[a.sev] - ORDER[b.sev] || a.id.localeCompare(b.id); });
    var body = rows.map(function (f) { var x = d[f.id]; return '<li><b>' + h(f.sev) + '</b> ' + h((f.text && f.text[lang || 'ar']) || '') + (x ? ' — ' + h(x.d) + ': ' + h(x.note) : ' — مفتوحة') + '</li>'; }).join('');
    var nc = arr(out && out.notCovered).map(h).join('، ');
    var tail = (out && out.tail && out.tail[lang || 'ar']) || TAIL[lang || 'ar'];
    return '<!doctype html><html dir="' + ((lang || 'ar') === 'ar' ? 'rtl' : 'ltr') + '"><meta charset="utf-8"><title>Project review</title><h1>مراجعة المشروع</h1><p>' + h(date || new Date().toString()) + '</p><p>' + h(JSON.stringify(out && out.counts || {})) + '</p><ol>' + body + '</ol><h2>غير مغطى</h2><p>' + nc + '</p><p>' + h(tail) + '</p></html>';
  }
  return { run: run, runAsync: runAsync, validText: validText, ordered: ordered, updateDecision: updateDecision, signatureNote: signatureNote, reportHtml: reportHtml, docFingerprint: docFingerprint, signatureState: signatureState, notCovered: NOT_COVERED.slice(), tail: Object.assign({}, TAIL) };
});
