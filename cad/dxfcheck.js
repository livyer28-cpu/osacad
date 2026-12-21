/* =====================================================================
 * dxfcheck.js  —  فحص ملف DXF قبل الحفظ (OSACAD)
 * ---------------------------------------------------------------------
 * المدخل : نص ملف DXF كامل (ASCII DXF).
 * المخرج : تقرير منظم فيه ثلاث درجات: pass / warning / error،
 *          وكل بند فيه العدد والـ handles اللي المستخدم يقدر يتصرف
 *          على أساسها.
 * قاعدة أساسية: الموديول بيقرأ ويفحص فقط. عمره ما بيعدّل الملف ولا
 *          بيرجّع نص DXF مصلَّح. الإصلاح مهمة التطبيق نفسه، وكل بند
 *          فيه fix_ar بيوصف الإصلاح الممكن من غير ما يتنفّذ هنا.
 * بدون مكتبات خارجية. بيشتغل في WebView (window.DxfCheck) وفي Node
 * (module.exports) بنفس الكود.
 * ===================================================================== */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.DxfCheck = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var API_VERSION = '1.0.0';

  /* ترتيب الأقسام حسب مواصفة DXF. OBJECTS مش موجود في R12. */
  var SECTION_ORDER = ['HEADER', 'CLASSES', 'TABLES', 'BLOCKS', 'ENTITIES', 'OBJECTS'];
  var SECTION_REQUIRED = { HEADER: 1, TABLES: 1, BLOCKS: 1, ENTITIES: 1, OBJECTS: 1, CLASSES: 0 };
  var TABLES_REQUIRED = ['VPORT', 'LTYPE', 'LAYER', 'STYLE', 'VIEW', 'UCS', 'APPID', 'DIMSTYLE', 'BLOCK_RECORD'];
  var TABLES_REQUIRED_R12 = ['VPORT', 'LTYPE', 'LAYER', 'STYLE', 'VIEW', 'UCS', 'APPID', 'DIMSTYLE'];
  var MAX_SAMPLE = 10;          /* أقصى عدد handles في نص البند */
  /* كل الفحوصات، بترتيب التقرير */
  var CHECK_IDS = [
    'file.pairs', 'file.eof', 'header.version', 'sections.required', 'sections.order',
    'tables.required', 'tables.block_record', 'objects.root_dictionary', 'objects.acad_layout',
    'objects.layouts', 'objects.plotsettings', 'entity.owner', 'handles.present',
    'handles.unique', 'handles.seed', 'coords.finite', 'extents.outside',
    'dimstyle.exists', 'blockref.exists'
  ];
  var SEV = { pass: 'pass', warning: 'warning', error: 'error' };

  /* ------------------------------------------------------------------
   * قراءة رقم عشري من نص بدون إنشاء substring لكل إحداثي (السرعة).
   * بترجّع NaN لو القيمة مش رقم (nan / inf / فراغ / أي حاجة غريبة).
   * ------------------------------------------------------------------ */
  function parseNum(t, s, e) {
    var i = s, c, any = false, neg = false;
    while (i < e) { c = t.charCodeAt(i); if (c === 32 || c === 9) i++; else break; }
    if (i >= e) return NaN;
    c = t.charCodeAt(i);
    if (c === 45) { neg = true; i++; } else if (c === 43) { i++; }
    var ip = 0, fr = 0, fd = 1;
    while (i < e) { c = t.charCodeAt(i); if (c >= 48 && c <= 57) { ip = ip * 10 + (c - 48); any = true; i++; } else break; }
    if (i < e && t.charCodeAt(i) === 46) {
      i++;
      while (i < e) { c = t.charCodeAt(i); if (c >= 48 && c <= 57) { fr = fr * 10 + (c - 48); fd *= 10; any = true; i++; } else break; }
    }
    if (!any) return NaN;
    var v = ip + fr / fd;
    if (i < e) {
      c = t.charCodeAt(i);
      if (c === 69 || c === 101) {
        i++;
        var es = 1, ed = false, ex = 0;
        if (i < e) { c = t.charCodeAt(i); if (c === 45) { es = -1; i++; } else if (c === 43) { i++; } }
        while (i < e) { c = t.charCodeAt(i); if (c >= 48 && c <= 57) { ex = ex * 10 + (c - 48); ed = true; i++; } else break; }
        if (ed) v = v * Math.pow(10, es * ex);
      }
    }
    return neg ? -v : v;
  }

  function isCoordCode(c) { return (c >= 10 && c <= 18) || (c >= 20 && c <= 28) || (c >= 30 && c <= 38); }

  /* handle بالهيكس: تطبيع (حروف كبيرة، بدون أصفار بادئة) */
  function normHandle(s) {
    var h = s.trim().toUpperCase();
    var i = 0;
    while (i < h.length - 1 && h.charCodeAt(i) === 48) i++;
    return i ? h.slice(i) : h;
  }
  function hexVal(h) {
    var v = parseInt(h, 16);
    return isFinite(v) ? v : Infinity;
  }
  function isHex(h) {
    if (!h) return false;
    for (var i = 0; i < h.length; i++) {
      var c = h.charCodeAt(i);
      if (!((c >= 48 && c <= 57) || (c >= 65 && c <= 70))) return false;
    }
    return true;
  }

  /* الحدود تعتبر صالحة لو مكتوبة ورقمها منطقي ومش قيمة "غير محسوبة" */
  function checkExtents(st) {
    var a = st.extmin, b = st.extmax;
    st.extOK = false;
    if (!a || !b) return;
    if (!isFinite(a[0]) || !isFinite(a[1]) || !isFinite(b[0]) || !isFinite(b[1])) return;
    if (b[0] < a[0] || b[1] < a[1]) return;
    if (Math.abs(a[0]) >= 1e19 || Math.abs(b[0]) >= 1e19) return;
    /* 0.31.477: a zero-area box is a real value, not a missing one. A drawing that is a single point or a single
       text legitimately has $EXTMIN = $EXTMAX, and refusing it sent a valid file into the warning sheet. Nothing is
       lost by accepting it: the outside check below still flags every entity that is not at that point, so a
       placeholder (0,0)/(0,0) written over real geometry is caught there instead. */
    st.extOK = true;
  }

  /* ------------------------------------------------------------------
   * المرور الواحد على الملف: بيجمع كل اللي الفحوصات محتاجاه.
   * ------------------------------------------------------------------ */
  /* ------------------------------------------------------------------
   * المسح: حالة بتقدر توقف وتكمل (عشان نقدر نفحص ملف كبير على مراحل
   * من غير ما نجمّد واجهة التطبيق).
   * ------------------------------------------------------------------ */
  function nowMs() {
    return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  }

  function newScanState(t) {
    var st = {
      bytes: t.length, pairs: 0,
      binary: false,
      version: '', versionNum: 0,
      extmin: null, extmax: null, handseed: null, extOK: false,
      sections: [], tables: {}, blockRecords: Object.create(null), blockDefs: Object.create(null),
      dimstyles: Object.create(null),
      handles: new Set(), dupHandles: [], dupCount: 0,
      maxHandle: -1, handleCount: 0,
      missingHandle: [], missingHandleCount: 0,
      missingOwner: [], missingOwnerCount: 0,
      badCoord: [], badCoordCount: 0,
      outside: [], outsideCount: 0,
      dimRefs: Object.create(null), dimRefCount: 0,
      blockRefs: Object.create(null), blockRefCount: 0,
      dicts: Object.create(null), rootDictHandle: null,
      layouts: [], plotSettings: Object.create(null),
      entityCount: 0, objectCount: 0, blockDefCount: 0, tableRecordCount: 0,
      pairsError: null, hasEOF: false
    };
    var S = {
      t: t, n: t.length, i: 0, st: st,
      section: '', inTables: false, curTable: '', curVar: '', R: null, dictEntries: null
    };
    if (t.charCodeAt(0) === 0xFEFF) S.i = 1;
    if (t.indexOf('AutoCAD Binary DXF') === 0) { st.binary = true; S.i = S.n; }
    return S;
  }

  function newRec(type, isEntity, isObject, isTableRec) {
    return {
      type: type, entity: isEntity, object: isObject, tableRec: isTableRec,
      handle: '', owner: '', ownerSeen: false, sub: '', hasPlotSub: false,
      name1: '', name2: '', name3: '', plotRef: '', ps: 0,
      minx: Infinity, miny: Infinity, maxx: -Infinity, maxy: -Infinity,
      hasXY: false, radius: NaN, dimblock: ''
    };
  }

  function addSample(arr, v) { if (arr.length < MAX_SAMPLE) arr.push(v); }

  function finishRec(st, rec, entries) {
    if (!rec) return;
    /* handle */
    if (rec.handle) {
      if (rec.handle !== '0') {
        st.handleCount++;
        /* handles القصيرة بتتخزن كأرقام: أسرع وأخف على الذاكرة */
        var hkey = rec.handle.length <= 8 ? parseInt(rec.handle, 16) : rec.handle;
        if (st.handles.has(hkey)) { st.dupCount++; addSample(st.dupHandles, rec.handle); }
        else st.handles.add(hkey);
        var hv = hexVal(rec.handle);
        if (hv > st.maxHandle) st.maxHandle = hv;
      }
    } else if (rec.entity || rec.object || rec.tableRec) {
      st.missingHandleCount++;
      if (rec.type) addSample(st.missingHandle, rec.type + ' ' + (rec.handle || '?'));
    }
    /* owner 330 */
    if ((rec.entity || rec.object) && !rec.ownerSeen && rec.type !== 'SECTION') {
      st.missingOwnerCount++;
      addSample(st.missingOwner, rec.type + ' ' + (rec.handle || '(بدون handle)'));
    }
    /* dictionaries */
    if (rec.type === 'DICTIONARY' && rec.handle) {
      st.dicts[rec.handle] = entries || [];
      if (!rec.owner || rec.owner === '0') st.rootDictHandle = rec.handle;
    }
    if (rec.type === 'BLOCK' && rec.name2) st.blockDefs[rec.name2.toUpperCase()] = 1;
    /* layouts / plotsettings */
    if (rec.type === 'LAYOUT') {
      st.layouts.push({
        handle: rec.handle, name: rec.name1, owner: rec.owner,
        plotSub: rec.hasPlotSub, plotRef: rec.plotRef, ps: rec.ps
      });
    } else if (rec.type === 'PLOTSETTINGS' && rec.handle) {
      st.plotSettings[rec.handle] = 1;
    }
    /* مراجع البلوكات والستايل */
    if (rec.type === 'INSERT' || rec.type === 'MINSERT') {
      if (rec.name2) {
        var bn = rec.name2.toUpperCase();
        var b = st.blockRefs[bn];
        if (!b) { b = st.blockRefs[bn] = { name: rec.name2, count: 0, sample: [] }; st.blockRefCount++; }
        b.count++; if (b.sample.length < 3 && rec.handle) b.sample.push(rec.handle);
      }
    }
    if (rec.type === 'DIMENSION') {
      if (rec.dimblock) { /* بلوك مجهول للبعد */
        var db = st.blockRefs['\u0000DIM:' + rec.dimblock.toUpperCase()];
        if (!db) { db = st.blockRefs['\u0000DIM:' + rec.dimblock.toUpperCase()] = { name: rec.dimblock, count: 0, sample: [], dim: true }; st.blockRefCount++; }
        db.count++; if (db.sample.length < 3 && rec.handle) db.sample.push(rec.handle);
      }
      if (rec.name3) {
        var ds = st.dimRefs[rec.name3.toUpperCase()];
        if (!ds) { ds = st.dimRefs[rec.name3.toUpperCase()] = { name: rec.name3, count: 0, sample: [] }; st.dimRefCount++; }
        ds.count++; if (ds.sample.length < 3 && rec.handle) ds.sample.push(rec.handle);
      }
    }
    /* كيانات موديل بره الحدود */
    if (rec.entity && rec.hasXY && !rec.ps && !rec.blockDef && st.extOK && st.extmax && st.extmin) {
      var minx = rec.minx, maxx = rec.maxx, miny = rec.miny, maxy = rec.maxy;
      if (rec.radius === rec.radius && rec.type !== 'DIMENSION') {
        if (rec.type === 'CIRCLE' || rec.type === 'ARC') {
          minx -= rec.radius; maxx += rec.radius; miny -= rec.radius; maxy += rec.radius;
        }
      }
      if (maxx < st.extmin[0] || minx > st.extmax[0] || maxy < st.extmin[1] || miny > st.extmax[1]) {
        st.outsideCount++;
        addSample(st.outside, rec.type + ' ' + (rec.handle || '(بدون handle)'));
      }
    }
    }

  /* خطوة مسح: بتوقف بعد maxPairs زوج (أو لما تخلص) */
  function scanStep(S, maxPairs) {
    var pairsThisStep = 0;
    while (S.i < S.n) {
      if (pairsThisStep++ >= maxPairs) return false;
      /* ---- سطر الكود ---- */
      var ls = S.i, le = S.t.indexOf('\n', S.i);
      if (le < 0) { le = S.n; S.i = S.n; } else { S.i = le + 1; }
      var end = le;
      if (end > ls && S.t.charCodeAt(end - 1) === 13) end--;
      var p = ls;
      while (p < end && S.t.charCodeAt(p) === 32) p++;
      var code = 0, ok = p < end, c;
      for (; p < end; p++) {
        c = S.t.charCodeAt(p);
        if (c < 48 || c > 57) { ok = false; break; }
        code = code * 10 + (c - 48);
      }
      if (!ok || code > 1071) {
        S.st.pairsError = { line: S.st.pairs * 2 + 1, code: S.t.slice(ls, Math.min(end, ls + 40)) };
        return true;
      }
      /* ---- سطر القيمة ---- */
      if (S.i >= S.n && le === S.n) { S.st.pairsError = { line: S.st.pairs * 2 + 2, code: 'EOF' }; return true; }
      var vs = S.i, ve = S.t.indexOf('\n', S.i);
      if (ve < 0) { ve = S.n; S.i = S.n; } else { S.i = ve + 1; }
      if (ve > vs && S.t.charCodeAt(ve - 1) === 13) ve--;
      S.st.pairs++;

      /* ---- التوزيع ---- */
      if (code === 0) {
        finishRec(S.st, S.R, S.dictEntries);
        S.R = null;
        S.dictEntries = null;
        var tname = S.t.slice(vs, ve).trim().toUpperCase();
        if (tname === 'SECTION') { S.section = '\u0000PENDING'; continue; }
        if (tname === 'ENDSEC') { S.section = ''; S.inTables = false; S.curTable = ''; continue; }
        if (tname === 'EOF') { S.st.hasEOF = true; continue; }
        if (tname === 'TABLE') { S.inTables = true; S.curTable = ''; continue; }
        if (tname === 'ENDTAB') { S.inTables = false; S.curTable = ''; continue; }
        if (S.section === 'HEADER') { continue; }
        if (S.section === 'TABLES' && S.inTables) {
          S.R = newRec(tname, false, false, true);
          S.st.tableRecordCount++;
          continue;
        }
        if (S.section === 'BLOCKS') {
          /* 0.31.477: what sits in the BLOCKS section is a definition, not a model-space entity. Its coordinates are
             the block's own, and its base point is usually (0,0) - so counting it in the extents check flagged two
             records ("BLOCK ...") as outside the drawing whenever the drawing did not happen to cover the origin.
             That is what sent a text-only drawing into the warning sheet. The flag keeps them out of that check. */
          if (tname === 'BLOCK') { S.R = newRec(tname, true, false, false); S.R.blockDef = true; S.st.blockDefCount++; continue; }
          if (tname === 'ENDBLK') { S.R = newRec(tname, true, false, false); S.R.blockDef = true; continue; }
          S.R = newRec(tname, true, false, false); S.R.blockDef = true;
          S.st.entityCount++;
          continue;
        }
        if (S.section === 'ENTITIES') {
          S.R = newRec(tname, true, false, false);
          S.st.entityCount++;
          continue;
        }
        if (S.section === 'OBJECTS') {
          S.R = newRec(tname, false, true, false);
          S.st.objectCount++;
          continue;
        }
        continue;
      }

      if (code === 2 && S.section === '\u0000PENDING') {
        S.section = S.t.slice(vs, ve).trim().toUpperCase();
        S.st.sections.push(S.section);
        if (S.section === 'TABLES') S.inTables = true;
        continue;
      }
      if (S.section === 'HEADER') {
        if (code === 9) { S.curVar = S.t.slice(vs, ve).trim().toUpperCase(); continue; }
        if (S.curVar === '$ACADVER' && code === 1) { S.st.version = S.t.slice(vs, ve).trim(); continue; }
        if (S.curVar === '$HANDSEED' && code === 5) { S.st.handseed = normHandle(S.t.slice(vs, ve)); continue; }
        if (S.curVar === '$EXTMIN' || S.curVar === '$EXTMAX') {
          var val = parseNum(S.t, vs, ve);
          if (code === 10) { if (S.curVar === '$EXTMIN') S.st.extmin = [val, NaN]; else S.st.extmax = [val, NaN]; }
          else if (code === 20) {
            var arr = S.curVar === '$EXTMIN' ? S.st.extmin : S.st.extmax;
            /* الحدود تتحسب صح مهما كان ترتيب $EXTMIN و$EXTMAX في الهيدر */
            if (arr) { arr[1] = val; checkExtents(S.st); }
          }
          continue;
        }
        continue;
      }
      if (S.section === 'TABLES') {
        if (code === 2 && S.curTable === '' && !S.R) { S.curTable = S.t.slice(vs, ve).trim().toUpperCase(); S.st.tables[S.curTable] = 1; continue; }
        if (S.R) {
          if (code === 5 || code === 105) { if (!S.R.handle) S.R.handle = normHandle(S.t.slice(vs, ve)); }
          else if (code === 330) { if (!S.R.ownerSeen && !S.R.sub) { S.R.owner = normHandle(S.t.slice(vs, ve)); S.R.ownerSeen = true; } }
          else if (code === 2) {
            var nm = S.t.slice(vs, ve).trim();
            if (S.curTable === 'DIMSTYLE') S.st.dimstyles[nm.toUpperCase()] = 1;
            else if (S.curTable === 'BLOCK_RECORD') S.st.blockRecords[nm.toUpperCase()] = 1;
          }
        }
        continue;
      }
      if (!S.R) continue;

      /* سجل كيان / كائن */
      if (code === 5 || code === 105) { if (!S.R.handle) S.R.handle = normHandle(S.t.slice(vs, ve)); continue; }
      if (code === 100) { S.R.sub = S.t.slice(vs, ve).trim(); if (S.R.sub === 'AcDbPlotSettings') S.R.hasPlotSub = true; continue; }
      if (code === 330 && !S.R.sub) { if (!S.R.ownerSeen) { S.R.owner = normHandle(S.t.slice(vs, ve)); S.R.ownerSeen = true; } continue; }
      if (code === 67) { S.R.ps = parseNum(S.t, vs, ve) === 1 ? 1 : 0; continue; }
      if (isCoordCode(code)) {
        var v = parseNum(S.t, vs, ve);
        if (!isFinite(v)) {
          S.st.badCoordCount++;
          addSample(S.st.badCoord, S.R.type + ' ' + (S.R.handle || '(بدون handle)') + ' كود ' + code + ' = "' + S.t.slice(vs, Math.min(ve, vs + 24)) + '"');
          continue;
        }
        var axis = (code / 10) | 0;          /* 1 = X، 2 = Y، 3 = Z */
        if (axis === 1) { if (v < S.R.minx) S.R.minx = v; if (v > S.R.maxx) S.R.maxx = v; S.R.hasXY = true; }
        else if (axis === 2) { if (v < S.R.miny) S.R.miny = v; if (v > S.R.maxy) S.R.maxy = v; S.R.hasXY = true; }
        continue;
      }
      if (code === 40 && (S.R.type === 'CIRCLE' || S.R.type === 'ARC')) { S.R.radius = parseNum(S.t, vs, ve); continue; }
      if (code === 1) { if (!S.R.name1) S.R.name1 = S.t.slice(vs, ve).trim(); continue; }
      if (code === 2) {
        var nm2 = S.t.slice(vs, ve).trim();
        if (S.R.type === 'DIMENSION') { if (!S.R.dimblock) S.R.dimblock = nm2; }
        else if (!S.R.name2) S.R.name2 = nm2;
        continue;
      }
      if (code === 3) {
        if (S.R.type === 'DICTIONARY') { if (!S.dictEntries) S.dictEntries = []; S.R.pendingName = S.t.slice(vs, ve).trim(); }
        else if (S.R.type === 'DIMENSION') { if (!S.R.name3) S.R.name3 = S.t.slice(vs, ve).trim(); }
        continue;
      }
      if (code === 350 || code === 360) {
        if (S.R.type === 'DICTIONARY' && S.dictEntries && S.R.pendingName) { S.dictEntries.push({ name: S.R.pendingName, target: normHandle(S.t.slice(vs, ve)) }); S.R.pendingName = ''; }
        continue;
      }
      if (code === 361) { S.R.plotRef = normHandle(S.t.slice(vs, ve)); continue; }
    }
    finishRec(S.st, S.R, S.dictEntries);
    S.R = null;
    return true;
  }

  /* المسح الكامل مرة واحدة (المسار السريع) */
  function collect(t) {
    var S = newScanState(t);
    while (!scanStep(S, Infinity)) { /* بتكمل لحد الآخر */ }
    return S.st;
  }

  /* ------------------------------------------------------------------
   * بناء التقرير من الحالة المجموعة.
   * كل فحص بيطلّع بند واحد بالظبط، حتى لو ناجح (pass) — عشان الواجهة
   * تقدر تعرض "تم الفحص" لكل بند.
   * ------------------------------------------------------------------ */
  function runChecks(st, opts) {
    var out = [];
    /* R13 (AC1012) دخلت فيه الـ handles والـ OBJECTS والـ BLOCK_RECORD،
       وR2000 (AC1015) دخلت فيها المساحات ACAD_LAYOUT/LAYOUT/PLOTSETTINGS.
       إصدار مش مذكور: نفترض ملف حديث. */
    var objModel = st.versionNum >= 1012 || !st.version;
    var modern = st.versionNum >= 1015 || !st.version;
    var aborted = !!st.pairsError;
    var verTxt = st.version ? st.version : 'مش مذكور';

    function add(id, sev, title, detail, extra) {
      var f = { id: id, severity: sev, title_ar: title, detail_ar: detail };
      if (extra) for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) f[k] = extra[k];
      out.push(f);
    }
    function skipped(id, title, why) {
      add(id, SEV.warning, title, why, { not_checked: true });
    }
    function list(arr) { return arr.length ? arr.join('، ') : ''; }

    /* 1) بنية الملف — لو الملف مش مقروء من الأساس، مفيش معنى نكمل
       فحوصات هتطلع أخطاء وهمية، فبنوقف ونقول السبب. */
    if (st.binary || st.pairsError) {
      if (st.binary) add('file.pairs', SEV.error, 'ملف DXF ثنائي', 'الملف محفوظ كـ DXF ثنائي (Binary DXF). التطبيق بيحفظ ويقرأ DXF نصي، فالمحتوى مش مقروء هنا.', { fix_ar: 'احفظ الملف كـ ASCII DXF.' });
      else add('file.pairs', SEV.error, 'بنية الملف مكسورة', 'الملف مش مكوّن من أزواج (كود، قيمة): الخلل عند السطر ' + st.pairsError.line + ' (' + st.pairsError.code + '). أي قارئ DXF هيقف عند النقطة دي.', { fix_ar: 'أعد كتابة الملف من البداية: كل كود لازم يتبعه سطر قيمة واحد.' });
      add('file.eof', SEV.error, 'الفحص اتوقف', 'بنية الملف مكسورة فمش ممكن نتأكد من النهاية ولا نكمل باقي الفحوصات.');
      for (var ci = 2; ci < CHECK_IDS.length; ci++) {
        add(CHECK_IDS[ci], SEV.warning, 'فحص متوقف', 'مش اتنفّذ: الملف مش مقروء من الأساس.', { not_checked: true });
      }
      return out;
    }
    {
      add('file.pairs', SEV.pass, 'بنية الملف سليمة', 'عدد الأزواج (كود/قيمة): ' + st.pairs + '.');
    }

    /* 2) EOF */
    if (st.hasEOF) add('file.eof', SEV.pass, 'نهاية الملف موجودة', 'الملف بينتهي بـ EOF.');
    else add('file.eof', SEV.error, 'نهاية الملف ناقصة', 'مفيش سطر EOF في آخر الملف. AutoCAD بيرفض الملفات الناقصة النهاية.', { fix_ar: 'ضيف 0/EOF بعد آخر قسم.' });

    /* 3) الإصدار */
    if (st.version) add('header.version', SEV.pass, 'إصدار الملف', 'إصدار DXF: ' + st.version + (modern ? ' (R2000 أو أحدث).' : ' (قبل R2000).'));
    else add('header.version', SEV.warning, 'إصدار الملف مش مذكور', 'مفيش $ACADVER في الـ HEADER. القارئ مش هيعرف يتعامل مع الملف بأي إصدار.', { fix_ar: 'اكتب $ACADVER بالقيمة المناسبة (مثلاً AC1024).' });

    /* 4) الأقسام المطلوبة */
    var missing = [], secSeen = {};
    for (var s = 0; s < st.sections.length; s++) secSeen[st.sections[s]] = 1;
    for (var k = 0; k < SECTION_ORDER.length; k++) {
      var name = SECTION_ORDER[k];
      if (secSeen[name]) continue;
      if (name === 'OBJECTS' && !objModel) continue;
      if (!SECTION_REQUIRED[name]) continue;
      missing.push(name);
    }
    if (aborted) skipped('sections.required', 'الأقسام المطلوبة', 'مش اتنفّذ: بنية الملف مكسورة.');
    else if (!missing.length) add('sections.required', SEV.pass, 'الأقسام المطلوبة موجودة', 'الأقسام: ' + list(st.sections) + '.');
    else add('sections.required', SEV.error, 'أقسام ناقصة', 'ناقص: ' + list(missing) + '. الموجود: ' + list(st.sections) + '.', { fix_ar: 'اكتب القسم الناقص قبل الحفظ (كل قسم يبدأ بـ 0/SECTION و2/الاسم وينتهي بـ 0/ENDSEC).' });

    /* 5) ترتيب الأقسام */
    if (aborted) skipped('sections.order', 'ترتيب الأقسام', 'مش اتنفّذ: بنية الملف مكسورة.');
    else {
      var last = -1, bad = [];
      for (var q = 0; q < st.sections.length; q++) {
        var idx = SECTION_ORDER.indexOf(st.sections[q]);
        if (idx < 0) continue;
        if (idx < last) bad.push(st.sections[q]);
        last = Math.max(last, idx);
      }
      if (!bad.length) add('sections.order', SEV.pass, 'ترتيب الأقسام صح', 'الترتيب مطابق للمواصفة.');
      else add('sections.order', SEV.error, 'ترتيب الأقسام مقلوب', 'أقسام جاية في غير مكانها: ' + list(bad) + '. الترتيب الصح: ' + SECTION_ORDER.join(' ← ') + '.', { fix_ar: 'أعد ترتيب الأقسام.' });
    }

    /* 6) الجداول */
    if (aborted) skipped('tables.required', 'الجداول المطلوبة', 'مش اتنفّذ: بنية الملف مكسورة.');
    else if (!secSeen['TABLES']) skipped('tables.required', 'الجداول المطلوبة', 'مفيش قسم TABLES أصلاً (شوف بند الأقسام الناقصة).');
    else {
      var reqT = objModel ? TABLES_REQUIRED : TABLES_REQUIRED_R12;
      var missT = [];
      for (var m = 0; m < reqT.length; m++) if (!st.tables[reqT[m]]) missT.push(reqT[m]);
      if (!missT.length) add('tables.required', SEV.pass, 'الجداول المطلوبة موجودة', 'عدد الجداول: ' + Object.keys(st.tables).length + '.');
      else add('tables.required', SEV.error, 'جداول ناقصة', 'ناقص: ' + list(missT) + '.', { fix_ar: 'اكتب جدول فاضي بالاسم الناقص (0/TABLE ثم 2/الاسم ثم 0/ENDTAB).' });
    }

    /* 7) BLOCK_RECORD للمساحتين */
    if (!objModel) add('tables.block_record', SEV.pass, 'BLOCK_RECORD مش مطلوب', 'إصدار ' + verTxt + ' قبل R13 ومش بيستخدم جدول BLOCK_RECORD.');
    else if (!st.blockRecords['*MODEL_SPACE'] || !st.blockRecords['*PAPER_SPACE']) {
      var missB = [];
      if (!st.blockRecords['*MODEL_SPACE']) missB.push('*Model_Space');
      if (!st.blockRecords['*PAPER_SPACE']) missB.push('*Paper_Space');
      add('tables.block_record', SEV.error, 'BLOCK_RECORD ناقص', 'مفيش BLOCK_RECORD لـ: ' + list(missB) + '. من غيرهم مفيش مساحة رسم ولا مساحة طباعة.', { fix_ar: 'ضيف سجل BLOCK_RECORD لكل مساحة، وأشِر له من الـ BLOCK المقابل (كود 330).' });
    } else add('tables.block_record', SEV.pass, 'BLOCK_RECORD للمساحتين موجود', '*Model_Space و*Paper_Space موجودين.');

    /* 8) القاموس الجذري */
    if (!objModel) add('objects.root_dictionary', SEV.pass, 'القاموس الجذري مش مطلوب', 'إصدار ' + verTxt + ' قبل R13 ومفيش فيه OBJECTS.');
    else if (st.rootDictHandle) add('objects.root_dictionary', SEV.pass, 'القاموس الجذري موجود', 'DICTIONARY جذري بالـ handle ' + st.rootDictHandle + ' وفيه ' + (st.dicts[st.rootDictHandle] || []).length + ' مدخل.');
    else add('objects.root_dictionary', SEV.error, 'مفيش قاموس جذري', 'قسم OBJECTS مفيهوش DICTIONARY مالكه 0. من غيره الـ layouts والستايلات مش هتتربط.', { fix_ar: 'اكتب DICTIONARY بمالك 330/0 وفيه مدخل ACAD_LAYOUT.' });

    /* 9) قاموس ACAD_LAYOUT */
    var rootEntries = st.rootDictHandle ? (st.dicts[st.rootDictHandle] || []) : [];
    var acadLayoutTarget = null;
    for (var re = 0; re < rootEntries.length; re++) if (rootEntries[re].name.toUpperCase() === 'ACAD_LAYOUT') acadLayoutTarget = rootEntries[re].target;
    if (!modern) add('objects.acad_layout', SEV.pass, 'ACAD_LAYOUT مش مطلوب', 'إصدار ' + verTxt + ' قبل R2000.');
    else if (!acadLayoutTarget) add('objects.acad_layout', SEV.error, 'مفيش ACAD_LAYOUT', 'القاموس الجذري مفيهوش مدخل ACAD_LAYOUT. المساحات (layouts) مش هتظهر في AutoCAD.', { fix_ar: 'ضيف مدخل ACAD_LAYOUT في القاموس الجذري يشير لقاموس فرعي.' });
    else if (!st.dicts[acadLayoutTarget]) add('objects.acad_layout', SEV.error, 'ACAD_LAYOUT بيشير لمكانش موجود', 'المدخل ACAD_LAYOUT بيشير للـ handle ' + acadLayoutTarget + ' ومفيش DICTIONARY بالرقم ده.', { fix_ar: 'صحّح handle القاموس أو اكتب القاموس الناقص.' });
    else add('objects.acad_layout', SEV.pass, 'ACAD_LAYOUT موجود', 'قاموس ACAD_LAYOUT بالـ handle ' + acadLayoutTarget + ' وفيه ' + st.dicts[acadLayoutTarget].length + ' مساحة.');

    /* 10) كائنات LAYOUT */
    var layoutDict = acadLayoutTarget ? (st.dicts[acadLayoutTarget] || []) : [];
    var inDict = Object.create(null), layNames = [];
    for (var ld = 0; ld < layoutDict.length; ld++) inDict[layoutDict[ld].target] = layoutDict[ld].name;
    var unlisted = [], hasModel = false;
    for (var li = 0; li < st.layouts.length; li++) {
      var lay = st.layouts[li];
      if (lay.name) layNames.push(lay.name);
      if (lay.name && lay.name.toUpperCase() === 'MODEL') hasModel = true;
      if (modern && lay.handle && !inDict[lay.handle]) unlisted.push((lay.name || '(بدون اسم)') + ' ' + lay.handle);
    }
    if (!modern) add('objects.layouts', SEV.pass, 'LAYOUT مش مطلوب', 'إصدار ' + verTxt + ' قبل R2000.');
    else if (!st.layouts.length) add('objects.layouts', SEV.error, 'مفيش LAYOUT', 'قسم OBJECTS مفيهوش أي كائن LAYOUT، يعني مفيش مساحة رسم معرّفة.', { fix_ar: 'اكتب LAYOUT للموديل وكل مساحة طباعة، واربطهم بقاموس ACAD_LAYOUT.' });
    else if (unlisted.length) add('objects.layouts', SEV.warning, 'مساحات مش مربوطة بالق قاموس', 'LAYOUT موجود بس مش مسجّل في ACAD_LAYOUT: ' + list(unlisted) + '.', { fix_ar: 'ضيف مدخل بالاسم والـ handle في قاموس ACAD_LAYOUT.' });
    else if (!hasModel) add('objects.layouts', SEV.warning, 'مفيش مساحة Model', 'في ' + st.layouts.length + ' مساحة (' + list(layNames) + ') بس مفيش واحدة اسمها Model.', { fix_ar: 'اتأكد إن LAYOUT بتاع الموديل مكتوب باسم Model.' });
    else add('objects.layouts', SEV.pass, 'كائنات LAYOUT موجودة', 'عدد المساحات: ' + st.layouts.length + ' (' + list(layNames) + ').');

    /* 11) إعدادات الطباعة */
    if (!modern) add('objects.plotsettings', SEV.pass, 'PLOTSETTINGS مش مطلوب', 'إصدار ' + verTxt + ' قبل R2000.');
    else if (!st.layouts.length) skipped('objects.plotsettings', 'إعدادات الطباعة', 'مفيش LAYOUT أصلًا (شوف بند LAYOUT).');
    else {
      var noPlot = [], danglingPlot = [];
      for (var lp = 0; lp < st.layouts.length; lp++) {
        var L = st.layouts[lp];
        if (!L.plotSub) noPlot.push((L.name || '(بدون اسم)') + ' ' + (L.handle || '?'));
        if (L.plotRef && !st.plotSettings[L.plotRef]) danglingPlot.push((L.name || '?') + ' → ' + L.plotRef);
      }
      if (noPlot.length) add('objects.plotsettings', SEV.error, 'مساحة بدون إعدادات طباعة', 'LAYOUT من غير الجزء AcDbPlotSettings: ' + list(noPlot) + '. الطباعة هتطلع بمقاسات غلط.', { fix_ar: 'ضيف 100/AcDbPlotSettings وبعده مقاس الورق (كود 4) داخل كائن LAYOUT.' });
      else if (danglingPlot.length) add('objects.plotsettings', SEV.error, 'PLOTSETTINGS مش موجود', 'مساحات بتشير لإعدادات طباعة مش موجودة: ' + list(danglingPlot) + '.', { fix_ar: 'صحّح handle الإعدادات أو اكتب كائن PLOTSETTINGS الناقص.' });
      else add('objects.plotsettings', SEV.pass, 'إعدادات الطباعة سليمة', st.layouts.length + ' مساحة كلها فيها إعدادات طباعة.');
    }

    /* 12) كود المالك 330 */
    if (!objModel) add('entity.owner', SEV.pass, 'كود 330 مش مطلوب', 'إصدار ' + verTxt + ' قبل R13 ومش بيستخدم كود المالك.');
    else if (st.missingOwnerCount) add('entity.owner', SEV.error, 'كيانات بدون مالك', 'عدد ' + st.missingOwnerCount + ' كيان/كائن من غير كود 330. أمثلة: ' + list(st.missingOwner) + '.', { count: st.missingOwnerCount, handles: st.missingOwner, fix_ar: 'حدّد المالك من البلوك أو المساحة اللي الكيان جوّاها.' });
    else add('entity.owner', SEV.pass, 'كل كيان له مالك', 'كل الكيانات والكائنات فيها كود 330.');

    /* 13) وجود handle */
    if (!objModel) add('handles.present', SEV.pass, 'handle مش مطلوب', 'إصدار ' + verTxt + ' قبل R13 والـ handles اختيارية فيه.');
    else if (st.missingHandleCount) add('handles.present', SEV.error, 'كيانات بدون handle', 'عدد ' + st.missingHandleCount + ' سجل من غير كود 5 (أو 105 للـ DIMSTYLE). أمثلة: ' + list(st.missingHandle) + '.', { count: st.missingHandleCount, handles: st.missingHandle, fix_ar: 'ادي كل كيان handle جديد من $HANDSEED.' });
    else add('handles.present', SEV.pass, 'كل الكيانات لها handle', 'عدد الـ handles: ' + st.handleCount + '.');

    /* 14) تفرد الـ handles */
    if (st.dupCount) add('handles.unique', SEV.error, 'تكرار في الـ handles', 'عدد ' + st.dupCount + ' تكرار. أمثلة: ' + list(st.dupHandles) + '. التكرار بيخلّي AutoCAD يفتح الملف ناقص أو يرفضه.', { count: st.dupCount, handles: st.dupHandles, fix_ar: 'ادي كل سجل handle فريد.' });
    else add('handles.unique', SEV.pass, 'الـ handles فريدة', st.handleCount + ' handle كلهم مختلفين.');

    /* 15) HANDSEED */
    if (!objModel) add('handles.seed', SEV.pass, '$HANDSEED مش مطلوب', 'إصدار ' + verTxt + ' قبل R13.');
    else if (!st.handseed) add('handles.seed', SEV.warning, '$HANDSEED مش موجود', 'مفيش $HANDSEED في الـ HEADER. أول كيان جديد ممكن ياخد رقم مستخدم بالفعل.', { fix_ar: 'اكتب $HANDSEED بقيمة أكبر من آخر handle.' });
    else if (hexVal(st.handseed) <= st.maxHandle) add('handles.seed', SEV.error, '$HANDSEED أقل من آخر handle', '$HANDSEED = ' + st.handseed + ' وأعلى handle مستخدم = ' + st.maxHandle.toString(16).toUpperCase() + '. أي كيان جديد هيتصادم مع رقم موجود.', { fix_ar: 'خلّي $HANDSEED = أعلى handle + 1.' });
    else add('handles.seed', SEV.pass, '$HANDSEED سليم', '$HANDSEED = ' + st.handseed + ' وأعلى handle = ' + st.maxHandle.toString(16).toUpperCase() + '.');

    /* 16) الإحداثيات */
    if (st.badCoordCount) add('coords.finite', SEV.error, 'إحداثيات غير صالحة', 'عدد ' + st.badCoordCount + ' قيمة إحداثيات مش رقم (NaN أو لانهاية أو فراغ). أمثلة: ' + list(st.badCoord) + '. الكيان ده هيتشوّه أو يختفي.', { count: st.badCoordCount, handles: st.badCoord, fix_ar: 'استبعد الكيان أو استبدل القيمة بإحداثي صحيح قبل الحفظ.' });
    else add('coords.finite', SEV.pass, 'كل الإحداثيات أرقام صالحة', 'مفيش NaN ولا لانهاية.');

    /* 17) الحدود */
    if (!st.extOK) add('extents.outside', SEV.warning, 'حدود الرسم مش محسوبة', 'قيم $EXTMIN/$EXTMAX ناقصة أو مش متظبطة، فمش ممكن نتأكد إن كل الكيانات جوّه الحدود.', { fix_ar: 'احسب الحدود من أقل وأكبر إحداثي في الكيانات واكتبهم في $EXTMIN/$EXTMAX.' });
    else if (st.outsideCount) add('extents.outside', SEV.warning, 'كيانات خارج حدود الرسم', 'عدد ' + st.outsideCount + ' كيان بره $EXTMIN/$EXTMAX. أمثلة: ' + list(st.outside) + '.', { count: st.outsideCount, handles: st.outside, fix_ar: 'وسّع الحدود أو راجع إحداثيات الكيانات دي.' });
    else add('extents.outside', SEV.pass, 'كل الكيانات جوّه الحدود', 'الحدود: (' + st.extmin[0] + ', ' + st.extmin[1] + ') ← (' + st.extmax[0] + ', ' + st.extmax[1] + ').');

    /* 18) ستايل الأبعاد */
    var missStyle = [];
    for (var dk in st.dimRefs) if (!st.dimstyles[dk]) missStyle.push(st.dimRefs[dk]);
    if (!st.dimRefCount) add('dimstyle.exists', SEV.pass, 'مفيش أبعاد تحتاج ستايل', 'الملف مفيهوش DIMENSION بيرجع لستايل.');
    else if (missStyle.length) {
      var md = [];
      for (var ms = 0; ms < missStyle.length; ms++) md.push('"' + missStyle[ms].name + '" (' + missStyle[ms].count + ' بعد)');
      add('dimstyle.exists', SEV.error, 'ستايل أبعاد مش موجود', 'الأبعاد بتشير لستايل مش في جدول DIMSTYLE: ' + list(md) + '.', { count: missStyle.length, handles: missStyle[0].sample, fix_ar: 'ضيف الستايل في جدول DIMSTYLE أو غيّر اسم الستايل في الأبعاد لستايل موجود.' });
    } else add('dimstyle.exists', SEV.pass, 'ستايلات الأبعاد موجودة', st.dimRefCount + ' ستايل مستخدم وكلهم موجودين.');

    /* 19) البلوكات */
    var missBlk = [], missDimBlk = [];
    for (var bk in st.blockRefs) {
      var ref = st.blockRefs[bk];
      var key = ref.name.toUpperCase();
      if (st.blockDefs[key] || st.blockRecords[key]) continue;
      if (ref.dim) missDimBlk.push(ref); else missBlk.push(ref);
    }
    if (missBlk.length) {
      var mb = [];
      for (var b1 = 0; b1 < missBlk.length; b1++) mb.push('"' + missBlk[b1].name + '" (' + missBlk[b1].count + ' إشارة)');
      add('blockref.exists', SEV.error, 'بلوكات مستخدمة وغير معرّفة', 'INSERT بيشير لبلوكات مفيش لها تعريف في قسم BLOCKS: ' + list(mb) + '. الكيانات دي هتختفي من الرسم.', { count: missBlk.length, handles: missBlk[0].sample, fix_ar: 'اكتب تعريف البلوك الناقص في قسم BLOCKS أو احذف الكيانات اللي بتشير له.' });
    } else if (missDimBlk.length) {
      var mb2 = [];
      for (var b2 = 0; b2 < missDimBlk.length; b2++) mb2.push('"' + missDimBlk[b2].name + '" (' + missDimBlk[b2].count + ')');
      add('blockref.exists', SEV.warning, 'بلوك الأبعاد مش معرّف', 'أبعاد بتشير لبلوك رسم مش موجود: ' + list(mb2) + '.', { count: missDimBlk.length, handles: missDimBlk[0].sample, fix_ar: 'اكتب بلوك البعد أو خلي AutoCAD يولّده من جديد.' });
    } else add('blockref.exists', SEV.pass, 'كل البلوكات المستخدمة معرّفة', st.blockRefCount + ' بلوك مستخدم وكلهم لهم تعريف.');

    return out;
  }

  /* كل فحص: هل التطبيق يقدر يعمل إصلاح آلي ليه (زر «صلّح اللي ينفع»)؟ */
  var AUTO_FIXABLE = {
    'file.pairs': false, 'file.eof': false, 'header.version': true,
    'sections.required': true, 'sections.order': true, 'tables.required': true,
    'tables.block_record': true, 'objects.root_dictionary': true, 'objects.acad_layout': true,
    'objects.layouts': true, 'objects.plotsettings': true, 'entity.owner': true,
    'handles.present': true, 'handles.unique': true, 'handles.seed': true,
    'coords.finite': false, 'extents.outside': true, 'dimstyle.exists': true,
    'blockref.exists': false
  };

  /* ------------------------------------------------------------------
   * الواجهة العامة
   * ------------------------------------------------------------------ */
  function buildReport(st, opts, t0) {
    if (st.version) {
      var vm = /^AC(\d+)$/i.exec(st.version.trim());
      st.versionNum = vm ? parseInt(vm[1], 10) : 0;
    }
    checkExtents(st);
    var findings = runChecks(st, opts);
    for (var fi = 0; fi < findings.length; fi++) {
      if (findings[fi].autoFixable === undefined) findings[fi].autoFixable = AUTO_FIXABLE[findings[fi].id] === true;
    }
    var counts = { pass: 0, warning: 0, error: 0 };
    for (var i = 0; i < findings.length; i++) counts[findings[i].severity]++;
    var t1 = nowMs();
    return {
      api: API_VERSION,
      ok: counts.error === 0,
      aborted: !!st.pairsError || st.binary,
      version: st.version || '',
      counts: counts,
      findings: findings,
      stats: {
        bytes: st.bytes, mb: Math.round(st.bytes / 1048576 * 100) / 100,
        pairs: st.pairs, entities: st.entityCount, objects: st.objectCount,
        blocks: st.blockDefCount, layouts: st.layouts.length, handles: st.handleCount,
        ms: Math.round((t1 - t0) * 10) / 10
      }
    };
  }

  /* فحص فوري (متزامن). مناسب للملفات العادية (ميجا أو اتنين). */
  function check(text, opts) {
    if (typeof text !== 'string') throw new TypeError('dxfcheck: لازم نص DXF (string).');
    var t0 = nowMs();
    return buildReport(collect(text), opts || {}, t0);
  }

  /* فحص على مراحل: بيرجّع Promise وبيقطع الشغل كل ~sliceMs مللي
     عشان واجهة التطبيق تفضل مستجيبة وتقدر تعرض شريط تقدم.
     opts: { sliceMs = 12, onProgress(ratio) } */
  function checkAsync(text, opts) {
    opts = opts || {};
    if (typeof text !== 'string') return Promise.reject(new TypeError('dxfcheck: لازم نص DXF (string).'));
    var t0 = nowMs();
    var S = newScanState(text);
    var budget = opts.sliceMs > 0 ? opts.sliceMs : 12;
    var onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;
    return new Promise(function (resolve) {
      function tick() {
        var start = nowMs(), done = false;
        do { done = scanStep(S, 20000); } while (!done && nowMs() - start < budget);
        if (onProgress) onProgress(done ? 1 : Math.min(0.99, S.i / S.n));
        if (done) resolve(buildReport(S.st, opts, t0));
        else setTimeout(tick, 0);
      }
      setTimeout(tick, 0);
    });
  }

  /* سطر واحد يصلح لعرضه في شريط الحالة */
  function summarize(rep) {
    if (!rep) return '';
    if (rep.aborted) return 'الفحص اتوقف: الملف مش مقروء.';
    var c = rep.counts;
    if (c.error) return 'فيه ' + c.error + ' خطأ و' + c.warning + ' تحذير — راجعهم قبل الحفظ.';
    if (c.warning) return 'مفيش أخطاء، بس فيه ' + c.warning + ' تحذير.';
    return 'الفحص سليم: ' + c.pass + ' بند كلهم تمام.';
  }

  return {
    version: API_VERSION,
    check: check,
    checkAsync: checkAsync,
    summarize: summarize,
    check_ids: CHECK_IDS.slice(),
    /* للاختبارات: */
    _parseNum: parseNum,
    _normHandle: normHandle
  };
});
