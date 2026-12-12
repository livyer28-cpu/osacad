const C = require("./cadcore.js"); let f = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) f++; };
const thr = (fn) => { try { fn(); return null; } catch (e) { return e.message; } };
function mk() { const d = new C.Doc(); d.layer("LOCKED", 1); d.cmd("LINE 0,0 10,0"); d.cmd("LINE 0,5 10,5"); d.layer("FREE", 2); d.cmd("LINE 5,-5 5,10"); d.cmd("CIRCLE 3,3 1"); d.layerSet("LOCKED", { lock: true }); return d; }
const lockedIds = d => d.ents.filter(e => e.layer === "LOCKED").map(e => e.id), freeLine = d => d.ents.find(e => e.layer === "FREE" && e.t === "LINE").id;
const snapJ = d => JSON.stringify(d.ents);
// each modify command refuses and leaves the drawing byte-identical, with no extra undo entry
const cases = [
  d => "ERASE " + lockedIds(d)[0], d => "MOVE " + lockedIds(d)[0] + " 1,1", d => "ROTATE " + lockedIds(d)[0] + " 0,0 30", d => "SCALE " + lockedIds(d)[0] + " 0,0 2",
  d => "MIRROR " + lockedIds(d)[0] + " 0,0 0,1", d => "OFFSET " + lockedIds(d)[0] + " 1 L", d => "ARRAY " + lockedIds(d)[0] + " 2 2 1 1",
  d => "TRIM " + lockedIds(d)[0] + " 8,0 " + freeLine(d), d => "BREAK " + lockedIds(d)[0] + " 3,0 6,0",
  d => "LENGTHEN " + lockedIds(d)[0] + " 2 E", d => "ALIGN " + lockedIds(d)[0] + " 0,0 1,1 10,0 11,1", d => "POLARRAY " + lockedIds(d)[0] + " 0,0 4 360",
  d => "FILLET " + lockedIds(d)[0] + " " + freeLine(d) + " 1 8,0 5,2"];
cases.forEach((mkc) => { const d = mk(); let cmdS; try { cmdS = mkc(d); } catch (e) { cmdS = null; }
  const before = snapJ(d), depth = d.undoS.length, m = thr(() => d.cmd(cmdS)); const name = cmdS.split(" ")[0];
  ok(name + " on a locked entity refuses (" + m + ") and changes nothing", m !== null && /locked|unknown command/.test(m) && /locked/.test(m) && snapJ(d) === before && d.undoS.length === depth); });
// rollback preserves history, redo stack, layer table, current layer, id counter and blocks, not just entities
{ const d = mk(); const fid = freeLine(d); d.cmd("MOVE " + fid + " 1,0"); d.cmd("MOVE " + fid + " 0,1"); d.undo(); // redo stack now holds one state
  d.blocks.B1 = { base: [0, 0], ents: [{ t: "LINE", a: [0, 0], b: [1, 0], layer: "0" }] };
  const st = () => JSON.stringify({ l: d.layers, c: d.cur, n: d.nid, b: d.blocks, e: d.ents, lc: d.lvcol, lw: d.lvView });
  const s0 = st(), und = d.undoS.slice(), red = d.redoS.slice();
  const m = thr(() => d.cmd("ERASE " + lockedIds(d)[0])); ok("refused ERASE: " + m, /locked/.test(m));
  ok("state (layers, current layer, id counter, blocks, entities, level data) identical after refusal", st() === s0);
  ok("undo stack identical after refusal", JSON.stringify(d.undoS) === JSON.stringify(und));
  ok("redo stack kept after refusal (same content)", JSON.stringify(d.redoS) === JSON.stringify(red) && d.redoS.length === 1);
  ok("REDO still works after a refused command (y -5 -> -4)", d.redo() === true && d.get(fid).a[0] === 6 && d.get(fid).a[1] === -4);
  // ids consumed by a refused COPY/ARRAY are given back
  const d2 = mk(); const n0 = d2.nid; thr(() => d2.cmd("ARRAY " + lockedIds(d2)[0] + " 2 2 1 1")); ok("id counter unchanged after refused ARRAY", d2.nid === n0);
  // an error that is not a lock violation behaves as before and still reports its own message
  const d3 = mk(); const m3 = thr(() => d3.cmd("MOVE 99999 1,1")); ok("non-lock error keeps its own message: " + m3, m3 !== null && !/locked/.test(m3)); }
