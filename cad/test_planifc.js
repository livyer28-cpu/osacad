/* RC61: IFC4 export of the Plan chat data. Independent checks: STEP structure, attribute counts, volumes against a raster calculation. */
const P = require("./plangen.js"), C = require("./planchat.js");
let f = 0, p = 0; const ok = (n, c) => { if (c) p++; else { f++; console.log("FAIL " + n); } };
if (typeof P.toIfc !== "function") { console.log("FAIL toIfc missing"); console.log("failures=1"); process.exit(1); }
/* mini STEP reader */
function readStep(txt) { const ents = {}; const body = txt.slice(txt.indexOf("DATA;") + 5, txt.lastIndexOf("ENDSEC;")); for (const ln of body.split("\n")) { const m = /^#(\d+)=([A-Z0-9_]+)\((.*)\);$/.exec(ln); if (!m) { if (ln.trim()) ents.__bad = (ents.__bad || []).concat(ln); continue; } ents[+m[1]] = { t: m[2], a: args(m[3]) }; } return ents; }
function args(s) { let i = 0; function val() { if (s[i] === "(") { i++; const out = []; while (s[i] !== ")") { out.push(val()); if (s[i] === ",") i++; } i++; return out; } if (s[i] === "'") { let j = i + 1, str = ""; while (true) { if (s[j] === "'" && s[j + 1] === "'") { str += "'"; j += 2; } else if (s[j] === "'") break; else str += s[j++]; } i = j + 1; return { s: str }; } let j = i; while (j < s.length && s[j] !== "," && s[j] !== ")") { if (s[j] === "(") { let d = 0; do { if (s[j] === "(") d++; if (s[j] === ")") d--; j++; } while (d > 0); } else j++; } const tok = s.slice(i, j); i = j; return tok; }
  const out = []; while (i < s.length) { out.push(val()); if (s[i] === ",") i++; } return out; }
const N = { IFCWALL: 9, IFCSLAB: 9, IFCDOOR: 13, IFCWINDOW: 13, IFCOPENINGELEMENT: 9, IFCSPACE: 11, IFCBUILDING: 12, IFCBUILDINGSTOREY: 10, IFCSITE: 14, IFCPROJECT: 9, IFCEXTRUDEDAREASOLID: 4, IFCRECTANGLEPROFILEDEF: 5, IFCRELVOIDSELEMENT: 6, IFCRELFILLSELEMENT: 6, IFCRELAGGREGATES: 6, IFCRELCONTAINEDINSPATIALSTRUCTURE: 6, IFCRELDEFINESBYPROPERTIES: 6, IFCPROPERTYSET: 5, IFCPROPERTYSINGLEVALUE: 4, IFCELEMENTQUANTITY: 6, IFCQUANTITYAREA: 5, IFCLOCALPLACEMENT: 2, IFCPRODUCTDEFINITIONSHAPE: 3, IFCSHAPEREPRESENTATION: 4 };
function structural(name, ifc) { const E = readStep(ifc); ok(name + ": every line parses", !E.__bad); let refsOk = true, cntOk = true; const refs = v => Array.isArray(v) ? v.forEach(refs) : (typeof v === "string" && /^#\d+$/.test(v) && !E[+v.slice(1)] && (refsOk = false));
  const guids = new Set(); let guidOk = true; for (const k of Object.keys(E)) { if (k === "__bad") continue; const e = E[k]; refs(e.a); if (N[e.t] !== undefined && e.a.length !== N[e.t]) { cntOk = false; console.log("  attr count", e.t, e.a.length, N[e.t]); } if (/^IFC(WALL|SLAB|DOOR|WINDOW|OPENINGELEMENT|SPACE|BUILDING|BUILDINGSTOREY|SITE|PROJECT|REL[A-Z]+|PROPERTYSET|ELEMENTQUANTITY)$/.test(e.t)) { const g = e.a[0].s; if (!g || g.length !== 22 || !/^[0-9A-Za-z_$]+$/.test(g) || "0123".indexOf(g[0]) < 0 || guids.has(g)) guidOk = false; guids.add(g); } }
  ok(name + ": all #refs resolve", refsOk); ok(name + ": attribute counts match IFC4", cntOk); ok(name + ": GlobalIds are 22 chars, valid first char, unique", guidOk); return E; }
const solidsOf = (E, id) => { const pds = E[+E[id].a[6].slice(1)]; const out = []; for (const r of pds.a[2]) { const sr = E[+r.slice(1)]; for (const it of sr.a[3]) { const so = E[+it.slice(1)], pr = E[+so.a[0].slice(1)], c = E[+E[+pr.a[2].slice(1)].a[0].slice(1)].a[0], z = E[+E[+so.a[1].slice(1)].a[0].slice(1)].a[0], x = parseFloat(pr.a[3]), y = parseFloat(pr.a[4]), d = parseFloat(so.a[3]); out.push({ cx: parseFloat(c[0]), cy: parseFloat(c[1]), x, y, z0: parseFloat(z[2]), z1: parseFloat(z[2]) + d }); } } return out; };
const ids = (E, t) => Object.keys(E).filter(k => k !== "__bad" && E[k].t === t).map(Number);
function rasterWallVol(ps, step) { const t = ps.cfg.wall, H = ps.cfg.h; const rs = ps.rooms; const X0 = Math.min(...rs.map(r => r.x - t)), X1 = Math.max(...rs.map(r => r.x + r.w + t)), Y0 = Math.min(...rs.map(r => r.y - t)), Y1 = Math.max(...rs.map(r => r.y + r.d + t)); let wa = 0, sa = 0, hole = 0;
  const inR = (r, x, y, g) => x > r.x - g && x < r.x + r.w + g && y > r.y - g && y < r.y + r.d + g; const boxes = ps.openings.map(o => ({ b: P.openingBox(ps, o), d: o.kind === "door" ? H.door : H.window }));
  for (let x = X0 + step / 2; x < X1; x += step) for (let y = Y0 + step / 2; y < Y1; y += step) { const out = rs.some(r => inR(r, x, y, t)); if (!out) continue; sa += step * step; if (rs.some(r => inR(r, x, y, 0))) continue; wa += step * step; for (const o of boxes) if (x > o.b.x0 && x < o.b.x1 && y > o.b.y0 && y < o.b.y1) hole += step * step * o.d; }
  return { wall: wa * H.wall - hole, slab: sa * H.slab, space: rs.reduce((a, r) => a + r.w * r.d * H.wall, 0) }; }
const vol = s => s.x * s.y * (s.z1 - s.z0);
function check(name, text, units) { const ps = P.parse(text); ok(name + ": plan parses without errors", ps.errors.length === 0); if (ps.errors.length) { console.log(ps.errors); return; }
  const r = P.toIfc(ps), E = structural(name, r.ifc); ok(name + ": header and footer", r.ifc.startsWith("ISO-10303-21;\nHEADER;") && /FILE_SCHEMA\(\('IFC4'\)\)/.test(r.ifc) && r.ifc.trim().endsWith("END-ISO-10303-21;"));
  const wallIds = ids(E, "IFCWALL"), opIds = ids(E, "IFCOPENINGELEMENT"), slab = ids(E, "IFCSLAB")[0];
  ok(name + ": counts walls/doors/windows/spaces", wallIds.length === r.stats.walls && ids(E, "IFCDOOR").length === ps.openings.filter(o => o.kind === "door").length && ids(E, "IFCWINDOW").length === ps.openings.filter(o => o.kind === "window").length && ids(E, "IFCSPACE").length === ps.rooms.length);
  ok(name + ": every opening is voided into a wall and one filling per opening set", ids(E, "IFCRELVOIDSELEMENT").length === opIds.length && ids(E, "IFCRELFILLSELEMENT").length === ps.openings.length);
  const wv = wallIds.reduce((a, id) => a + solidsOf(E, id).reduce((b, s) => b + vol(s), 0), 0) - opIds.reduce((a, id) => a + solidsOf(E, id).reduce((b, s) => b + vol(s), 0), 0);
  const sv = solidsOf(E, slab).reduce((a, s) => a + vol(s), 0), spv = ids(E, "IFCSPACE").reduce((a, id) => a + solidsOf(E, id).reduce((b, s) => b + vol(s), 0), 0);
  const step = units === "m" ? 0.05 : units === "cm" ? 5 : 50, R = rasterWallVol(ps, step); const rel = (a, b) => Math.abs(a - b) / Math.max(1e-9, Math.abs(b));
  ok(name + ": wall volume (solids minus openings) equals the raster calculation (" + wv.toFixed(3) + " vs " + R.wall.toFixed(3) + ")", rel(wv, R.wall) < 1e-6);
  ok(name + ": slab volume equals raster footprint x slab thickness", rel(sv, R.slab) < 1e-6); ok(name + ": space volumes = room area x wall height", rel(spv, R.space) < 1e-9);
  /* wall solids must not overlap each other */
  const rects = wallIds.flatMap(id => solidsOf(E, id)); let ov = false; for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) { const a = rects[i], b = rects[j]; if (Math.min(a.cx + a.x / 2, b.cx + b.x / 2) - Math.max(a.cx - a.x / 2, b.cx - b.x / 2) > 1e-9 && Math.min(a.cy + a.y / 2, b.cy + b.y / 2) - Math.max(a.cy - a.y / 2, b.cy - b.y / 2) > 1e-9) ov = true; } ok(name + ": wall solids do not overlap", !ov);
  return { ps, r, E }; }
/* 1. the built-in example (m) */
const ex = check("example", P.EXAMPLE, "m");
ok("example: all heights are listed ASSUMED", ex.r.stats.assumed.length === 5 && /ASSUMED/.test(ex.r.ifc));
/* 2. adjacent rooms sharing a wall, door and window in the shared wall, given heights, cm units */
const T2 = "units cm\nwall 20\ntext 25\nheight wall 280\nheight door 205\nheight window 110\nheight sill 100\nroom A 0 0 400 300\nroom B 420 0 300 300\nroom C 0 320 400 250\ndoor A E 100 90\nwindow B E 100 120\nwindow A N 50 100\ndoor C S 150 90 out end\n";
const t2 = check("shared-wall cm", T2, "cm");
ok("cm: length unit prefix CENTI and given heights not assumed", /IFCSIUNIT\(\*,\.LENGTHUNIT\.,\.CENTI\.,\.METRE\.\)/.test(t2.r.ifc) && t2.r.stats.assumed.join() === "slab" && /'wall_source',\$,IFCLABEL\('given'\)/.test(t2.r.ifc) && /'slab_source',\$,IFCLABEL\('ASSUMED'\)/.test(t2.r.ifc));
ok("cm: default slab is 20 cm (0.2 m scaled), not 0.2", t2.ps.cfg.h.slab === 20);
{ const E = t2.E, H = t2.ps.cfg.h; const zs = t => ids(E, t).flatMap(id => solidsOf(E, id)); const dz = zs("IFCDOOR"), wz = zs("IFCWINDOW"), oz = zs("IFCOPENINGELEMENT");
  ok("doors start at the floor and are door-height; windows start at the sill and are window-height", dz.every(s => s.z0 === 0 && Math.abs(s.z1 - H.door) < 1e-9) && wz.every(s => Math.abs(s.z0 - H.sill) < 1e-9 && Math.abs(s.z1 - H.sill - H.window) < 1e-9));
  ok("every opening void has a door or window z-range", oz.every(s => (s.z0 === 0 && Math.abs(s.z1 - H.door) < 1e-9) || (Math.abs(s.z0 - H.sill) < 1e-9 && Math.abs(s.z1 - H.sill - H.window) < 1e-9)));
  ok("walls stand from 0 to wall height, slab from -slab to 0", zs("IFCWALL").every(s => s.z0 === 0 && s.z1 === H.wall) && zs("IFCSLAB").every(s => s.z0 === -H.slab && s.z1 === 0)); }
/* 3. mm units default scaling */
const ps3 = P.parse("units mm\nwall 200\ntext 250\nroom A 0 0 4000 3000\n"); ok("mm defaults scaled x1000", ps3.cfg.h.wall === 3000 && ps3.cfg.h.door === 2100 && ps3.cfg.h.sill === 900 && ps3.cfg.h.slab === 200);
/* 4. L-shaped / corner touching rooms, door on W side */
check("L plan", "units m\nwall 0.25\ntext 0.25\nroom A 0 0 4 3\nroom B 4.25 0 3 3\nroom C 4.25 3.25 3 2\nroom D 0 3.25 4 2\ndoor B W 1 0.9\ndoor C S 0.5 0.9\nwindow D W 0.5 1.2\nwindow A S 1 2\n", "m");
/* 5. determinism and sensitivity */
const a1 = P.toIfc(P.parse(T2)).ifc, a2 = P.toIfc(P.parse(T2)).ifc; ok("same plan gives byte-identical file", a1 === a2);
const a3 = P.toIfc(P.parse(T2.replace("room B 420 0 300 300", "room B 420 0 310 300"))).ifc; ok("a changed plan gives a different file", a3 !== a1);
/* 6. Arabic names are escaped as ISO 10303-21 X2 and file stays ASCII */
const ar = P.toIfc(P.parse('units m\nwall 0.2\ntext 0.25\ntitle "\u0645\u0634\u0631\u0648\u0639"\nroom "\u0635\u0627\u0644\u0629" 0 0 5 4\n')).ifc; ok("Arabic names use \\X2\\ escapes, file is pure ASCII", /\\X2\\[0-9A-F]+\\X0\\/.test(ar)); ok("ascii only", !/[^\x09\x0a\x20-\x7e]/.test(ar));
ok("apostrophe in a name is doubled", /Bob''s/.test(P.toIfc(P.parse("units m\nwall 0.2\ntext 0.25\ntitle Bob's\nroom A 0 0 4 3\n")).ifc));
/* 7. validation errors */
let q = P.parse("units m\nwall 0.2\ntext 0.25\nheight wall 2\nroom A 0 0 4 3\n"); ok("door taller than wall is an error naming the ASSUMED value", q.errors.some(e => /door height 2.1 is above wall height 2/.test(e) && /ASSUMED/.test(e)));
q = P.parse("units m\nwall 0.2\ntext 0.25\nheight wall 3\nheight sill 2\nroom A 0 0 4 3\n"); ok("window top above wall is an error", q.errors.some(e => /window top/.test(e)));
q = P.parse("units m\nwall 0.2\ntext 0.25\nheight roof 3\nroom A 0 0 4 3\n"); ok("unknown height name is an error", q.errors.some(e => /height needs one of/.test(e)));
q = P.parse("units m\nwall 0.2\ntext 0.25\nheight wall -3\nroom A 0 0 4 3\n"); ok("negative height is an error", q.errors.some(e => /above 0/.test(e)));
/* 8. the drawing output did not change: height lines add no entities */
const base = "units m\nwall 0.2\ntext 0.25\nroom A 0 0 4 3\ndoor A S 1 1\n"; const e1 = P.toLisp(P.parse(base), "app").lsp, e2 = P.toLisp(P.parse(base.replace("room A", "height wall 3.1\nroom A")), "app").lsp; ok("height lines do not change the LISP drawing", e1 === e2);
/* 9. chat flow (dsl round trip + heights parsing) */
const talk = (msgs, st = C.newState()) => { const out = []; for (const m of msgs) out.push(C.step(st, m).join("\n")); return { st, out }; };
let t = talk(["", "m", "wall 0.2", "text 0.25", "living 5 x 4", "done", "revit"]); ok("revit asks heights and lists ASSUMED defaults", t.st.hpend && /ASSUMED/.test(t.out[6]) && /wall 3 m \(ASSUMED\)/.test(t.out[6]));
t = talk(["", "m", "wall 0.2", "text 0.25", "living 5 x 4", "done", "revit", "default"]); ok("default accepts all assumed, file confirmed", t.st.hdone && t.st.ready && t.st.ready.ifcConfirmed && t.st.ready.hAssumed.length === 5);
t = talk(["", "m", "wall 0.2", "text 0.25", "living 5 x 4", "done", "revit", "wall 3.2 m, door 2.2, window 1.1 sill 0.8"]); const h = t.st.spec.heights; ok("heights reply parsed (wall, door, window, sill)", h.wall === 3.2 && h.door === 2.2 && h.window === 1.1 && h.sill === 0.8 && h.slab === undefined && t.st.ready.hAssumed.join() === "slab");
t = talk(["", "cm", "wall 20", "text 25", "living 500 x 400", "done", "ifc", "wall 3 m, slab 15 cm"]); ok("units converted to the plan units (cm)", t.st.spec.heights.wall === 300 && t.st.spec.heights.slab === 15);
t = talk(["", "m", "wall 0.2", "text 0.25", "living 5 x 4", "done", "revit", "blah blah"]); ok("unclear reply is re-asked, nothing assumed silently", t.st.hpend && !t.st.hdone && /did not get/.test(t.out[7]));
t = talk(["", "m", "wall 0.2", "text 0.25", "living 5 x 4", "done", "revit", "wall 2 m"]); ok("conflicting heights show the error and no file", !t.st.ready && /door height/.test(t.out[7]));
t = talk(["", "m", "revit"]); ok("revit too early says what is missing", /at least one room/.test(t.out[2]));
t = talk(["", "m", "wall 0.2", "text 0.25", "living 5 x 4", "done", "revit", "wall 3.2 m", "height wall 3.5"]); ok("heights can be changed after the first answer", t.st.spec.heights.wall === 3.5 && t.st.ready && t.st.ready.ifcConfirmed);
ok("dsl carries given heights only", /height wall 3.5/.test(C.toDsl(t.st.spec)) && !/height slab/.test(C.toDsl(t.st.spec)));
console.log("checks=" + (p + f) + " failures=" + f); process.exit(f ? 1 : 0);
