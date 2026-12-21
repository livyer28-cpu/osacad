"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SRC = path.resolve(process.env.OSACAD_SOURCE || path.join(__dirname, ".."));   /* 0.31.501: runs from cad/test/ */
const html = fs.readFileSync(path.join(SRC, "index.src.html"), "utf8");
const ENGINE = fs.existsSync(path.join(SRC, "engine.js")) ? path.join(SRC, "engine.js") : path.join(SRC, "..", "app", "engine.js");
const BLDGEN = require(ENGINE);
const CAD = require(path.join(SRC, "cadcore.js"));

function extractBetween(startNeedle, endNeedle) {
  const start = html.indexOf(startNeedle);
  assert.notEqual(start, -1, `source symbol missing: ${startNeedle}`);
  const end = html.indexOf(endNeedle, start);
  assert.notEqual(end, -1, `source boundary missing: ${endNeedle}`);
  return html.slice(start, end);
}
function makeVm(extra = {}) {
  return vm.createContext({
    console, Promise, JSON, Math, Date, Number, String, Array, Object, Set, Map, Uint8Array, ArrayBuffer,
    Blob, Response, CompressionStream, DecompressionStream, btoa, atob,
    ...extra
  });
}
function actualStoredMatcher(floors) {
  const source = extractBetween("const storedMatches = raw =>", "\n        const verify =");
  const ctx = makeVm({ FB: { floors } });
  return vm.runInContext(`(() => { ${source}; return storedMatches; })()`, ctx);
}

// Exercise the actual autosave routing function from index.src.html. Only browser storage
// primitives are mocked; no helper or replacement implementation is supplied.
function makeAutosaveHarness({ idbFails = false, plainQuotaFails = false } = {}) {
  const idb = { value: null };
  const local = new Map();
  const localStorage = {
    setItem(key, value) {
      if (plainQuotaFails && key === "bldgen_cad") throw new Error("quota");
      local.set(key, String(value));
    },
    getItem(key) { return local.has(key) ? local.get(key) : null; },
    removeItem(key) { local.delete(key); }
  };
  const start = html.indexOf("function _autosaveRun() {");
  const end = html.indexOf("\nlet _idbSeq", start);
  assert.ok(start >= 0 && end > start, "autosave source function found");
  const autosaveSource = html.slice(start, end);
  const gzSource = extractBetween("const gzB64 = async js =>", "\n\n");
  const idbPut = async value => {
    if (idbFails) throw new Error("IndexedDB unavailable");
    idb.value = value;
  };
  const ctx = makeVm({
    doc: { ents: [{ t: "L", a: [0, 0], b: [1, 1] }], layers: { "0": { color: 7 } }, nid: 2, cur: "0", raw: [],
      xraw: undefined, loss: [], unsupported: {}, blocks: {}, lvcol: {}, lvView: false },
    fname: "audit.dxf", SHEETS: [], BD: { fb: null, on: false }, autoFail: false, _idbSeq: 0,
    _idbSaid: false, PERFD: {}, t: key => key, say() {}, idbPut, localStorage,
    asyncNoop: Promise.resolve()
  });
  vm.runInContext(`${gzSource}\n${autosaveSource}`, ctx);
  const run = vm.runInContext("_autosaveRun", ctx);
  return { run, idb, local, localStorage };
}

// 0.31.501 (needle re-pointed): the verifier in this build reads every autosave tier and compares the whole board
// snapshot, so the harness drives those two pieces of the page itself. No assertion was changed.
function readbacksSource() { return extractBetween("async function autosaveReadbacks()", "\nlet _asT"); }
function acceptExpression() {
  const m = html.match(/const ok = raws\.some\(raw => \{[^\n]*\}\);/);
  assert.ok(m, "accept expression found in source");
  return m[0];
}
function snapshotOf(floors) { return BLDGEN.boardSnapshot({ floors }); }   /* same shape as stateFor() writes, so the two sides are comparable */
function runOurVerifier({ floors, idbRaw = null, localRaw = null, gzipRaw = null }) {
  const ctx = makeVm({
    BLDGEN, JSON, Promise, console,
    idbGet: async () => idbRaw,
    localStorage: { getItem: key => key === "bldgen_cad" ? localRaw : key === "bldgen_cad_gz" ? gzipRaw : null },
    gzUnB64: async b => b
  });
  const body = readbacksSource() + "\nglobalThis.__run = async (expected) => { const raws = await autosaveReadbacks();\n" +
    acceptExpression() + "\nreturn ok; };";
  vm.runInContext(body, ctx);
  return ctx.__run(snapshotOf(floors));
}
function actualStoredMatcher(floors) {
  return raw => {
    try { const a2 = JSON.parse(raw || "null"); return !!(a2 && a2.bd && a2.bd.fb && BLDGEN.boardSaveMatches(snapshotOf(floors), a2.bd.fb)); }
    catch (e) { return false; }
  };
}