// EXTEND, JOIN, EXPLODE with setups where the command would otherwise succeed
{ const d = new C.Doc(); d.layer("LK", 1); const a = d.cmd("LINE 0,0 3,0"); d.layer("FR", 2); d.cmd("LINE 5,-5 5,5"); d.layerSet("LK", { lock: true });
  const bnd = d.ents.find(e => e.layer === "FR").id, b = JSON.stringify(d.ents); const dp = d.undoS.length; const m = thr(() => d.cmd("EXTEND " + a + " 3,0 " + bnd)); ok("EXTEND on locked line refuses: " + m, /locked/.test(m) && JSON.stringify(d.ents) === b && d.undoS.length === dp);
  d.layerSet("LK", { lock: false }); d.cmd("EXTEND " + a + " 3,0 " + bnd); ok("same EXTEND works once unlocked (sanity: the refusal was the lock)", d.get(a).b[0] === 5); }
{ const d = new C.Doc(); d.layer("LK", 1); const a = d.cmd("LINE 0,0 3,0"), b2 = d.cmd("LINE 3,0 6,0"); d.layerSet("LK", { lock: true }); const b = JSON.stringify(d.ents);
  const m = thr(() => d.cmd("JOIN " + a + "," + b2)); ok("JOIN on locked lines refuses: " + m, /locked/.test(m) && JSON.stringify(d.ents) === b);
  d.layerSet("LK", { lock: false }); d.cmd("JOIN " + a + "," + b2); ok("JOIN works once unlocked", d.ents.length === 1); }
{ const d = new C.Doc(); d.layer("LK", 1); const p = d.cmd("PLINE 0,0 4,0 4,3"); d.layerSet("LK", { lock: true }); const b = JSON.stringify(d.ents);
  const m = thr(() => d.cmd("EXPLODE " + p)); ok("EXPLODE on locked polyline refuses: " + m, /locked/.test(m) && JSON.stringify(d.ents) === b);
  d.layerSet("LK", { lock: false }); d.cmd("EXPLODE " + p); ok("EXPLODE works once unlocked", d.ents.length === 2); }
// unlocked entities still editable, incl. same command
{ const d = mk(); const id = freeLine(d); d.cmd("MOVE " + id + " 1,0"); ok("MOVE on unlocked layer works", d.get(id).a[0] === 6); }
// drawing on a locked current layer refuses
{ const d = mk(); d.cur = "LOCKED"; const n = d.ents.length; const m = thr(() => d.cmd("LINE 0,0 1,1")); ok("LINE on locked current layer refuses: " + m, /locked/.test(m) && d.ents.length === n);
  d.cur = "FREE"; d.cmd("LINE 0,0 1,1"); ok("LINE after switching to unlocked layer works", d.ents.length === n + 1); }
// mixed selection: one locked + one free: whole op refused, free one not moved
{ const d = mk(); const fid = freeLine(d), x0 = d.get(fid).a[0]; const m = thr(() => d.cmd("MOVE " + lockedIds(d)[0] + "," + fid + " 5,5")); ok("mixed selection refused as a whole: " + m, /locked/.test(m) && d.get(fid).a[0] === x0); }
// moving an unlocked entity onto a locked layer via properties is allowed (entity becomes locked); changing a locked entity's layer is refused
{ const d = mk(); const fid = freeLine(d); d.setProps([fid], { layer: "LOCKED" }); ok("move entity onto a locked layer allowed", d.get(fid).layer === "LOCKED"); const m = thr(() => d.setProps([fid], { layer: "FREE" })); ok("then it is locked: moving it off refused", /locked/.test(m)); }
// unlock restores editing; lock state on undo
{ const d = mk(); d.layerSet("LOCKED", { lock: false }); d.cmd("ERASE " + lockedIds(d)[0]); ok("unlocked layer editable again", true); d.undo(); ok("undo brings entity back", lockedIds(d).length === 2); }
// freeze = hidden + frozen; current layer cannot be frozen; thaw restores
{ const d = mk(); const m = thr(() => d.layerSet("FREE", { frz: true })); ok("cannot freeze current layer: " + m, m !== null);
  d.layerSet("LOCKED", { frz: true }); ok("freeze hides the layer (off) and flags frz", d.layers.LOCKED.off && d.layers.LOCKED.frz);
  ok("frozen layer entities are not snap targets", C.snapExt(d, [5, 0], 0.5, { types: ["end", "mid", "nea"] }) === null || C.snapExt(d, [5, 0], 0.5, { types: ["end", "mid", "nea"] }).id !== lockedIds(d)[0]);
  d.layerSet("LOCKED", { frz: false }); ok("thaw clears frz and off, lock stays", !d.layers.LOCKED.off && !d.layers.LOCKED.frz && d.layers.LOCKED.lock); }
// DXF round trip, read independently by ezdxf
{ const d = mk(); d.layer("FROZEN", 3); d.cmd("LINE 0,9 1,9"); d.cur = "FREE"; d.layerSet("FROZEN", { frz: true }); const txt = C.toDXF(d); require("fs").writeFileSync((require("os").tmpdir()+"/lock_out.dxf"), txt);
  const x = C.loadDXF(txt); ok("DXF round trip keeps lock", x.layers.LOCKED.lock === true && !x.layers.LOCKED.frz); ok("DXF round trip keeps freeze", x.layers.FROZEN.frz === true && x.layers.FROZEN.off === true); ok("FREE layer has no flags", !x.layers.FREE.lock && !x.layers.FREE.frz); }
console.log(f ? "FAILED " + f : "lock ok"); process.exit(f ? 1 : 0);
