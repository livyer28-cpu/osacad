const assert = require('assert');
const V = require("./volcalc.js");
let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok -', name); };
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' != ' + b);
const sq = (s) => [[0, 0], [s, 0], [s, s], [0, s]];

function build(specs) {
  let st = V.emptyState();
  specs.forEach((p, i) => {
    st = V.register(st, { polyId: 'P' + i, pts: p.pts, mode: p.mode }).state;
    const no = st.regs[st.regs.length - 1].no;
    if (p.h !== undefined) st = V.setHeight(st, no, String(p.h)).state;
    if (p.ded !== undefined) st = V.setInnerDed(st, no, String(p.ded)).state;
    if (p.count !== undefined) st = V.setCount(st, no, String(p.count)).state;
  });
  return st;
}

test('الصيغة (الحجم − الخصم) × العدد وليس الحجم × العدد − الخصم', () => {
  // مساحة 2×3 → لنفترض مستطيل 2×1=2، ارتفاع 3 → V=6، خصم 1، عدد 4
  const st = build([{ pts: [[0, 0], [2, 0], [2, 1], [0, 1]], mode: 'add', h: 3, ded: 1, count: 4 }]);
  const c = V.calcRow(st.regs[0]);
  close(c.full, 24); close(c.deducted, 4); close(c.actual, 20);   // وليس 23
});

test('صف الخصم: كامل 0، مخصوم = حجمه، فعلي سالب', () => {
  const st = build([{ pts: sq(1), mode: 'ded', h: 2 }]);
  const c = V.calcRow(st.regs[0]);
  close(c.full, 0); close(c.deducted, 2); close(c.actual, -2);
});

test('الإجمالي: أعمدة الصفوف تتجمع في الأعمدة الثلاثة وفعلي = كامل − مخصوم', () => {
  const st = build([
    { pts: [[0, 0], [2, 0], [2, 1], [0, 1]], mode: 'add', h: 3, ded: 1, count: 4 },
    { pts: sq(1), mode: 'ded', h: 2 }
  ]);
  const t = V.totals(st.regs);
  close(t.full, 24); close(t.deducted, 4 + 2); close(t.actual, 18);
  close(t.actual, t.full - t.deducted);
});

test('ملف قديم: عدد 1 ونوع إضافة، والنتيجة تساوي الحساب القديم (م × ع − خصم)', () => {
  const st = V.deserialize([{ n: 1, poly: [[0, 0], [2, 0], [2, 2], [0, 2]], h: 3, d: 1.5 }]);
  const c = V.calcRow(st.regs[0]);
  assert.strictEqual(st.regs[0].kind, 'add'); assert.strictEqual(st.regs[0].count, 1);
  close(c.actual, 4 * 3 - 1.5);
});

test('أرقام عربية وفواصل', () => {
  assert.strictEqual(V.parseNum('٢٫٥'), 2.5);
  assert.strictEqual(V.parseNum('2,5'), 2.5);
  assert.strictEqual(V.parseNum('۳'), 3);
  assert.strictEqual(V.parseNum('-1'), null);
  assert.strictEqual(V.parseNum('abc'), null);
  assert.strictEqual(V.parseNum(''), null);
  assert.strictEqual(V.parseCount('٣'), 3);
  assert.strictEqual(V.parseCount('1,000'), null);    // مبهمة: ترفض
  assert.strictEqual(V.parseCount('2.5'), null);
  assert.strictEqual(V.parseCount('0'), null);
  assert.strictEqual(V.parseCount('10000'), null);
  assert.strictEqual(V.parseCount(''), null);
});

test('العدد: كيبورد خاطئ يبقي القيمة القديمة، وزر − لا ينزل تحت 1', () => {
  let st = build([{ pts: sq(1), mode: 'add', h: 1, count: 4 }]);
  const bad = V.setCount(st, 1, 'x');
  assert.strictEqual(bad.ok, false); assert.strictEqual(bad.state.regs[0].count, 4);
  st = V.stepCount(st, 1, +1).state; assert.strictEqual(st.regs[0].count, 5);
  st = V.setCount(st, 1, '1').state; st = V.stepCount(st, 1, -1).state;
  assert.strictEqual(st.regs[0].count, 1);
});

test('الارتفاع الناقص: صف غير مكتمل خارج الإجمالي ومعلَّم', () => {
  let st = V.register(V.emptyState(), { polyId: 'A', pts: sq(2), mode: 'add' }).state;
  const c = V.calcRow(st.regs[0]);
  assert.strictEqual(c.complete, false); assert.ok(c.flags.includes('noHeight'));
  const t = V.totals(st.regs);
  assert.strictEqual(t.incomplete, 1); close(t.actual, 0);
});

