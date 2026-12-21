/*
 * volume_calc.js — منطق «حساب الحجوم» (بدون واجهة، بدون اعتماديات)
 *
 * الصيغة لكل صف:  الفعلي = الكامل − المخصوم
 *   إضافة : كامل = (م × ع) × العدد      مخصوم = الخصم الداخلي × العدد
 *   خصم   : كامل = 0                      مخصوم = (م × ع − الخصم الداخلي) × العدد
 *   الفعلي = كامل − مخصوم  (سالب في صف الخصم)
 * أعمدة الصفوف تتجمع بالظبط في سطر الإجمالي: إجمالي الحجوم · إجمالي المخصوم · الفعلي النهائي.
 *
 * المخزّن: المدخلات فقط. حقل vol نسخة مخبأة لا تُقرأ عند الفتح (يُعاد حسابها).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VolCalc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var KIND_ADD = 'add', KIND_DED = 'ded';
  var MAX_COUNT = 9999;
  var DEC = 3;
  var FORMAT_VERSION = 2;

  // افتراض: أسماء الحقول في volRegs القديمة. عدّلها هنا فقط لو الأسماء الفعلية مختلفة.
  var FIELD_ALIASES = {
    no:     ['no', 'n', 'num', 'id'],
    polyId: ['polyId', 'plId', 'pid', 'handle'],
    pts:    ['pts', 'poly', 'coords', 'points'],
    h:      ['h', 'height'],
    ded:    ['ded', 'deduct', 'd', 'khasm']
  };

  /* ---------- تطبيع الأرقام ---------- */

  function normDigits(s) {
    return String(s)
      .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); });
  }

  // رقم عشري ≥ 0 أو null. يقبل ٢٫٥ و2,5 (فاصلة عشرية واحدة). يرفض السالب والنص.
  function parseNum(text) {
    if (text === null || text === undefined) return null;
    var s = normDigits(text).replace(/[\s\u00A0\u066C]/g, '').replace(/\u066B/g, '.');
    if (s === '') return null;
    if (s.indexOf('.') === -1) {
      var commas = s.match(/[,\u060C]/g);
      if (commas && commas.length === 1) s = s.replace(/[,\u060C]/, '.');
    }
    if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return null;
    var n = parseFloat(s);
    return isFinite(n) ? n : null;
  }

  // عدد صحيح 1..MAX_COUNT فقط، من غير أي فواصل (لأن 1,000 مبهمة).
  function parseCount(text) {
    if (text === null || text === undefined) return null;
    var s = normDigits(text).replace(/\s/g, '');
    if (!/^\d+$/.test(s)) return null;
    var n = parseInt(s, 10);
    return (n >= 1 && n <= MAX_COUNT) ? n : null;
  }

  /* ---------- الهندسة ---------- */

  function polygonArea(pts) {
    if (!pts || pts.length < 3) return 0;
    var sum = 0;
    for (var i = 0; i < pts.length; i++) {
      var a = pts[i], b = pts[(i + 1) % pts.length];
      var ax = Array.isArray(a) ? a[0] : a.x, ay = Array.isArray(a) ? a[1] : a.y;
      var bx = Array.isArray(b) ? b[0] : b.x, by = Array.isArray(b) ? b[1] : b.y;
      sum += ax * by - bx * ay;
    }
    return Math.abs(sum) / 2;
  }

  /* ---------- حساب صف وإجمالي ---------- */

  function calcRow(reg) {
    var area = polygonArea(reg.pts);
    var out = {
      no: reg.no, kind: reg.kind, area: area, h: reg.h, count: reg.count,
      ded: reg.ded, full: null, deducted: null, actual: null,
      complete: true, flags: []
    };
    if (reg.h === null || reg.h === undefined || !isFinite(reg.h)) {
      out.complete = false;
      out.flags.push('noHeight');
      return out;
    }
    var V = area * reg.h, D = reg.ded || 0, N = reg.count;
    if (D > V) out.flags.push('dedOverVol');
    if (reg.kind === KIND_DED) {
      out.full = 0;
      out.deducted = (V - D) * N;
    } else {
      out.full = V * N;
      out.deducted = D * N;
    }
    out.actual = out.full - out.deducted;
    return out;
  }

  function totals(regs) {
    var t = { full: 0, deducted: 0, actual: 0, incomplete: 0, overCount: 0, negative: false };
    regs.forEach(function (r) {
      var c = calcRow(r);
      if (!c.complete) { t.incomplete++; return; }
      if (c.flags.indexOf('dedOverVol') !== -1) t.overCount++;
      t.full += c.full; t.deducted += c.deducted; t.actual += c.actual;
    });
    t.negative = t.actual < -1e-9;
    return t;
  }

  function fmt(n) {
    if (n === null || n === undefined || !isFinite(n)) return '';
    var s = n.toFixed(DEC);
    return /^-0\.0+$/.test(s) ? s.slice(1) : s;
  }

  /* ---------- الحالة والتسجيل (غير متغيّرة في مكانها) ---------- */

  function emptyState() { return { regs: [], nextNo: 1 }; }

  function lastHeight(regs) {
    for (var i = regs.length - 1; i >= 0; i--) {
      if (regs[i].h !== null && regs[i].h !== undefined) return regs[i].h;
    }
    return null;
  }

  function clone(state) {
    return { nextNo: state.nextNo, regs: state.regs.map(function (r) { return Object.assign({}, r); }) };
  }

  // mode: 'add' | 'ded'. لا يكرر ولا يحوّل بصمت.
  function register(state, args) {
    var pts = args.pts, mode = args.mode === KIND_DED ? KIND_DED : KIND_ADD;
    if (polygonArea(pts) <= 0) return { action: 'error', code: 'zeroArea', state: state };
    if (args.polyId !== undefined && args.polyId !== null) {
      for (var i = 0; i < state.regs.length; i++) {
        var r = state.regs[i];
        if (r.polyId === args.polyId) {
          return { action: r.kind === mode ? 'exists' : 'convertAsk', no: r.no, from: r.kind, to: mode, state: state };
        }
      }
    }
    var s = clone(state);
    var reg = {
      no: s.nextNo, polyId: args.polyId === undefined ? null : args.polyId,
      pts: pts.map(function (p) { return Array.isArray(p) ? [p[0], p[1]] : [p.x, p.y]; }),
      kind: mode, h: lastHeight(s.regs), ded: 0, count: 1
    };
    s.regs.push(reg);
    s.nextNo++;
    return { action: mode === KIND_DED ? 'addedDed' : 'addedAdd', no: reg.no, state: s };
  }

  function indexOf(state, no) {
    for (var i = 0; i < state.regs.length; i++) if (state.regs[i].no === no) return i;
    return -1;
  }

  function convert(state, no, kind) {
    var i = indexOf(state, no);
    if (i < 0) return { ok: false, error: 'noRow', state: state };
    var s = clone(state);
    s.regs[i].kind = kind === KIND_DED ? KIND_DED : KIND_ADD;
    return { ok: true, state: s };
  }

  function remove(state, no) {
    var i = indexOf(state, no);
    if (i < 0) return { ok: false, error: 'noRow', state: state };
    var s = clone(state);
    s.regs.splice(i, 1);          // nextNo لا يتراجع: الأرقام لا تُعاد
    return { ok: true, state: s };
  }

  function setCount(state, no, text) {
    var n = parseCount(text), i = indexOf(state, no);
    if (i < 0) return { ok: false, error: 'noRow', state: state };
    if (n === null) return { ok: false, error: 'badCount', state: state };   // القيمة القديمة تبقى
    var s = clone(state); s.regs[i].count = n; return { ok: true, state: s };
  }

  function stepCount(state, no, delta) {
    var i = indexOf(state, no);
    if (i < 0) return { ok: false, error: 'noRow', state: state };
    var n = Math.min(MAX_COUNT, Math.max(1, state.regs[i].count + delta));
    var s = clone(state); s.regs[i].count = n; return { ok: true, state: s };
  }

  function setHeight(state, no, text) {
    var h = parseNum(text), i = indexOf(state, no);
    if (i < 0) return { ok: false, error: 'noRow', state: state };
    if (h === null || h <= 0) return { ok: false, error: 'badHeight', state: state };
    var s = clone(state); s.regs[i].h = h; return { ok: true, state: s };
  }

  function setInnerDed(state, no, text) {
    var i = indexOf(state, no);
    if (i < 0) return { ok: false, error: 'noRow', state: state };
    var d = (String(text).trim() === '') ? 0 : parseNum(text);
    if (d === null) return { ok: false, error: 'badDed', state: state };
    var s = clone(state); s.regs[i].ded = d; return { ok: true, state: s };
  }

  /* ---------- الحفظ والقراءة (مع ترحيل القديم) ---------- */

  function pick(raw, names) {
    for (var i = 0; i < names.length; i++) if (raw[names[i]] !== undefined) return raw[names[i]];
    return undefined;
  }

  function migrateReg(raw, fallbackNo) {
    var h = pick(raw, FIELD_ALIASES.h), ded = pick(raw, FIELD_ALIASES.ded);
    var no = pick(raw, FIELD_ALIASES.no);
    var cnt = parseCount(raw.count);
    var polyId = pick(raw, FIELD_ALIASES.polyId);
    return {
      no: no === undefined ? fallbackNo : no,
      polyId: polyId === undefined ? null : polyId,
      pts: pick(raw, FIELD_ALIASES.pts) || [],
      kind: raw.kind === KIND_DED ? KIND_DED : KIND_ADD,
      h: (h === undefined || h === null || !isFinite(h)) ? null : Number(h),
      ded: (ded === undefined || !isFinite(ded) || ded < 0) ? 0 : Number(ded),
      count: cnt === null ? 1 : cnt
    };
  }

  function serialize(state) {
    return {
      v: FORMAT_VERSION, nextNo: state.nextNo,
      regs: state.regs.map(function (r) {
        var c = calcRow(r);
        return {
          no: r.no, polyId: r.polyId, pts: r.pts, kind: r.kind,
          h: r.h, ded: r.ded, count: r.count,
          vol: c.complete ? c.actual : null     // نسخة مخبأة: لا تُقرأ عند الفتح
        };
      })
    };
  }

  function deserialize(data) {
    if (!data) return emptyState();
    var list = Array.isArray(data) ? data : (data.regs || []);
    var regs = list.map(function (raw, idx) { return migrateReg(raw, idx + 1); });
    var maxNo = regs.reduce(function (m, r) { return Math.max(m, r.no); }, 0);
    var next = (!Array.isArray(data) && data.nextNo > maxNo) ? data.nextNo : maxNo + 1;
    return { regs: regs, nextNo: next };
  }

  /* ---------- النصوص ---------- */

  var STR = {
    ar: {
      modeVol: 'حجوم', modeDed: 'خصومات', modeNow: 'الوضع الحالي: %1',
      colNo: '#', colKind: 'النوع', kindAdd: 'إضافة', kindDed: 'خصم',
      colArea: 'المساحة', colH: 'الارتفاع', colCount: 'العدد', colInDed: 'خصم داخلي (للواحد)',
      colFull: 'الحجم الكامل', colDeducted: 'المخصوم', colActual: 'الحجم الفعلي',
      totRow: 'الإجمالي', totFull: 'إجمالي الحجوم', totDed: 'إجمالي المخصوم', totActual: 'الحجم الفعلي النهائي',
      regAdd: 'تم تسجيل #%1 كإضافة - اتسجل المحيط، والعمق والارتفاع بيتكتبوا في جدول التكعيبات.', regDed: 'تم تسجيل #%1 كخصم - اتسجل المحيط، والعمق والارتفاع بيتكتبوا في جدول التكعيبات.',
      regExists: 'هذا المضلع مسجل بالفعل (#%1).',
      convAskToDed: 'المضلع #%1 مسجل كإضافة. تحويله إلى خصم؟',
      convAskToAdd: 'المضلع #%1 مسجل كخصم. تحويله إلى إضافة؟',
      convDoneDed: 'تم تحويل #%1 إلى خصم.', convDoneAdd: 'تم تحويل #%1 إلى إضافة.',
      errZeroArea: 'تعذّر تسجيل المضلع: مساحته صفر.',
      errBadCount: 'تعذّر قبول العدد: اكتب عددًا صحيحًا من 1 إلى %1.',
      errBadHeight: 'تعذّر قبول الارتفاع: اكتب رقمًا أكبر من صفر.',
      errBadDed: 'تعذّر قبول الخصم: اكتب رقمًا لا يقل عن صفر.',
      needHeight: 'اكتب الارتفاع أولًا.',
      incomplete: 'بنود غير مكتملة لا تدخل في الإجمالي: %1',
      dedOver: 'الخصم أكبر من الحجم في #%1.',
      negTotal: 'الحجم الفعلي النهائي سالب: راجع الخصومات.',
      formulaNote: 'الحجم الفعلي = (المساحة × الارتفاع − الخصم الداخلي) × العدد. الخصم الداخلي يُحسب لكل نسخة. صف الخصم يُطرح كاملًا من الإجمالي.',
      csvSaved: 'تم حفظ الملف: %1'
    },
    en: {
      modeVol: 'Volumes', modeDed: 'Deductions', modeNow: 'Current mode: %1',
      colNo: '#', colKind: 'Type', kindAdd: 'Add', kindDed: 'Deduct',
      colArea: 'Area', colH: 'Height', colCount: 'Count', colInDed: 'Inner deduction (each)',
      colFull: 'Full volume', colDeducted: 'Deducted', colActual: 'Net volume',
      totRow: 'Total', totFull: 'Total volumes', totDed: 'Total deducted', totActual: 'Final net volume',
      regAdd: 'Registered #%1 as an addition - the outline is recorded; the depth and height are entered in the volumes table.', regDed: 'Registered #%1 as a deduction - the outline is recorded; the depth and height are entered in the volumes table.',
      regExists: 'This polygon is already registered (#%1).',
      convAskToDed: 'Polygon #%1 is an addition. Convert to deduction?',
      convAskToAdd: 'Polygon #%1 is a deduction. Convert to addition?',
      convDoneDed: 'Converted #%1 to deduction.', convDoneAdd: 'Converted #%1 to addition.',
      errZeroArea: 'Cannot register polygon: area is zero.',
      errBadCount: 'Invalid count: enter a whole number from 1 to %1.',
      errBadHeight: 'Invalid height: enter a number greater than zero.',
      errBadDed: 'Invalid deduction: enter a number, zero or more.',
      needHeight: 'Enter the height first.',
      incomplete: 'Incomplete items excluded from the total: %1',
      dedOver: 'Deduction exceeds volume in #%1.',
      negTotal: 'Final net volume is negative: check the deductions.',
      formulaNote: 'Net volume = (area × height − inner deduction) × count. The inner deduction applies to each copy. A deduction row is subtracted in full from the total.',
      csvSaved: 'File saved: %1'
    },
    fr: {
      modeVol: 'Volumes', modeDed: 'Déductions', modeNow: 'Mode actuel : %1',
      colNo: 'N°', colKind: 'Type', kindAdd: 'Ajout', kindDed: 'Déduction',
      colArea: 'Surface', colH: 'Hauteur', colCount: 'Quantité', colInDed: 'Déduction interne (unité)',
      colFull: 'Volume brut', colDeducted: 'Déduit', colActual: 'Volume net',
      totRow: 'Total', totFull: 'Total des volumes', totDed: 'Total déduit', totActual: 'Volume net final',
      regAdd: '#%1 enregistré comme ajout.', regDed: '#%1 enregistré comme déduction.',
      regExists: 'Ce polygone est déjà enregistré (#%1).',
      convAskToDed: 'Le polygone #%1 est un ajout. Le convertir en déduction ?',
      convAskToAdd: 'Le polygone #%1 est une déduction. Le convertir en ajout ?',
      convDoneDed: '#%1 converti en déduction.', convDoneAdd: '#%1 converti en ajout.',
      errZeroArea: 'Enregistrement impossible : la surface est nulle.',
      errBadCount: 'Quantité invalide : saisissez un entier de 1 à %1.',
      errBadHeight: 'Hauteur invalide : saisissez un nombre supérieur à zéro.',
      errBadDed: 'Déduction invalide : saisissez un nombre supérieur ou égal à zéro.',
      needHeight: 'Saisissez d’abord la hauteur.',
      incomplete: 'Éléments incomplets exclus du total : %1',
      dedOver: 'La déduction dépasse le volume en #%1.',
      negTotal: 'Le volume net final est négatif : vérifiez les déductions.',
      formulaNote: 'Volume net = (surface × hauteur − déduction interne) × quantité. La déduction interne s’applique à chaque copie. Une ligne de déduction est soustraite en entier du total.',
      csvSaved: 'Fichier enregistré : %1'
    }
  };

  function t(lang, key) {
    var s = (STR[lang] || STR.ar)[key];
    if (s === undefined) s = STR.ar[key];
    for (var i = 2; i < arguments.length; i++) s = s.replace('%' + (i - 1), arguments[i]);
    return s;
  }

  /* ---------- CSV ---------- */

  function q(v) {
    var s = String(v);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  // UTF-8 مع BOM (ليفتح العربي صح في Excel). أرقام لاتينية ونقطة عشرية دائمًا.
  function toCSV(state, lang) {
    var L = function (k) { return t(lang, k); };
    var lines = [];
    lines.push([L('colNo'), L('colKind'), L('colArea'), L('colH'), L('colCount'),
                L('colInDed'), L('colFull'), L('colDeducted'), L('colActual')].map(q).join(','));
    state.regs.forEach(function (r) {
      var c = calcRow(r);
      lines.push([
        r.no, r.kind === KIND_DED ? L('kindDed') : L('kindAdd'),
        fmt(c.area), r.h === null ? '' : fmt(r.h), r.count, fmt(r.ded || 0),
        fmt(c.full), fmt(c.deducted), fmt(c.actual)
      ].map(q).join(','));
    });
    var tt = totals(state.regs);
    lines.push(['', L('totRow'), '', '', '', '', fmt(tt.full), fmt(tt.deducted), fmt(tt.actual)].map(q).join(','));
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  return {
    KIND_ADD: KIND_ADD, KIND_DED: KIND_DED, MAX_COUNT: MAX_COUNT, FIELD_ALIASES: FIELD_ALIASES,
    parseNum: parseNum, parseCount: parseCount, polygonArea: polygonArea,
    calcRow: calcRow, totals: totals, fmt: fmt,
    emptyState: emptyState, register: register, convert: convert, remove: remove,
    setCount: setCount, stepCount: stepCount, setHeight: setHeight, setInnerDed: setInnerDed,
    serialize: serialize, deserialize: deserialize, toCSV: toCSV,
    STR: STR, t: t
  };
});
