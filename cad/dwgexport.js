// DWG export preparation and verification (pure, no native code). The DXF save path in cadcore.js is NOT changed.
// A DWG written by the converter from the plain OSACAD DXF is invalid (no BLOCK_RECORD table, no BLOCKS section, no class list),
// so this builds a DXF with that scaffold for the converter, and verifies what comes back before any file is offered.
// Output is a conversion of the OSACAD model. It is not an edit or save of an original DWG.
const DWGEXPORT = (function () {
const getC = () => (typeof CAD !== "undefined" ? CAD : require("./cadcore.js")); const C = new Proxy({}, { get: (t, k) => getC()[k] });
const SUPPORTED = ["LINE", "CIRCLE", "ARC", "PLINE", "TEXT", "ELLIPSE", "INSERT"]; // only these were value-checked through the converter (INSERT: only of a block this drawing defines)
const g = (...a) => a.join("\n") + "\n";
// A drawing with user blocks: the model's DXF already has BLOCK_RECORD and BLOCKS. The converter needs the model and paper space records under the handles 1F and 1E,
// every entity inside a block to name its block record as owner (group 330), and a class list. Nothing else is added or changed.
function blockScaffold(nl, cl) {
  const L = nl.split("\n"); if (L[L.length - 1] === "") L.pop(); if (L.length % 2) throw new Error("DWG export: unexpected DXF layout, not converted");
  const P = []; for (let i = 0; i < L.length; i += 2) P.push([L[i].trim(), L[i + 1]]);
  let ms = null, ps = null; for (let i = 0; i + 4 < P.length; i++) if (P[i][0] === "0" && P[i][1] === "BLOCK_RECORD") { const h = P[i + 1][0] === "5" ? P[i + 1][1].trim() : null; for (let k = i + 1; k < i + 8 && k < P.length; k++) if (P[k][0] === "2") { if (P[k][1] === "*Model_Space") ms = h; if (P[k][1] === "*Paper_Space") ps = h; break; } }
  if (!ms || !ps || ["1F", "1E"].some(h => P.some(q => q[0] === "5" && q[1].trim() === h))) throw new Error("DWG export: unexpected DXF layout, not converted");
  const out = []; let sec = "", own = null, kind = "", inBR = false, th = null, prevName = "";
  for (let i = 0; i < P.length; i++) { let [c, v] = P[i];
    if (c === "2" && i && P[i - 1][0] === "0" && P[i - 1][1] === "SECTION") sec = v.trim();
    if (["5", "330", "340", "105"].includes(c)) { if (v.trim() === ms) v = "1F"; else if (v.trim() === ps) v = "1E"; }
    if (sec === "BLOCKS") { if (c === "0") kind = v.trim() === "BLOCK" ? "B" : v.trim() === "ENDBLK" ? "E" : "ent"; if (c === "330" && kind === "B") own = v.trim(); if (c === "0" && v.trim() === "BLOCK") own = null; }
    if (c === "2" && i && P[i - 1][0] === "0" && P[i - 1][1] === "TABLE") { inBR = v.trim() === "BLOCK_RECORD"; th = null; } if (c === "0" && v.trim() === "ENDTAB") inBR = false;
    out.push(c, v); if (inBR && c === "5") { if (th === null) th = v.trim(); else if (P[i - 1][0] === "0" && P[i - 1][1] === "BLOCK_RECORD") out.push("330", th); }
    if (sec === "BLOCKS" && c === "5" && kind === "ent" && own) out.push("330", own); }
  let s = out.join("\n") + "\n";
  const t0 = s.indexOf("0\nSECTION\n2\nTABLES"), tE = s.indexOf("0\nENDSEC", t0), l0 = s.indexOf("0\nTABLE\n2\nLAYER", t0);
  if (l0 < 0) throw new Error("DWG export: unexpected DXF layout, not converted");
  const lay = s.slice(l0, s.indexOf("0\nENDTAB", l0)), lay2 = lay.replace(/0\nLAYER\n([\s\S]*?)(?=0\nLAYER\n|$)/g, (m) => /\n370\n/.test(m) ? m : m + g(370, -3));
  s = s.replace(lay, lay2); const t1 = s.indexOf("0\nSECTION\n2\nTABLES"); return s.slice(0, t1) + cl + s.slice(t1);
}
function scaffold(dxf) {
  const br = g(0, "TABLE", 2, "BLOCK_RECORD", 5, "A00", 100, "AcDbSymbolTable", 70, 2) +
    g(0, "BLOCK_RECORD", 5, "1F", 330, "A00", 100, "AcDbSymbolTableRecord", 100, "AcDbBlockTableRecord", 2, "*Model_Space") +
    g(0, "BLOCK_RECORD", 5, "1E", 330, "A00", 100, "AcDbSymbolTableRecord", 100, "AcDbBlockTableRecord", 2, "*Paper_Space") + g(0, "ENDTAB");
  const blk = (n, b, e, o) => g(0, "BLOCK", 5, b, 330, o, 100, "AcDbEntity", 8, "0", 100, "AcDbBlockBegin", 2, n, 70, 0, 10, 0, 20, 0, 30, 0, 3, n, 1, "") + g(0, "ENDBLK", 5, e, 330, o, 100, "AcDbEntity", 8, "0", 100, "AcDbBlockEnd");
  const bl = g(0, "SECTION", 2, "BLOCKS") + blk("*Model_Space", "A10", "A11", "1F") + blk("*Paper_Space", "A12", "A13", "1E") + g(0, "ENDSEC");
  const cl = g(0, "SECTION", 2, "CLASSES", 0, "CLASS", 1, "ACDBDICTIONARYWDFLT", 2, "AcDbDictionaryWithDefault", 3, "ObjectDBX Classes", 90, 0, 91, 1, 280, 0, 281, 0, 0, "ENDSEC");
  const nl = dxf.replace(/\r\n/g, "\n");
  const t0 = nl.indexOf("0\nSECTION\n2\nTABLES"), tEnd = t0 < 0 ? -1 : nl.indexOf("0\nENDSEC", t0), e0 = nl.indexOf("0\nSECTION\n2\nENTITIES");
  if (t0 < 0 || tEnd < 0 || e0 < 0) throw new Error("DWG export: unexpected DXF layout, not converted");
  if (/\n2\nBLOCK_RECORD\n/.test(nl)) return blockScaffold(nl, cl);
  // A layer record without code 370 reads back from the converter as lineweight 0 (thinnest), not "default". Write the default (-3) explicitly.
  const lay = nl.slice(nl.indexOf("0\nTABLE\n2\nLAYER", t0), nl.indexOf("0\nENDTAB", nl.indexOf("0\nTABLE\n2\nLAYER", t0)));
  const lay2 = lay.replace(/0\nLAYER\n([\s\S]*?)(?=0\nLAYER\n|$)/g, (m) => /\n370\n/.test(m) ? m : m + g(370, -3));
  const nl2 = nl.replace(lay, lay2); const tEnd2 = nl2.indexOf("0\nENDSEC", t0);
  let s = nl2.slice(0, tEnd2) + br + nl2.slice(tEnd2);
  const e1 = s.indexOf("0\nSECTION\n2\nENTITIES"), t1 = s.indexOf("0\nSECTION\n2\nTABLES");
  s = s.slice(0, e1) + bl + s.slice(e1); return s.slice(0, t1) + cl + s.slice(t1);
}
// returns { ok, blockers[], dxf } ; ok false means nothing may be saved as DWG
function prepare(doc) {
  const bl = [], codes = []; const B = (k, a, m) => { bl.push(m); codes.push({ k, a }); };
  if (!(Number.isInteger(doc.insunits) && doc.insunits >= 0 && doc.insunits <= 20)) B("unit", "", "drawing unit is not set (choose a unit first; nothing is assumed)");
  if (doc.loss && doc.loss.length) B("loss", doc.loss.join("; "), "imported content not carried: " + doc.loss.join("; "));
  if (doc.raw && doc.raw.length) B("raw", String(doc.raw.length), doc.raw.length + " raw records from an imported file are not converted");
  if (doc.unsupported && Object.keys(doc.unsupported).length) B("unsupp", Object.keys(doc.unsupported).join(", "), "unsupported content: " + Object.keys(doc.unsupported).join(", "));
  const bn = doc.blocks ? Object.keys(doc.blocks) : [];
  if (doc.xraw) B("xraw", "", "kept dimension blocks and styles are not converted");
  bn.forEach(n => { const b = doc.blocks[n]; if (!b || !Array.isArray(b.ents) || !Array.isArray(b.base)) B("blk", n, "block " + n + " has an unreadable definition"); else { if (b.raw && b.raw.length) B("blkraw", n, "block " + n + " holds " + b.raw.length + " kept records that are not converted");
    const bb = {}; b.ents.forEach(e => { if (!SUPPORTED.includes(e.t)) bb[e.t] = (bb[e.t] || 0) + 1; else if (e.t === "INSERT" && !(e.name in doc.blocks)) bb["INSERT of unknown block"] = 1; }); Object.keys(bb).forEach(k => B("blkent", n + ": " + k, "block " + n + " holds an entity type not validated for DWG export: " + k)); } });
  doc.ents.forEach(e => { if (e.t === "INSERT" && !(e.name in (doc.blocks || {}))) B("ins", e.name, "INSERT of a block that is not defined: " + e.name); });
  const bad = {}; doc.ents.forEach(e => { if (!SUPPORTED.includes(e.t)) bad[e.t] = (bad[e.t] || 0) + 1; });
  Object.keys(bad).forEach(k => B("ent", k + " x" + bad[k], "entity type not validated for DWG export: " + k + " x" + bad[k]));
  if (bl.length) return { ok: false, blockers: bl, codes };
  return { ok: true, blockers: [], dxf: scaffold(C.toDXF(doc)) };
}
const rn = x => typeof x === "number" ? Math.round(x * 1e6) / 1e6 : x;
const sig = e => { const o = {}; Object.keys(e).sort().forEach(k => { if (k !== "id") o[k] = e[k]; }); return JSON.stringify(o, (k, v) => rn(v)); };
// Entity comparison on the raw numbers, not on values rounded to 6 decimals (rounding both sides made a difference of 1e-14 look like 1e-6 when a value sat on a rounding boundary).
// Allowed differences, all in drawing units or the angle unit stated here:
//   lengths, coordinates, ratios, bulges: 1e-8 absolute plus 2e-15 relative (ulp growth at large coordinates). The model's DXF text keeps 9 decimals, so one legitimate write moves a value by at most 5e-10.
//   angles (TEXT rotation, degrees, modulo 360; ARC start/end, degrees, and ELLIPSE start/end parameters, radians, compared as they are): 1e-9, which covers the 5e-10 write step. This is an angle, so the end-point error grows with the radius: R * 1.7e-11 rad (about 17 um at R = 1e6 units, 0.2 nm at R = 10).
// Everything else (type, layer, strings, every other key) must be equal. Non-finite numbers on either side are refused.
// TEXT rotation 0 and an absent rotation are the same thing: the model writes group 50 only when the rotation is not 0 and the reader leaves it out when it is 0.
const TOL = 1e-8, RTOL = 2e-15, ATOL = 1e-9;
const norm = e => { const o = {}; Object.keys(e).forEach(k => { if (k !== "id") o[k] = e[k]; }); if (o.t === "TEXT" && !o.rot) delete o.rot; return o; };
const angKind = (t, k) => t === "TEXT" && k === "rot" ? 360 : (t === "ARC" && (k === "a0" || k === "a1")) || (t === "ELLIPSE" && (k === "p0" || k === "p1")) ? -1 : 0; // 360: modulo 360; -1: angle compared as is (a start/end of 0 and of a full turn are different drawings)
function same(a, b, per) {
  if (typeof a === "number" && typeof b === "number") { if (!Number.isFinite(a) || !Number.isFinite(b)) return false; let dd = Math.abs(a - b); if (per) { if (per > 0) { dd = dd % per; dd = Math.min(dd, per - dd); } return dd <= ATOL; } return dd <= TOL + RTOL * Math.max(Math.abs(a), Math.abs(b)); }
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i], 0));
  if (a && typeof a === "object") { if (!b || typeof b !== "object" || Array.isArray(b)) return false; const ka = Object.keys(a).sort(), kb = Object.keys(b).sort(); return ka.length === kb.length && ka.every((k, i) => k === kb[i] && same(a[k], b[k], angKind(a.t, k))); }
  return a === b;
}
function nonFinite(o) { if (typeof o === "number") return !Number.isFinite(o); if (Array.isArray(o)) return o.some(nonFinite); if (o && typeof o === "object") return Object.keys(o).some(k => nonFinite(o[k])); return false; }
function firstNum(o) { if (typeof o === "number") return o; if (Array.isArray(o)) { for (const x of o) { const v = firstNum(x); if (v !== undefined) return v; } return undefined; } if (o && typeof o === "object") { for (const k of Object.keys(o).sort()) { const v = firstNum(o[k]); if (v !== undefined) return v; } } return undefined; }
function matchEnts(A0, B0, d) {
  const A = A0.map(norm), B = B0.map(norm), cell = e => { const v = firstNum(e); return v === undefined ? "n" : Math.floor(v * 1000); }, bk = e => e.t + "|" + e.layer + "|";
  const map = new Map(); B.forEach(e => { const k = bk(e) + cell(e); if (!map.has(k)) map.set(k, []); map.get(k).push(e); });
  let miss = 0;
  A.forEach(a => { const c = cell(a); let found = false;
    for (const dc of (c === "n" ? [0] : [-1, 0, 1])) { const L = map.get(bk(a) + (c === "n" ? "n" : c + dc)); if (!L) continue; const i = L.findIndex(b => same(a, b)); if (i >= 0) { L.splice(i, 1); found = true; break; } }
    if (!found) { miss++; if (miss <= 6) d.push("entity differs or is missing after read-back: " + sig(a).slice(0, 140)); } });
  if (miss > 6) d.push("... " + (miss - 6) + " more entities differ");
}
// Inside BLOCKS the converter also writes its default fields (TEXT codes 11/21/31 = 0, LWPOLYLINE code 43 = 0). Remove exactly those pairs when their value is 0, in every TEXT and LWPOLYLINE of the read-back,
// so the block bodies load the same way the ENTITIES section does. A non-zero value stays and the loader then refuses it.
function dropDefaults(txt) {
  const L = txt.split(/\r?\n/); const o = []; let cur = null, sec = "";
  for (let i = 0; i + 1 < L.length; i += 2) { const c = L[i].trim(), v = L[i + 1].trim();
    if (c === "2" && i && L[i - 2].trim() === "0" && L[i - 1].trim() === "SECTION") sec = v; if (c === "0") cur = v;
    if (sec === "BLOCKS" && ((cur === "TEXT" && ["11", "21", "31"].includes(c)) || (cur === "LWPOLYLINE" && c === "43")) && /^[-+]?0*\.?0*$/.test(v) && Number(v) === 0) continue;
    o.push(L[i], L[i + 1]); }
  return o.join("\n") + "\n";
}
function defaultsCheck(txt) { // scan raw group pairs of ENTITIES
  const L = txt.split(/\r?\n/); let lw43 = true, txt_ = true, cur = null, inEnt = false;
  for (let i = 0; i + 1 < L.length; i += 2) { const c = L[i].trim(), v = L[i + 1].trim();
    if (c === "2" && (v === "ENTITIES" || v === "BLOCKS")) inEnt = true; if (c === "0" && v === "ENDSEC") inEnt = false; if (!inEnt) continue;
    if (c === "0") cur = v; else if (cur === "LWPOLYLINE" && c === "43" && Number(v) !== 0) lw43 = false;
    else if (cur === "TEXT" && ["11", "21", "31", "72", "73"].includes(c) && Number(v) !== 0) txt_ = false; }
  return { lw43, txt: txt_ };
}
// readCode: the converter's error code for reading the DWG back (0 = none). backDxf: DXF text produced from the written DWG.
function verify(doc, backDxf, readCode) {
  const d = [];
  if (readCode) d.push("read-back reported error code " + readCode);
  let b; try { b = C.loadDXF(dropDefaults(String(backDxf).replace(/^999\r?\n[^\n]*\r?\n/, ""), doc)); } catch (e) { return { ok: false, diffs: d.concat("read-back parse failed: " + e.message) }; }
  // Only these loader notes are accepted, each re-checked against the actual values (converter default fields): LWPOLYLINE code 43 must be 0, TEXT codes 11/21/31 must be 0 with no alignment, and the empty-OBJECTS parse note. Anything else is a refusal.
  const nz = defaultsCheck(String(backDxf));
  (b.loss || []).forEach(l => { const m = /^(LWPOLYLINE) property group code 43 /.test(l) ? nz.lw43 : /^TEXT property group code (11|21|31) /.test(l) ? nz.txt : /^OBJECTS section has types not carried over: ENDSEC,SECTION$/.test(l) ? true : null;
    if (m !== true) d.push("read-back reports not kept: " + l + (m === false ? " (value is not the default)" : "")); });
  if (b.raw && b.raw.length) d.push("read-back has " + b.raw.length + " raw records");
  if (b.insunits !== doc.insunits) d.push("unit changed: " + doc.insunits + " -> " + b.insunits);
  if (nonFinite(doc.ents) || nonFinite(b.ents)) d.push("a coordinate or value is not a finite number");
  if (doc.ents.length !== b.ents.length) d.push("entity count " + doc.ents.length + " -> " + b.ents.length);
  else matchEnts(doc.ents, b.ents, d);
  const nb = Object.keys(doc.blocks || {}).sort(), nbb = Object.keys(b.blocks || {}).sort();
  if (JSON.stringify(nb) !== JSON.stringify(nbb)) d.push("block names differ: " + nb + " -> " + nbb);
  else nb.forEach(n => { const x = doc.blocks[n], y = b.blocks[n]; if (nonFinite(x.ents) || nonFinite(y.ents)) { d.push("block " + n + ": a value is not a finite number"); return; }
    if (!same(x.base, y.base, 0)) d.push("block " + n + ": base point " + JSON.stringify(x.base) + " -> " + JSON.stringify(y.base));
    if (y.raw && y.raw.length) d.push("block " + n + ": read-back has " + y.raw.length + " kept records");
    if (x.ents.length !== y.ents.length) d.push("block " + n + ": entity count " + x.ents.length + " -> " + y.ents.length); else { const dd = []; matchEnts(x.ents, y.ents, dd); dd.slice(0, 3).forEach(m => d.push("block " + n + ": " + m)); } });
  const la = Object.keys(doc.layers).sort(), lb = Object.keys(b.layers).filter(k => k in doc.layers || !/^Defpoints$/i.test(k)).sort();
  if (JSON.stringify(la) !== JSON.stringify(lb)) d.push("layer names differ: " + la + " -> " + lb);
  la.forEach(k => { if (b.layers[k] && JSON.stringify(b.layers[k], (q, v) => rn(v)) !== JSON.stringify(doc.layers[k], (q, v) => rn(v))) d.push("layer " + k + " differs: " + JSON.stringify(doc.layers[k]) + " -> " + JSON.stringify(b.layers[k])); });
  return { ok: d.length === 0, diffs: d };
}
return { prepare, verify, scaffold, SUPPORTED };
})();
if (typeof module !== "undefined") module.exports = DWGEXPORT;