test('ارتفاع الصف الجديد يُنسخ من السابق', () => {
  let st = build([{ pts: sq(1), mode: 'add', h: 2.8 }]);
  st = V.register(st, { polyId: 'B', pts: sq(1), mode: 'ded' }).state;
  assert.strictEqual(st.regs[1].h, 2.8);
});

test('خصم أكبر من الحجم يُعلَّم ولا يُقصّ، والإجمالي السالب يُعلَّم', () => {
  const st = build([{ pts: sq(1), mode: 'add', h: 1, ded: 5 }]);
  const c = V.calcRow(st.regs[0]);
  assert.ok(c.flags.includes('dedOverVol')); close(c.actual, -4);
  assert.strictEqual(V.totals(st.regs).negative, true);
});

test('تسجيل مضلع: تكرار، تحويل يسأل ولا يحدث بصمت، مساحة صفر', () => {
  let st = V.register(V.emptyState(), { polyId: 'A', pts: sq(1), mode: 'add' }).state;
  const same = V.register(st, { polyId: 'A', pts: sq(1), mode: 'add' });
  assert.strictEqual(same.action, 'exists'); assert.strictEqual(same.state.regs.length, 1);
  const other = V.register(st, { polyId: 'A', pts: sq(1), mode: 'ded' });
  assert.strictEqual(other.action, 'convertAsk'); assert.strictEqual(other.state.regs[0].kind, 'add');
  const flat = V.register(st, { polyId: 'Z', pts: [[0, 0], [1, 0], [2, 0]], mode: 'add' });
  assert.strictEqual(flat.action, 'error');
  st = V.convert(st, 1, 'ded').state; assert.strictEqual(st.regs[0].kind, 'ded');
});

test('الأرقام لا تُعاد بعد الحذف', () => {
  let st = build([{ pts: sq(1), mode: 'add', h: 1 }, { pts: sq(2), mode: 'add', h: 1 }]);
  st = V.remove(st, 2).state;
  st = V.register(st, { polyId: 'N', pts: sq(3), mode: 'add' }).state;
  assert.strictEqual(st.regs[st.regs.length - 1].no, 3);
});

test('حفظ وإعادة فتح: العدد والخصم والنوع والارتفاع باقية، و vol المخبأ لا يُصدَّق', () => {
  const st = build([
    { pts: [[0, 0], [2, 0], [2, 1], [0, 1]], mode: 'add', h: 3, ded: 1, count: 4 },
    { pts: sq(1), mode: 'ded', h: 2 }
  ]);
  const json = JSON.parse(JSON.stringify(V.serialize(st)));
  assert.strictEqual(json.v, 2); close(json.regs[0].vol, 20);
  json.regs[0].vol = 999;                                  // تلاعب
  const back = V.deserialize(json);
  assert.deepStrictEqual(back.regs.map(r => [r.kind, r.count, r.ded, r.h]),
                         [['add', 4, 1, 3], ['ded', 1, 0, 2]]);
  close(V.totals(back.regs).actual, 18);
});

test('CSV: BOM، أرقام لاتينية بنقطة، سطر إجمالي بالأعمدة الثلاثة', () => {
  const st = build([
    { pts: [[0, 0], [2, 0], [2, 1], [0, 1]], mode: 'add', h: 3, ded: 1, count: 4 },
    { pts: sq(1), mode: 'ded', h: 2 }
  ]);
  const csv = V.toCSV(st, 'ar');
  assert.ok(csv.startsWith('\uFEFF'));
  const lines = csv.trim().split('\r\n');
  assert.strictEqual(lines.length, 4);                       // رأس + صفّان + إجمالي
  assert.ok(lines[1].includes('إضافة') && lines[2].includes('خصم'));
  assert.strictEqual(lines[3], ',الإجمالي,,,,,24.000,6.000,18.000');
  assert.ok(!/[\u0660-\u0669]/.test(csv));
  assert.strictEqual(lines[0].split(',').length, 9);
});

test('النصوص: كل مفاتيح en وfr موجودة كما في ar، والعلامات %1 محفوظة', () => {
  const ar = Object.keys(V.STR.ar);
  ['en', 'fr'].forEach(l => {
    assert.deepStrictEqual(Object.keys(V.STR[l]).sort(), ar.slice().sort(), l);
    ar.forEach(k => {
      const a = (V.STR.ar[k].match(/%\d/g) || []).sort().join();
      const b = (V.STR[l][k].match(/%\d/g) || []).sort().join();
      assert.strictEqual(b, a, l + ':' + k);
    });
  });
  assert.strictEqual(V.t('ar', 'regDed', 3), 'تم تسجيل #3 كخصم.');
});

console.log('\n' + n + ' tests passed');