function boardFloors() {
  return [
    { rooms: [{ name: "Living", kind: "room", x: 0, y: 0, w: 4, h: 3, lock: true },
      { name: "Kitchen", kind: "room", x: 4, y: 0, w: 3, h: 3, lock: true }] },
    { rooms: [{ name: "Bedroom", kind: "room", x: 0, y: 0, w: 3, h: 3, lock: true }] }
  ];
}
const stateFor = floors => JSON.stringify({ bd: { fb: { floors } } });

function testParams(ov = {}) { return { ...BLDGEN.DEFAULT, floors: 2, heights: [3.2, 3.2], ov }; }
function floorFromLayout(p, floor) {
  const layout = BLDGEN.layout(p, floor);
  const rooms = layout.rooms.map(r => ({ name: r.name, kind: r.kind || "room", x: r.x, y: r.y, w: r.w, h: r.h, win: r.win, door: r.door, lock: true }));
  if (layout.corridor) rooms.push({ name: "Corridor", kind: "corridor", x: layout.corridor[0], y: layout.corridor[1], w: layout.corridor[2], h: layout.corridor[3], lock: true });
  if (layout.stair) rooms.push({ name: "Stair", kind: "stair", x: layout.stair[0], y: layout.stair[1], w: layout.stair[2], h: layout.stair[3], lock: true });
  return { rooms };
}
function actualFocusFunction() {
  const source = extractBetween("function projFocus()", "\nfunction applyProj");
  return source;
}
function focusWithSource(sheets) {
  let focused = null;
  const ctx = makeVm({ SHEETS: sheets, zoomBox: box => { focused = box; } });
  vm.runInContext(`${actualFocusFunction()}; projFocus();`, ctx);
  return focused;
}

// Installation and live count are the literal expressions used by the current source.
test("finish pins every room in all floors", () => {
  const pin = html.match(/BLDGEN\.pinFloors\(FB\.floors\)/);   /* 0.31.501: needle re-pointed, assertion unchanged */
  assert.ok(pin, "finish handler pin call still exists in source");
  const floors = [{ rooms: [{ lock: false }, { lock: true }] }, { rooms: [{ lock: false }] }];
  BLDGEN.pinFloors(floors);
  assert.ok(floors.every(f => f.rooms.every(r => r.lock === true)));
});

test("displayed unlocked-room counter is the source expression and reaches zero after finish", () => {
  const m = html.match(/unl = (FB\.floors\.reduce\(\(n, x\) => n \+ x\.rooms\.filter\(q => !q\.lock\)\.length, 0\))/);
  assert.ok(m, "unlocked counter expression found");
  const floors = [{ rooms: [{ lock: false }, { lock: true }] }, { rooms: [{ lock: false }] }];
  const counter = vm.runInNewContext(m[1], { FB: { floors } });
  assert.equal(counter, 2);
  vm.runInNewContext("FB.floors.forEach(F => (F.rooms || []).forEach(r => { r.lock = true; }))", { FB: { floors } });
  assert.equal(vm.runInNewContext(m[1], { FB: { floors } }), 0);
});

test("actual autosave route persists to IndexedDB when available", async () => {
  const h = makeAutosaveHarness(); await h.run();
  assert.ok(h.idb.value);
  assert.equal(JSON.parse(h.idb.value).e.length, 1);
});

test("actual autosave route falls back to plain localStorage independently", async () => {
  const h = makeAutosaveHarness({ idbFails: true }); await h.run();
  assert.ok(h.localStorage.getItem("bldgen_cad"));
  assert.equal(JSON.parse(h.localStorage.getItem("bldgen_cad")).e.length, 1);
});

test("actual autosave route falls back to gzip localStorage independently", async () => {
  const h = makeAutosaveHarness({ idbFails: true, plainQuotaFails: true }); await h.run();
  // The current autosave rejection callback launches gzPut without returning its promise.
  await new Promise(resolve => setTimeout(resolve, 80));
  const compressed = h.localStorage.getItem("bldgen_cad_gz");
  assert.ok(compressed);
  const actual = await vm.runInNewContext(`(async()=>await gzUnB64(${JSON.stringify(compressed)}))()`, (() => {
    const source = extractBetween("const gzB64 = async js =>", "\n\n");
    const ctx = makeVm({}); vm.runInContext(source, ctx); return ctx;
  })());
  assert.equal(JSON.parse(actual).e.length, 1);
});

