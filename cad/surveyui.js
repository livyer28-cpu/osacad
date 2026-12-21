/* =====================================================================
 * surveyui.js — وضع المسّاح في الواجهة
 * Points in (existing file path) / points out / TIN / contours with a
 * user interval / the not-measured + unsupported report.
 * Built on the modules already in the page: OSA_POINTS and Tin (the TIN/contour engine).
 * Reads and draws only; it never invents a value.
 * ===================================================================== */
(function () {
  'use strict';
  var S = {
    ar: { title: 'وضع المسّاح', imp: 'استيراد نقاط (CSV / TXT / XYZ / XLS)', exp: 'تصدير النقاط (CSV)', tin: 'ارسم TIN', cnt: 'ارسم الكنتور', iv: 'فاصل الكنتور', pts: 'نقاط', tris: 'مثلثات', lines: 'خطوط كنتور', none: 'مفيش نقاط في الرسم. استورد ملف نقاط الأول.', built: 'TIN: %1 نقطة، %2 مثلث.', cont: 'كنتور بفاصل %1: %2 خط.', bad: 'مفيش TIN. ارسم TIN الأول.', badiv: 'اكتب فاصل أكبر من صفر.', exp_ok: 'اتصدّر %1 نقطة.', rep: 'التقرير', notMeasured: 'غير مقاس / غير مدعوم', close: 'إغلاق', layer: 'الطبقة', clear: 'امسح TIN والكنتور', sdr: 'استيراد Sokkia SDR (.sdr / .raw)', sdrx: 'تصدير SDR33', sdrbad: 'التصدير مرفوض: %1', sdr_ok: 'اتصدّر %1 نقطة في ملف SDR33.', lbl: 'تسميات', amb: 'نقطة على منسوب كنتور بالظبط: %1 — الخط بيمر جنبها، راجعها بإيدك' },
    en: { title: 'Surveyor mode', imp: 'Import points (CSV / TXT / XYZ / XLS)', exp: 'Export points (CSV)', tin: 'Draw TIN', cnt: 'Draw contours', iv: 'Contour interval', pts: 'points', tris: 'triangles', lines: 'contour lines', none: 'No points in the drawing. Import a points file first.', built: 'TIN: %1 points, %2 triangles.', cont: 'Contours at %1: %2 lines.', bad: 'No TIN yet. Draw the TIN first.', badiv: 'Enter an interval greater than zero.', exp_ok: 'Exported %1 points.', rep: 'Report', notMeasured: 'Not measured / not supported', close: 'Close', layer: 'Layer', clear: 'Clear TIN and contours', sdr: 'Import Sokkia SDR (.sdr / .raw)', sdrx: 'Export SDR33', sdrbad: 'Export refused: %1', sdr_ok: 'Exported %1 points to an SDR33 file.', lbl: 'labels', amb: 'point(s) exactly on a contour level: %1 — the line only passes near, check by hand' },
    fr: { title: 'Mode géomètre', imp: 'Importer des points (CSV / TXT / XYZ / XLS)', exp: 'Exporter les points (CSV)', tin: 'Tracer le TIN', cnt: 'Tracer les courbes', iv: 'Intervalle des courbes', pts: 'points', tris: 'triangles', lines: 'courbes', none: 'Aucun point. Importez un fichier de points.', built: 'TIN : %1 points, %2 triangles.', cont: 'Courbes à %1 : %2 lignes.', bad: 'Pas de TIN. Tracez le TIN.', badiv: 'Entrez un intervalle positif.', exp_ok: '%1 points exportés.', rep: 'Rapport', notMeasured: 'Non mesuré / non pris en charge', close: 'Fermer', layer: 'Calque', clear: 'Effacer TIN et courbes', sdr: 'Importer Sokkia SDR (.sdr / .raw)', sdrx: 'Exporter SDR33', sdrbad: 'Export refusé : %1', sdr_ok: '%1 points exportés en SDR33.', lbl: 'étiquettes', amb: 'point(s) exactement sur une courbe : %1 — la ligne passe à côté, à vérifier' }
  };
  /* 0.31.201: the TIN engine was replaced by the faster module; the screen keeps its buttons and report, and adds a
     worker with progress and cancel, plus a point/level cap with the expected time in the message. */
  Object.assign(S.ar, { work: 'جاري الحساب…', cancel: 'إلغاء', cancelled: 'اتلغى الحساب.', prog: 'التقدم',
    cap: 'عدد النقاط %1 أكبر من الحد (%2). الوقت المتوقع لـ%1 نقطة حوالي %3 ثانية — قسّم المنطقة أو قلّل النقاط.',
    lvl: 'عدد مستويات الكنتور %1 أكبر من الحد (%2). كبّر الفاصل.',
    noz: 'نقطة بدون منسوب', dup: 'نقطة مكررة أو غير صالحة اتشالت' });
  Object.assign(S.en, { work: 'Working…', cancel: 'Cancel', cancelled: 'Cancelled.', prog: 'Progress',
    cap: 'Point count %1 is over the limit (%2). %1 points take about %3 s — split the area or reduce the points.',
    lvl: 'Contour levels %1 is over the limit (%2). Increase the interval.',
    noz: 'point with no level', dup: 'duplicate or invalid point dropped' });
  Object.assign(S.fr, { work: 'Calcul…', cancel: 'Annuler', cancelled: 'Annulé.', prog: 'Progression',
    cap: 'Le nombre de points %1 dépasse la limite (%2). %1 points prennent environ %3 s — divisez la zone ou réduisez les points.',
    lvl: 'Nombre de niveaux %1 dépasse la limite (%2). Augmentez l’intervalle.',
    noz: 'point sans altitude', dup: 'point en double ou invalide écarté' });
  /* 0.31.297: survey upload strings */
  Object.assign(S.ar, { rvw_refresh: 'تحديث', rvw_loading: 'بيحمّل…', rvw_none: 'مفيش رفعات على السيرفر', rvw_pts: 'نقطة', rvw_signed: 'موقّعة', rvw_open: 'عرض', rvw_csv: 'CSV', rvw_sign: 'توقيع', rvw_del: 'مسح', rvw_del_ask: 'تمسح الرفعة دي من السيرفر؟ مش هترجع.', rvw_del_ok: 'اتمسحت', rvw_csv_ok: 'اتنزل: %1', rvw_sign_ok: 'اتوقّعت', rvw_sign_first: 'سجّل توقيعك الأول من «بياناتي وتوقيعي»', close: 'إغلاق' });
  Object.assign(S.en, { rvw_refresh: 'Refresh', rvw_loading: 'Loading…', rvw_none: 'No uploads on the server', rvw_pts: 'points', rvw_signed: 'signed', rvw_open: 'Open', rvw_csv: 'CSV', rvw_sign: 'Sign', rvw_del: 'Delete', rvw_del_ask: 'Delete this upload from the server? It cannot be undone.', rvw_del_ok: 'Deleted', rvw_csv_ok: 'Saved: %1', rvw_sign_ok: 'Signed', rvw_sign_first: 'Save your signature first in «My data and signature»', close: 'Close' });
  Object.assign(S.ar, { upl: 'رفع النقاط', rvw: 'مراجعة الرفع', upl_work: 'بيترفع…', upl_ok: 'اترفعت %1 نقطة', upl_off: 'محتاج إنترنت — الرفعة اتحفظت وترفع لما النت يرجع', upl_queued: 'محتاج إنترنت — الرفعة اتحفظت في الطابور', upl_act: 'فعّل التطبيق الأول عشان ترفع', upl_err: 'الرفع ما اتمش: %1', upl_all: 'الطابور اتفضّى — كل الرفعات اترفعت', rvw_empty: 'مفيش رفعات مستنية', rvw_pending: 'مستني يرفع: %1 رفعة' });
  Object.assign(S.en, { upl: 'Upload points', rvw: 'Review uploads', upl_work: 'Uploading…', upl_ok: 'Uploaded %1 points', upl_off: 'Needs internet - the upload was saved and will go when the network returns', upl_queued: 'Needs internet - the upload was queued', upl_act: 'Activate the app first to upload', upl_err: 'Upload failed: %1', upl_all: 'Queue cleared - every upload went through', rvw_empty: 'No pending uploads', rvw_pending: 'Waiting to upload: %1' });
  function L() { try { return S[(typeof LANG !== 'undefined' && LANG) ? LANG : 'ar'] || S.ar; } catch (e) { return S.ar; } }
  function dir() { try { return (typeof LANG !== 'undefined' && LANG === 'ar') ? 'rtl' : 'ltr'; } catch (e) { return 'rtl'; } }
  function T(k, a, b) { var s = String(L()[k] == null ? k : L()[k]); if (a !== undefined) s = s.replace('%1', String(a)); if (b !== undefined) s = s.replace('%2', String(b)); return s; }

  /* every point in the drawing, in the shape the TIN engine wants */
  function collect() {
    var out = [], seen = {};
    try {
      (doc.ents || []).forEach(function (e) {
        if (!e || e.t !== 'POINT' || !e.p) return;
        var x = Array.isArray(e.p) ? e.p[0] : e.p.x, y = Array.isArray(e.p) ? e.p[1] : e.p.y;
        var z = (e.z !== undefined && e.z !== null) ? Number(e.z) : (Array.isArray(e.p) ? Number(e.p[2]) : null);
        if (!isFinite(x) || !isFinite(y)) return;
        var id = e.id;
        if (seen[id]) return; seen[id] = 1;
        out.push({ id: id, e: Number(x), n: Number(y), z: isFinite(z) ? z : null });
      });
    } catch (x) { if (typeof __sw === "function") __sw(x); }
    return out;
  }
  function ensureLayer(name) {
    try { if (!doc.layers[name]) { doc.push(); doc.layers[name] = { color: 7 }; } return name; } catch (e) { return '0'; }
  }
  var MAXPTS = 50000, MAXLV = 40, worker = null;
  function estimateSec(n) { return Math.max(0.1, Math.round(n * 0.056 / 10) / 100); }
  function splitPoints() {
    var all = collect(), ok = [], noz = 0;
    all.forEach(function (p) {
      var z = (p.z === null || p.z === undefined) ? NaN : Number(p.z);
      if (!isFinite(z)) { noz++; return; }
      ok.push({ x: Number(p.e), y: Number(p.n), z: z });
    });
    return { pts: ok, noz: noz, total: all.length };
  }
  function stopWorker() { if (worker) { try { worker.terminate(); } catch (e) { if (typeof __sw === "function") __sw(e); } worker = null; } }
  function fmtZ(z) { return String(Math.round(z * 1000) / 1000); }
  /* the old module placed one label on every contour line longer than 1 unit; the same rule is applied to the new
     module's polylines, at the middle of the line. */
  function labelLines(list, step) {
    var out = [], minLen = 1, h = Math.max(0.2, step * 0.4);
    (list || []).forEach(function (ln) {
      var P = ln && ln.polyline; if (!P || P.length < 2) return;
      var total = 0, i;
      for (i = 1; i < P.length; i++) total += Math.sqrt(Math.pow(P[i][0] - P[i - 1][0], 2) + Math.pow(P[i][1] - P[i - 1][1], 2));
      if (total < minLen) return;
      var half = total / 2, acc = 0;
      for (i = 1; i < P.length; i++) {
        var d = Math.sqrt(Math.pow(P[i][0] - P[i - 1][0], 2) + Math.pow(P[i][1] - P[i - 1][1], 2));
        if (d > 0 && acc + d >= half) {
          var t = (half - acc) / d;
          out.push({ x: P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, y: P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t, text: fmtZ(ln.z), h: h });
          break;
        }
        acc += d;
      }
    });
    return out;
  }
  function flattenContours(c) {
    var out = [];
    (c || []).forEach(function (lvl) { (lvl.polylines || []).forEach(function (pl) { if (pl && pl.length >= 2) out.push({ z: lvl.z, polyline: pl }); }); });
    return out;
  }
  function runWorker(payload, onProgress, onDone, onFail) {
    stopWorker();
    var el = document.getElementById('tin_src'), src = el ? el.textContent : '';
    if (!src) { onFail('TIN source missing'); return; }
    var code = src + '\n' + [
      "(function(){self.onmessage=function(ev){var d=ev.data;try{",
      "self.postMessage({stage:'start',pct:10});",
      "var tin=d.mode==='contours'?d.tin:Tin.build(d.points);",
      "if(!tin||tin.error||!tin.triangles||!tin.triangles.length){self.postMessage({stage:'error',msg:(tin&&tin.error)||'no triangles'});return;}",
      "self.postMessage({stage:'tin',pct:40,tris:tin.triangles.length,pts:tin.points.length});",
      "var c=Tin.contours(tin,d.z0,d.z1,d.interval);",
      "self.postMessage({stage:'done',pct:100,tris:tin.triangles.length,pts:tin.points.length,vertices:tin.points,triangles:tin.triangles,contours:c});",
      "}catch(e){self.postMessage({stage:'error',msg:String(e&&e.message||e)});}};})();"
    ].join('');
    var url = null;
    try { url = URL.createObjectURL(new Blob([code], { type: 'application/javascript' })); worker = new Worker(url); }
    catch (e) { onFail(String(e && e.message || e)); return; }
    worker.onmessage = function (ev) {
      var m = ev.data || {};
      if (m.stage === 'error') { stopWorker(); onFail(m.msg || 'error'); return; }
      if (m.stage === 'done') { stopWorker(); onDone(m); return; }
      onProgress(m);
    };
    worker.onerror = function (e) { stopWorker(); onFail(String((e && e.message) || 'worker error')); };
    worker.postMessage(payload);
  }
  var lastTin = null;
  function openSurvey() {
    var old = document.getElementById('spv'); if (old) old.remove();
    var w = document.createElement('div'); w.id = 'spv'; w.dir = dir(); w.className = 'wiz';
    w.style.cssText = 'position:fixed;inset:0;z-index:999998;background:var(--bg,#111);color:var(--tx,#e8eef5);overflow:auto;padding:14px 14px calc(var(--botb,96px) + 20px)';
    var h = document.createElement('h2'); h.textContent = T('title'); h.style.cssText = 'font-size:17px;color:var(--ac,#2fe0b8);margin:4px 0 10px'; w.appendChild(h);
    var msg = document.createElement('div'); msg.id = 'sp_msg'; msg.style.cssText = 'font-size:13px;min-height:20px;color:#e6b34a;margin:6px 0'; w.appendChild(msg);
    var mk = function (id, txt, primary) {
      var b = document.createElement('button'); b.id = id; b.textContent = txt;
      b.style.cssText = 'width:100%;min-height:46px;margin-top:8px;border-radius:12px;font-size:15px;font-weight:600;border:1px solid ' + (primary ? 'transparent' : '#46586b') + ';background:' + (primary ? 'var(--ac,#2fe0b8)' : '#242c36') + ';color:' + (primary ? '#06231d' : '#e9f0f7');
      return b;
    };
    var imp = mk('sp_imp', T('imp')); imp.onclick = function () { try { document.getElementById('file').click(); } catch (e) { if (typeof __sw === "function") __sw(e); } };
    var sdri = mk('sp_sdr', T('sdr')); sdri.onclick = function () { try { document.getElementById('file').click(); } catch (e) { if (typeof __sw === "function") __sw(e); } };
    w.appendChild(sdri);
    var sdrx = mk('sp_sdrx', T('sdrx')); sdrx.onclick = function () { try { if (window.sdrExportForm) window.sdrExportForm(); } catch (e) { msg.textContent = String(e && e.message || e); } };
    w.appendChild(sdrx);
    var exp = mk('sp_exp', T('exp')); exp.onclick = function () {
      var pts = collect();
      if (!pts.length) { msg.textContent = T('none'); return; }
      try {
        var r = OSA_POINTS.exportPointsText(pts.map(function (p) { return { id: p.id, e: p.e, n: p.n, z: p.z }; }), 'csv');
        if (!r || !r.ok) { msg.textContent = String((r && r.error && (r.error.reason || r.error)) || 'export failed'); return; }
        var nm = (typeof fname === 'string' ? fname.replace(/\.[^.]+$/, '') : 'points') + '-points.csv';
        dl(nm, r.text, 'text/csv');
        msg.textContent = T('exp_ok', r.count);
      } catch (e) { msg.textContent = String(e && e.message || e); }
    };
    /* 0.31.297 (his ask 2026-12-16): upload the surveyed points to /api/survey. The device must be
       activated (trial or paid); the server answers 403 device_not_activated and the upload stays queued
       instead of being lost. No secret lives in the app - the device id is the only identity. */
    var QK = 'osacad_survey_q';
    var qRead = function () { try { return JSON.parse(localStorage.getItem(QK) || '[]') || []; } catch (e) { return []; } };
    var qWrite = function (a) { try { localStorage.setItem(QK, JSON.stringify(a)); } catch (e) { if (typeof __sw === "function") __sw(e); } };
    var uid = function () { try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) { if (typeof __sw === "function") __sw(e); } return 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); };
    var devId = function () { try { return String(window.AndroidBridge && AndroidBridge.deviceId ? AndroidBridge.deviceId() : 'unknown'); } catch (e) { return 'unknown'; } };
    var SURVEY_API = 'https://osacad-licence.19lmiw.workers.dev/api/survey';
    var buildUpload = function () {
      var pts = collect();
      if (!pts.length) return null;
      return { upload_id: uid(), project: (typeof fname === 'string' && fname ? fname.replace(/\.[^.]+$/, '') : 'survey'),
        device_id: devId(), app_version: (window.OSACAD_VER || ''), uploaded_at: new Date().toISOString(),
        unit: 'm', points: pts.map(function (p) { return { id: p.id, n: p.n, e: p.e, z: p.z, desc: p.desc || '' }; }) };
    };
    var qPush = function (rec) { var q = qRead(); q.push(rec); qWrite(q); };
    var sendOne = function (rec) {
      return fetch(SURVEY_API + '/uploads', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-OSACAD-Device': devId() }, body: JSON.stringify(rec) })
        .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); });
    };
    var flushQueue = function (m) {
      var q = qRead(); if (!q.length) { m.textContent = T('rvw_empty'); return; }
      var left = [];
      var step = function (i) {
        if (i >= q.length) { qWrite(left); m.textContent = left.length ? T('rvw_pending', left.length) : T('upl_all'); return; }
        sendOne(q[i]).then(function (res) {
          if (res.status === 200 && res.body && res.body.ok) { m.textContent = T('upl_ok', (res.body.received || q[i].points.length)); }
          else if (res.status === 403) { left.push(q[i]); m.textContent = T('upl_act'); }
          else { left.push(q[i]); m.textContent = T('upl_err', (res.body && (res.body.message_ar || res.body.code)) || res.status); }
          step(i + 1);
        }).catch(function () { left.push(q[i]); m.textContent = T('upl_off'); step(i + 1); });
      };
      step(0);
    };
    var upl = mk('sp_upload', T('upl')); upl.onclick = function () {
      var rec = buildUpload();
      if (!rec) { msg.textContent = T('none'); return; }
      msg.textContent = T('upl_work');
      if (navigator.onLine === false) { qPush(rec); msg.textContent = T('upl_queued'); return; }
      sendOne(rec).then(function (res) {
        if (res.status === 200 && res.body && res.body.ok) { msg.textContent = T('upl_ok', (res.body.received || rec.points.length)); }
        else if (res.status === 403) { qPush(rec); msg.textContent = T('upl_act'); }
        else { qPush(rec); msg.textContent = T('upl_err', (res.body && (res.body.message_ar || res.body.code)) || res.status); }
      }).catch(function () { qPush(rec); msg.textContent = T('upl_off'); });
    };
    w.appendChild(upl);
    var rvw = mk('sp_review', T('rvw')); rvw.onclick = function () { surveyReviewPanel(msg); };
    w.appendChild(rvw);
    /* 0.31.297: the review screen - list, open, CSV, sign, delete. Same identity, activated device only. */
    function surveyReviewPanel(parentMsg) {
      var old = document.getElementById('sp_rv'); if (old) old.remove();
      var rv = document.createElement('div'); rv.id = 'sp_rv';
      rv.style.cssText = 'position:fixed;inset:0;z-index:999999;background:var(--bg,#111);color:var(--tx,#e8eef5);overflow:auto;padding:14px;direction:' + (dir() === 'rtl' ? 'rtl' : 'ltr');
      var hd = document.createElement('div'); hd.style.cssText = 'display:flex;align-items:center;gap:10px;margin-bottom:10px';
      var tt = document.createElement('div'); tt.textContent = T('rvw'); tt.style.cssText = 'flex:1;font-size:17px;font-weight:800;color:var(--ac,#2fe0b8)';
      var rf = document.createElement('button'); rf.id = 'sp_rv_refresh'; rf.textContent = T('rvw_refresh'); rf.style.cssText = 'min-height:40px;border-radius:10px;border:1px solid #46586b;background:#1b222b;color:inherit;padding:0 12px';
      var cl = document.createElement('button'); cl.id = 'sp_rv_close'; cl.textContent = T('close'); cl.style.cssText = 'min-height:40px;border-radius:10px;border:1px solid #46586b;background:#1b222b;color:inherit;padding:0 12px';
      cl.onclick = function () { rv.remove(); };
      hd.appendChild(tt); hd.appendChild(rf); hd.appendChild(cl); rv.appendChild(hd);
      var note = document.createElement('div'); note.id = 'sp_rv_msg'; note.style.cssText = 'font-size:13px;color:#e6b34a;min-height:20px;margin:6px 0'; rv.appendChild(note);
      var list = document.createElement('div'); list.id = 'sp_rv_list'; rv.appendChild(list);
      document.body.appendChild(rv);
      var load = function () {
        note.textContent = T('rvw_loading');
        fetch(SURVEY_API + '/uploads?device_id=' + encodeURIComponent(devId()), { headers: { 'X-OSACAD-Device': devId() } })
          .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
          .then(function (res) {
            list.textContent = '';
            if (res.status === 403) { note.textContent = T('upl_act'); return; }
            if (!res.body || !res.body.ok) { note.textContent = T('upl_err', (res.body && (res.body.message_ar || res.body.code)) || res.status); return; }
            var ups = res.body.uploads || [];
            note.textContent = ups.length ? '' : T('rvw_none');
            ups.forEach(function (u) {
              var row = document.createElement('div'); row.style.cssText = 'border:1px solid #2b3542;border-radius:12px;padding:10px;margin-bottom:8px';
              var t1 = document.createElement('div'); t1.textContent = u.project || u.upload_id; t1.style.cssText = 'font-weight:700;font-size:14.5px';
              var t2 = document.createElement('div'); t2.textContent = (u.created_at || '') + ' · ' + (u.point_count || 0) + ' ' + T('rvw_pts') + (u.signed ? ' · ' + T('rvw_signed') : ''); t2.style.cssText = 'font-size:12.5px;opacity:.8;margin:2px 0 8px';
              var bwrap = document.createElement('div'); bwrap.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap';
              var mkB = function (id, label, fn) { var b = document.createElement('button'); b.id = id; b.textContent = label; b.style.cssText = 'min-height:38px;border-radius:9px;border:1px solid #46586b;background:#1b222b;color:inherit;padding:0 10px;font-size:13px'; b.onclick = fn; bwrap.appendChild(b); return b; };
              mkB('sp_rv_open_' + u.upload_id, T('rvw_open'), function () { openOne(u, note, list); });
              mkB('sp_rv_csv_' + u.upload_id, T('rvw_csv'), function () { grabCsv(u, note); });
              mkB('sp_rv_sign_' + u.upload_id, T('rvw_sign'), function () { signOne(u, note); });
              mkB('sp_rv_del_' + u.upload_id, T('rvw_del'), function () { delOne(u, note, load); });
              row.appendChild(t1); row.appendChild(t2); row.appendChild(bwrap); list.appendChild(row);
            });
          }).catch(function () { note.textContent = T('upl_off'); });
      };
      var openOne = function (u, note, list) {
        note.textContent = T('rvw_loading');
        fetch(SURVEY_API + '/uploads/' + encodeURIComponent(u.upload_id), { headers: { 'X-OSACAD-Device': devId() } })
          .then(function (r) { return r.json(); })
          .then(function (j) {
            if (!j || !j.ok) { note.textContent = T('upl_err', (j && (j.message_ar || j.code)) || 'open'); return; }
            var pts = j.upload.points || j.points || [];
            note.textContent = (u.project || '') + ' · ' + pts.length + ' ' + T('rvw_pts');
            var box = document.createElement('div'); box.id = 'sp_rv_detail';
            box.style.cssText = 'border:1px solid #2b3542;border-radius:12px;padding:8px;margin-bottom:8px;font-size:12.5px;max-height:46vh;overflow:auto;direction:ltr';
            var tb = document.createElement('table'); tb.style.cssText = 'width:100%;border-collapse:collapse';
            var hr = document.createElement('tr'); ['id', 'n', 'e', 'z', 'desc'].forEach(function (h) { var th = document.createElement('th'); th.textContent = h; th.style.cssText = 'text-align:left;padding:3px;opacity:.7'; hr.appendChild(th); });
            tb.appendChild(hr);
            pts.slice(0, 300).forEach(function (p) { var tr = document.createElement('tr'); [p.id, p.n, p.e, p.z, p.desc].forEach(function (v) { var td = document.createElement('td'); td.textContent = v == null ? '' : v; td.style.cssText = 'padding:3px;border-top:1px solid #232c36'; tr.appendChild(td); }); tb.appendChild(tr); });
            box.appendChild(tb);
            var prev = document.getElementById('sp_rv_detail'); if (prev) prev.remove();
            list.insertBefore(box, list.firstChild);
          }).catch(function () { note.textContent = T('upl_off'); });
      };
      var grabCsv = function (u, note) {
        note.textContent = T('rvw_loading');
        fetch(SURVEY_API + '/uploads/' + encodeURIComponent(u.upload_id) + '.csv', { headers: { 'X-OSACAD-Device': devId() } })
          .then(function (r) { return r.text(); })
          .then(function (txt) {
            var nm = (u.project || 'survey').replace(/[^\w\u0600-\u06ff.-]+/g, '_') + '-' + u.upload_id.slice(0, 8) + '.csv';
            try { if (window.AndroidBridge && AndroidBridge.saveFile) { var rr = String(AndroidBridge.saveFile(nm, txt)); note.textContent = rr.indexOf('OK') === 0 ? T('rvw_csv_ok', nm) : T('upl_err', rr); return; } } catch (e) { if (typeof __sw === "function") __sw(e); }
            try { var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv' })); a.download = nm; document.body.appendChild(a); a.click(); a.remove(); note.textContent = T('rvw_csv_ok', nm); } catch (e) { note.textContent = T('upl_err', e.message); }
          }).catch(function () { note.textContent = T('upl_off'); });
      };
      var signOne = function (u, note) {
        var p = null; try { p = (typeof sgLoad === 'function') ? sgLoad() : null; } catch (e) { p = null; }
        if (!p || !p.sig) { note.textContent = T('rvw_sign_first'); return; }
        note.textContent = T('rvw_loading');
        var body = { name: p.name || '', title: p.role || p.title || '', signed_at: new Date().toISOString(), signature_png_base64: String(p.sig).replace(/^data:[^,]+,/, '') };
        fetch(SURVEY_API + '/uploads/' + encodeURIComponent(u.upload_id) + '/sign', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-OSACAD-Device': devId() }, body: JSON.stringify(body) })
          .then(function (r) { return r.json(); })
          .then(function (j) { note.textContent = (j && j.ok) ? T('rvw_sign_ok') : T('upl_err', (j && (j.message_ar || j.code)) || 'sign'); })
          .catch(function () { note.textContent = T('upl_off'); });
      };
      var delOne = function (u, note, reload) {
        if (!confirm(T('rvw_del_ask'))) return;
        fetch(SURVEY_API + '/uploads/' + encodeURIComponent(u.upload_id), { method: 'DELETE', headers: { 'X-OSACAD-Device': devId() } })
          .then(function (r) { return r.json(); })
          .then(function (j) { note.textContent = (j && j.ok) ? T('rvw_del_ok') : T('upl_err', (j && (j.message_ar || j.code)) || 'delete'); reload(); })
          .catch(function () { note.textContent = T('upl_off'); });
      };
      rf.onclick = load; load();
    }

    var ivRow = document.createElement('div'); ivRow.style.cssText = 'display:flex;gap:8px;align-items:center;margin-top:10px';
    var ivLab = document.createElement('div'); ivLab.textContent = T('iv'); ivLab.style.cssText = 'font-size:14px;flex:1';
    var iv = document.createElement('input'); iv.id = 'sp_iv'; iv.type = 'text'; iv.inputMode = 'decimal'; iv.dir = 'ltr'; iv.value = '0.5';
    iv.style.cssText = 'width:96px;min-height:44px;border-radius:10px;background:#1b222b;color:#e8eef5;border:1px solid #46586b;font-size:15px;text-align:center';
    ivRow.appendChild(ivLab); ivRow.appendChild(iv); w.appendChild(ivRow);
    /* progress bar + cancel, shown only while the worker runs */
    var pgWrap = document.createElement('div'); pgWrap.id = 'sp_pgw'; pgWrap.style.cssText = 'display:none;margin-top:10px';
    var pgLab = document.createElement('div'); pgLab.textContent = T('prog'); pgLab.style.cssText = 'font-size:12px;color:#9fb3c8;margin-bottom:4px';
    var pgOut = document.createElement('div'); pgOut.style.cssText = 'height:8px;border-radius:4px;background:#22303c;overflow:hidden';
    var pgBar = document.createElement('div'); pgBar.id = 'sp_pg'; pgBar.style.cssText = 'height:8px;width:0%;background:#2fe0b8;transition:width .15s'; pgOut.appendChild(pgBar);
    var cancelB = document.createElement('button'); cancelB.id = 'sp_cancel'; cancelB.textContent = T('cancel');
    cancelB.style.cssText = 'width:100%;min-height:44px;margin-top:8px;border-radius:12px;font-size:15px;border:1px solid #46586b;background:#1b222b;color:#e8eef5';
    pgWrap.appendChild(pgLab); pgWrap.appendChild(pgOut); pgWrap.appendChild(cancelB); w.appendChild(pgWrap);
    function showProgress(on) { pgWrap.style.display = on ? 'block' : 'none'; if (!on) { pgBar.style.width = '0%'; } }
    function setProgress(p) { pgBar.style.width = Math.max(0, Math.min(100, p || 0)) + '%'; }
    cancelB.onclick = function () { stopWorker(); showProgress(false); msg.textContent = T('cancelled'); };
    function range() {
      var sp = splitPoints();
      if (sp.pts.length < 3) { msg.textContent = T('none'); return null; }
      if (sp.pts.length > MAXPTS) { msg.textContent = T('cap', sp.pts.length, MAXPTS, estimateSec(sp.pts.length)); return null; }
      var zs = sp.pts.map(function (p) { return p.z; }), z0 = Math.min.apply(Math, zs), z1 = Math.max.apply(Math, zs);
      var step = parseFloat(String(iv.value || '').replace(',', '.'));
      if (!(step > 0)) { msg.textContent = T('badiv'); return null; }
      var nl = Math.floor((z1 - z0) / step) + 1;
      if (nl > MAXLV) { msg.textContent = T('lvl', nl, MAXLV); return null; }
      return { sp: sp, z0: z0, z1: z1, step: step, nl: nl };
    }
    var tinB = mk('sp_tin', T('tin'), true); tinB.onclick = function () {
      var r = range(); if (!r) return;
      showProgress(true); setProgress(10); msg.textContent = T('work');
      runWorker({ mode: 'tin', points: r.sp.pts, z0: r.z0, z1: r.z1, interval: r.step },
        function (m) { setProgress(m.pct || 0); },
        function (m) {
          showProgress(false);
          lastTin = { points: m.vertices, triangles: m.triangles, noz: r.sp.noz, dropped: r.sp.total - r.sp.noz - m.pts };
          var L1 = ensureLayer('TIN');
          act(function () {
            m.triangles.forEach(function (tri) {
              var a = m.vertices[tri[0]], b = m.vertices[tri[1]], c = m.vertices[tri[2]];
              [[a, b], [b, c], [c, a]].forEach(function (p) { doc.add({ t: 'LINE', a: [p[0].x, p[0].y], b: [p[1].x, p[1].y], layer: L1 }); });
            });
          });
          msg.textContent = T('built', m.pts, m.triangles.length);
          report({ points: m.pts, tris: m.triangles.length, noz: lastTin.noz, dropped: lastTin.dropped });
        },
        function (err) { showProgress(false); msg.textContent = String(err); });
    };
    var cntB = mk('sp_cnt', T('cnt')); cntB.onclick = function () {
      var r = range(); if (!r) return;
      if (!lastTin || !lastTin.triangles || !lastTin.triangles.length) { msg.textContent = T('bad'); return; }
      showProgress(true); setProgress(10); msg.textContent = T('work');
      runWorker({ mode: 'contours', tin: lastTin, z0: r.z0, z1: r.z1, interval: r.step },
        function (m) { setProgress(m.pct || 0); },
        function (m) {
          showProgress(false);
          var lines = flattenContours(m.contours), labels = labelLines(lines, r.step), LC = ensureLayer('CONTOUR');
          act(function () {
            lines.forEach(function (ln) { doc.add({ t: 'PLINE', pts: ln.polyline.map(function (p) { return [p[0], p[1]]; }), layer: LC }); });
            labels.forEach(function (x) { doc.add({ t: 'TEXT', p: [x.x, x.y], h: x.h, s: x.text, layer: LC }); });
          });
          msg.textContent = T('cont', r.step, lines.length);
          report({ points: lastTin.points ? lastTin.points.length : r.sp.pts.length, tris: lastTin.triangles.length, noz: lastTin.noz,
                   dropped: lastTin.dropped, lines: lines.length, labels: labels.length,
                   levels: m.contours.map(function (x) { return x.z; }), vertices: lastTin.points });
        },
        function (err) { showProgress(false); msg.textContent = String(err); });
    };
    var clearB = mk('sp_clear', T('clear')); clearB.onclick = function () {
      act(function () {
        var keep = (doc.ents || []).filter(function (e) { return e.layer !== 'TIN' && e.layer !== 'CONTOUR'; });
        doc.ents.length = 0; keep.forEach(function (e) { doc.ents.push(e); });
      });
      lastTin = null; report(null, null); msg.textContent = '';
    };
    [imp, exp, tinB, cntB, clearB].forEach(function (b) { w.appendChild(b); });
    var rh = document.createElement('div'); rh.textContent = T('rep'); rh.style.cssText = 'font-weight:700;margin:14px 0 6px;font-size:15px'; w.appendChild(rh);
    var rep = document.createElement('div'); rep.id = 'sp_rep'; rep.style.cssText = 'font-size:13px;line-height:1.7;white-space:pre-wrap;border:1px solid #33404d;border-radius:10px;padding:8px;background:#1b222b'; w.appendChild(rep);
    function report(o) {
      var out = [];
      if (o && o.tris) {
        out.push(T('pts') + ': ' + o.points + ' · ' + T('tris') + ': ' + o.tris);
        if (o.lines != null) out.push(T('lines') + ': ' + o.lines + (o.labels ? ' · ' + T('lbl') + ': ' + o.labels : ''));
        if (o.noz) out.push(T('notMeasured') + ': ' + o.noz + ' — ' + T('noz'));
        if (o.dropped) out.push(T('dup') + ': ' + o.dropped);
        if (o.levels && o.vertices && o.vertices.length) {
          var amb = 0;
          o.vertices.forEach(function (v) {
            for (var i = 0; i < o.levels.length; i++) { if (Math.abs(Number(v.z) - Number(o.levels[i])) < 1e-6) { amb++; break; } }
          });
          if (amb) out.push('• ' + T('amb', amb));
        }
      } else out.push('—');
      rep.textContent = out.join('\n');
    }
    report(null);
    var cl = mk('sp_close', T('close')); cl.onclick = function () { w.remove(); }; w.appendChild(cl);
    document.body.appendChild(w);
    return w;
  }

  /* SDR33 export. The reader's writer refuses to invent the header and JOB options, so the form asks for every one
     of them, in the terms the SDR33 manual uses. Nothing is prefilled except the date/time and the drawing name. */
  function sdrExportForm() {
    var old = document.getElementById('sdrx'); if (old) old.remove();
    var ar = (function () { try { return (typeof LANG !== 'undefined' && LANG === 'ar'); } catch (e) { return true; } })();
    var w = document.createElement('div'); w.id = 'sdrx'; w.dir = ar ? 'rtl' : 'ltr';
    w.style.cssText = 'position:fixed;inset:0;z-index:999999;background:var(--bg,#111);color:var(--tx,#e8eef5);overflow:auto;padding:14px 14px 30px';
    var h = document.createElement('h2'); h.textContent = ar ? 'تصدير SDR33 (سوكيا)' : 'SDR33 export (Sokkia)';
    h.style.cssText = 'font-size:17px;color:var(--ac,#2fe0b8);margin:4px 0 6px'; w.appendChild(h);
    var note = document.createElement('div');
    note.textContent = ar ? 'كل خانة هنا لازم تتحدد: الكاتب بيرفض يعبّي أي خيار من عنده. الحقول نص إنجليزي/أرقام لأن SDR33 ASCII.' : 'Every field is explicit: the writer refuses to fill any option on its own. Text fields must be ASCII.';
    note.style.cssText = 'font-size:12px;color:#e6b34a;margin-bottom:10px;line-height:1.6'; w.appendChild(note);
    var grid = document.createElement('div'); grid.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:8px'; w.appendChild(grid);
    function field(id, label, kind, opts, value) {
      var wrap = document.createElement('label'); wrap.style.cssText = 'display:flex;flex-direction:column;gap:4px;font-size:12px;color:#c9d6e2';
      wrap.appendChild(document.createTextNode(label));
      var el;
      if (kind === 'select') {
        el = document.createElement('select');
        (opts || []).forEach(function (o) { var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; el.appendChild(op); });
      } else { el = document.createElement('input'); el.type = 'text'; el.dir = 'ltr'; }
      el.id = id; if (value != null) el.value = value;
      el.style.cssText = 'min-height:42px;border-radius:10px;background:#1b222b;color:#e8eef5;border:1px solid #46586b;font-size:14px;padding:0 8px';
      wrap.appendChild(el); grid.appendChild(wrap); return el;
    }
    var now = new Date();
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var stamp = pad(now.getDate()) + '-' + MON[now.getMonth()] + '-' + String(now.getFullYear()).slice(2) + ' ' + pad(now.getHours()) + ':' + pad(now.getMinutes());
    var ver = field('sx_ver', ar ? 'إصدار الملف' : 'File version', 'select', [['SDR33 V04-02.00', 'SDR33 V04-02.00'], ['SDR33 V04-03.00', 'SDR33 V04-03.00'], ['SDR33 V04-04.30', 'SDR33 V04-04.30']]);
    var ses = field('sx_ses', ar ? 'اسم الجلسة (حتى 16 حرف إنجليزي)' : 'Session name (ASCII, max 16)', 'text', null, (typeof fname === 'string' ? fname.replace(/\.[^.]+$/, '').replace(/[^\x20-\x7e]/g, '') : 'SITE-01').slice(0, 16));
    var ser = field('sx_ser', ar ? 'الرقم التسلسلي (1-4 أرقام)' : 'Serial number (1-4 digits)', 'text', null, '1');
    var dt = field('sx_dt', ar ? 'التاريخ والوقت (16 خانة)' : 'Date and time (16 chars)', 'text', null, stamp);
    var au = field('sx_au', ar ? 'وحدة الزاوية' : 'Angle unit', 'select', [['1', ar ? 'درجات' : 'degrees'], ['2', 'gons'], ['3', 'mils']]);
    var du = field('sx_du', ar ? 'وحدة المسافة' : 'Distance unit', 'select', [['1', ar ? 'متر' : 'metres'], ['2', ar ? 'قدم' : 'feet']]);
    var pu = field('sx_pu', ar ? 'وحدة الضغط' : 'Pressure unit', 'select', [['1', 'mmHg'], ['2', 'inch Hg'], ['3', 'mbar']]);
    var tu = field('sx_tu', ar ? 'وحدة الحرارة' : 'Temperature unit', 'select', [['1', 'Celsius'], ['2', 'Fahrenheit']]);
    var cp = field('sx_cp', ar ? 'ترتيب الإحداثيات' : 'Coordinate prompt', 'select', [['1', 'N-E-Elev'], ['2', 'E-N-Elev']]);
    var ad = field('sx_ad', ar ? 'خانة 46 (حرف واحد، غير موثقة)' : 'Field 46 (one char, undocumented)', 'text', null, '1');
    var ie = field('sx_ie', ar ? 'كتابة المنسوب' : 'Include elevation', 'select', [['2', ar ? 'نعم' : 'yes'], ['1', ar ? 'لا' : 'no']]);
    var ac = field('sx_ac', ar ? 'تصحيح الجو' : 'Atmosphere correction', 'select', [['1', ar ? 'لا' : 'no'], ['2', ar ? 'نعم' : 'yes']]);
    var cc = field('sx_cc', ar ? 'تصحيح التقوس والانكسار' : 'Curvature/refraction', 'select', [['1', ar ? 'لا' : 'no'], ['2', ar ? 'نعم' : 'yes']]);
    var rc = field('sx_rc', ar ? 'معامل الانكسار' : 'Refractive constant', 'select', [['1', '0.14'], ['2', '0.20']]);
    var sl = field('sx_sl', ar ? 'تصحيح سطح البحر' : 'Sea level correction', 'select', [['1', ar ? 'لا' : 'no'], ['2', ar ? 'نعم' : 'yes']]);
    var msg = document.createElement('div'); msg.id = 'sx_msg'; msg.style.cssText = 'font-size:13px;min-height:20px;color:#e6b34a;margin:10px 0;line-height:1.6;white-space:pre-wrap'; w.appendChild(msg);
    var mk = function (id, txt, prim) { var b = document.createElement('button'); b.id = id; b.textContent = txt;
      b.style.cssText = 'width:100%;min-height:46px;margin-top:8px;border-radius:12px;font-size:15px;font-weight:600;border:1px solid ' + (prim ? 'transparent' : '#46586b') + ';background:' + (prim ? 'var(--ac,#2fe0b8)' : '#242c36') + ';color:' + (prim ? '#06231d' : '#e9f0f7'); return b; };
    var go = mk('sx_go', ar ? 'صدّر الملف' : 'Export the file', true); go.onclick = function () {
      var pts = collect().map(function (p) { return { no: String(p.id), e: p.e, n: p.n, z: (p.z === null || p.z === undefined) ? null : p.z, desc: '', code: 'TP' }; });
      if (!pts.length) { msg.textContent = T('none'); return; }
      var r = null;
      try {
        r = window.OsaSDR.exportSDR(pts, {
          version: ver.value, sessionName: ses.value,
          header: { serialNumber: ser.value, dateTime: dt.value, angleUnit: au.value, distanceUnit: du.value, pressureUnit: pu.value, temperatureUnit: tu.value, coordinatePrompt: cp.value, angleDirection: ad.value },
          job: { pointIdType: '1', includeElevation: ie.value, atmosphereCorrection: ac.value, curvatureRefractionCorrection: cc.value, refractiveConstant: rc.value, seaLevelCorrection: sl.value }
        });
      } catch (e) { msg.textContent = String(e && e.message || e); return; }
      if (!r || !r.ok) { msg.textContent = T('sdrbad', ((r && r.errors) || []).slice(0, 3).join(' / ')); return; }
      try { dl((ses.value || 'survey') + '.sdr', r.text, 'text/plain'); } catch (e) { msg.textContent = String(e && e.message || e); return; }
      msg.textContent = T('sdr_ok', pts.length) + '  checksum ' + r.checksum;
      var wl = (r.warnings || []); if (wl.length) msg.textContent += '\n' + wl.join('\n');
    };
    var cx = mk('sx_cx', ar ? 'إغلاق' : 'Close'); cx.onclick = function () { w.remove(); };
    [go, cx].forEach(function (b) { w.appendChild(b); });
    document.body.appendChild(w);
    return w;
  }
  window.sdrExportForm = sdrExportForm;

  window.openSurvey = openSurvey;
})();