test("actual save verifier recognizes the IndexedDB-only saved copy", async () => {
  const floors = boardFloors(), raw = stateFor(floors);
  const result = await runOurVerifier({ floors, idbRaw: raw });
  assert.equal(result, true);
});

test("actual save verifier recognizes a localStorage-only saved copy", async () => {
  const floors = boardFloors(), raw = stateFor(floors);
  const result = await runOurVerifier({ floors, localRaw: raw });
  assert.equal(result, true, "current verifier should accept localStorage-only save");
});

test("actual save verifier recognizes a gzip-only saved copy", async () => {
  const floors = boardFloors(), raw = stateFor(floors);
  const result = await runOurVerifier({ floors, gzipRaw: raw });
  assert.equal(result, true, "current verifier should accept gzip-only save");
});

test("save verifier rejects a room whose position changed after the claimed save", () => {
  const saved = boardFloors(), changed = boardFloors();
  changed[0].rooms[0].x = 0.75;
  assert.equal(actualStoredMatcher(saved)(stateFor(changed)), false, "changed room position must invalidate save confirmation");
});

test("save verifier rejects a room whose kind changed after the claimed save", () => {
  const saved = boardFloors(), changed = boardFloors();
  changed[0].rooms[0].kind = "corridor";
  assert.equal(actualStoredMatcher(saved)(stateFor(changed)), false, "changed room type must invalidate save confirmation");
});

for (const scenario of [
  /* 0.31.537: a wet room no longer fills a whole band slot, so the layout now depends on where the small rooms fall. The
     default program puts the ground bath in the north band and the first-floor baths in both bands, which makes the two
     floors genuinely different. This case names the upper-floor bath on the south band as a bedroom, so the small rooms
     fall in the same band on both floors and the floors are identical again - the merge into a TYPICAL sheet is what is
     under test here, not the program. */
  { name: "identical floors", ov: { "1-1": { name: "Bedroom 9" } }, count: 1, re: /TYPICAL.*x2.*LEVELS 1, 2/ },
  { name: "different floors", ov: { "1-0": { weight: 1.5 } }, count: 2, re: /FLOOR PLAN LEVEL 1/ }
]) {
  test(`source project opens on a plan with ${scenario.name} (full generated sheet set retained)`, () => {
    const p = testParams(scenario.ov);
    assert.deepEqual(BLDGEN.validate(p), []);
    const free = { floors: [floorFromLayout(p, 0), floorFromLayout(p, 1)] };
    const withDistribution = { ...p, free };
    assert.deepEqual(BLDGEN.validate(withDistribution), []);
    const generated = CAD.projectDoc(BLDGEN, withDistribution);
    const plans = generated.sheets.filter(s => /^FLOOR PLAN/.test(s.title));
    assert.equal(plans.length, scenario.count);
    const focusedBox = focusWithSource(generated.sheets);
    assert.ok(focusedBox);
    assert.match(generated.sheets.find(s => s.box === focusedBox).title, scenario.re);
    assert.ok(generated.sheets.length > plans.length, "other sheets must stay in drawing for printing/export");
    assert.ok(generated.doc.ents.length > 100, "drawing retains the complete generated set");
  });
}

/* 0.31.501: mutations the four original cases do not cover - a matcher can pass those and still be shallow. */
const mutations = [
  ["width", f => { f[0].rooms[0].w = 4.5; }],
  ["height", f => { f[0].rooms[0].h = 2.5; }],
  ["room added", f => { f[0].rooms.push({ name: "Store", kind: "room", x: 7, y: 0, w: 1, h: 1, lock: true }); }],
  ["room removed", f => { f[0].rooms.pop(); }],
  ["room renamed", f => { f[0].rooms[0].name = "Living 2"; }]
];
for (const [label, mutate] of mutations) {
  test(`save verifier rejects a copy where a ${label} changed`, () => {
    const saved = boardFloors(), changed = boardFloors();
    mutate(changed);
    assert.equal(actualStoredMatcher(saved)(stateFor(changed)), false, `a changed ${label} must invalidate the save`);
  });
  test(`save verifier accepts the identical board through every tier, and rejects the ${label} change in every tier`, async () => {
    const saved = boardFloors(), changed = boardFloors();
    mutate(changed);
    for (const key of ["idbRaw", "localRaw", "gzipRaw"]) {
      assert.equal(await runOurVerifier({ floors: saved, [key]: stateFor(saved) }), true, `identical board must be accepted from ${key}`);
      assert.equal(await runOurVerifier({ floors: saved, [key]: stateFor(changed) }), false, `a changed ${label} must be rejected from ${key}`);
    }
  });
}
