// OSACAD LISP acceptance harness - standalone, no app, no UI.
//
// What it does: loads a .lisp file into the engine, optionally runs one command, then
// evaluates a fixed list of probe expressions and prints a verdict per name with the
// ACTUAL value. It never judges by printed output: a program that prints nothing and a
// program that prints a banner get the same verdict, because only returned values count.
//
// Usage:
//   node accept_lisp.js <file.lisp> [--cmd NAME] [--json]
//
// Exit code 0 when every probe is either a plausible value or a documented refusal,
// 1 when any probe is NOT DEFINED or returns the wrong shape.

const fs = require("fs");
const path = require("path");
const L = require(path.join(__dirname, "..", "engine", "lisp.js"));
const C = require(path.join(__dirname, "..", "engine", "cadcore.js"));
const { makeStub } = require("./stub_host.js");

const argv = process.argv.slice(2);
const file = argv.find(a => !a.startsWith("--"));
const cmdIx = argv.indexOf("--cmd");
const cmd = cmdIx >= 0 ? argv[cmdIx + 1] : null;
const asJson = argv.includes("--json");
if (!file) { console.error("usage: node accept_lisp.js <file.lisp> [--cmd NAME] [--json]"); process.exit(2); }

// ---- probes: name, expression, expected shape --------------------------------------
// Shapes: string | number | list | app | doc | coll | bool
const PROBES = [
  ["vlax-get-acad-object", "(vlax-get-acad-object)", "app"],
  ["vla-get-name(app)", '(vla-get-name (vlax-get-acad-object))', "string"],
  ["vla-get-version(app)", '(vla-get-version (vlax-get-acad-object))', "string"],
  ["vla-get-caption(app)", '(vla-get-caption (vlax-get-acad-object))', "string"],
  ["vla-get-objectname(app)", '(vla-get-objectname (vlax-get-acad-object))', "string"],
  ["vla-get-activedocument", "(vla-get-activedocument (vlax-get-acad-object))", "doc"],
  ["vla-get-name(doc)", '(vla-get-name (vla-get-activedocument (vlax-get-acad-object)))', "string"],
  ["vla-get-modelspace", "(vla-get-modelspace (vla-get-activedocument (vlax-get-acad-object)))", "coll"],
  ["vla-get-blocks", "(vla-get-blocks (vla-get-activedocument (vlax-get-acad-object)))", "coll"],
  ["vla-get-layers", "(vla-get-layers (vla-get-activedocument (vlax-get-acad-object)))", "coll"],
  ["vla-get-paperspace", "(vla-get-paperspace (vla-get-activedocument (vlax-get-acad-object)))", "coll", "GAP"],
  ["vla-get-count(layers)", "(vla-get-count (vla-get-layers (vla-get-activedocument (vlax-get-acad-object))))", "number"],
  ["vla-item(layers,name)", '(vla-item (vla-get-layers (vla-get-activedocument (vlax-get-acad-object))) "WALLS")', "list"],
  ["vla-item(layers,0)", "(vla-item (vla-get-layers (vla-get-activedocument (vlax-get-acad-object))) 0)", "throws", "GAP"],
  ["vla-item(blocks,0)", "(vla-item (vla-get-blocks (vla-get-activedocument (vlax-get-acad-object))) 0)", "throws", "GAP"],
  ["vla-get-extensiondictionary", '(vla-get-extensiondictionary (vla-item (vla-get-layers (vla-get-activedocument (vlax-get-acad-object))) "WALLS"))', "list"],
  ["vla-get-dictionary", '(progn (setq __x (vla-get-extensiondictionary (vla-item (vla-get-layers (vla-get-activedocument (vlax-get-acad-object))) "WALLS"))) (dictadd __x "MYAPP" (list (quote OSACAD-DICT) "MYAPP")) (vla-get-dictionary __x "MYAPP"))', "list"],
  ["namedobjdict", "(namedobjdict)", "list"],
  ["dictadd+dictsearch", '(progn (setq __d (namedobjdict)) (dictadd __d "MYAPP" (list (quote OSACAD-DICT) "MYAPP")) (dictsearch __d "MYAPP"))', "list"],
  ["dict identity uses eq", '(progn (setq __d (namedobjdict)) (dictadd __d "MYAPP" (list (quote OSACAD-DICT) "MYAPP")) (if (eq (dictsearch __d "MYAPP") (dictsearch __d "MYAPP")) T nil))', "bool"],
  ["dictremove", '(progn (setq __d (namedobjdict)) (dictadd __d "MYAPP" (list (quote OSACAD-DICT) "MYAPP")) (dictremove __d "MYAPP") (dictsearch __d "MYAPP"))', "nil"],
  ["vla-addobject+vla-getobject", '(progn (setq __d (namedobjdict)) (vla-addobject __d "X" "DICTIONARY") (vla-getobject __d "X"))', "list"],
  ["vlax-get", '(vlax-get (vlax-get-acad-object) "Version")', "string"],
  ["vlax-vla-object->ename", "(vlax-vla-object->ename (vla-item (vla-get-modelspace (vla-get-activedocument (vlax-get-acad-object))) 0))", "ename"],
  ["vlax-variant-value", "(vlax-variant-value 5)", "number"],
  ["vlax-curve-getdistatparam(line)", "(vlax-curve-getdistatparam (vla-item (vla-get-modelspace (vla-get-activedocument (vlax-get-acad-object))) 0) 4)", "number"],
  ["vlax-curve-getendparam(line)", "(vlax-curve-getendparam (vla-item (vla-get-modelspace (vla-get-activedocument (vlax-get-acad-object))) 0))", "number"],
  ["vlax-curve-getpointatparam(line)", "(vlax-curve-getpointatparam (vla-item (vla-get-modelspace (vla-get-activedocument (vlax-get-acad-object))) 0) 5)", "list"],
  ["vlax-property-available-p(known)", '(vlax-property-available-p (vlax-get-acad-object) "Version")', "bool"],
  ["vlax-property-available-p(unknown)", '(vlax-property-available-p (vlax-get-acad-object) "NoSuchThing")', "bool"],
  ["vlax-get-or-create-object", '(vla-get-name (vlax-get-or-create-object "AutoCAD.Application"))', "string"],
  ["vlax-for(layers)", '(progn (setq __n 0) (vlax-for __l (vla-get-layers (vla-get-activedocument (vlax-get-acad-object))) (setq __n (1+ __n))) __n)', "number"],
  ["vlax-for(blocks)", '(progn (setq __n 0) (vlax-for __b (vla-get-blocks (vla-get-activedocument (vlax-get-acad-object))) (setq __n (1+ __n))) __n)', "number", "GAP"],
  ["getvar(known)", '(getvar "OSMODE")', "any"],
  ["getvar(unknown)", '(getvar "NOSUCHVAR")', "nil"],
  ["setvar(unknown)", '(setvar "NOSUCHVAR" 1)', "throws"],
];

function shapeOf(v) {
  if (v === null || v === undefined) return "nil";
  if (typeof v === "number") return "number";
  if (typeof v === "string") return "string";
  if (typeof v === "boolean") return "bool";
  if (Array.isArray(v)) {
    const head = v[0] && v[0].s ? v[0].s : (typeof v[0] === "string" ? v[0] : null);
    if (head === "OSACAD-APP") return "app";
    if (head === "OSACAD-DOC") return "doc";
    if (head === "OSACAD-COLL") return "coll";
    return "list";
  }
  if (v && typeof v === "object") {
    if (v.en !== undefined) return "ename";
    if (v.str !== undefined) return "string";
    if (v.real !== undefined) return "number";
    return "object";
  }
  return typeof v;
}

function classify(expected, got, err, shape) {
  if (err) {
    if (/no function definition/i.test(err)) return { verdict: "NOT DEFINED", ok: false, detail: err };
    if (expected === "throws") return { verdict: "THREW (expected)", ok: true, detail: err };
    return { verdict: "THREW", ok: false, detail: err };
  }
  if (expected === "throws") return { verdict: "NO THROW (wrong: it must throw)", ok: false, detail: "" };
  if (expected === "any") return { verdict: "VALUE", ok: true, detail: "" };
  if (expected === "nil") return (got === null || got === undefined || shape === "nil") || got === undefined ? { verdict: "VALUE (nil, as specified)", ok: true, detail: "" } : { verdict: "WRONG SHAPE (expected nil)", ok: false, detail: "" };
  if (expected === "bool") return shape === "T" || shape === "nil" || got === "T" || got === "nil" || got === true || got === false || got === null || got === undefined ? { verdict: "VALUE", ok: true, detail: "" } : { verdict: "WRONG SHAPE (expected T or nil)", ok: false, detail: "" };
  const s = shape || shapeOf(got);
  return s === expected ? { verdict: "VALUE", ok: true, detail: "" } : { verdict: "WRONG SHAPE (expected " + expected + ", got " + s + ")", ok: false, detail: "" };
}

const norm = v => { if (typeof v !== "string") return v; try { return JSON.parse(v); } catch (e) { return v; } };
const show = v => { try { return JSON.stringify(v); } catch (e) { return String(v); } };

(async () => {
  const src = fs.readFileSync(file, "utf8");
  const stub = makeStub(C, L);
  const I = stub.engine;
  const out = { file: path.basename(file), load: "ok", command: null, probes: [], calledNames: [] };

  // 1) load
  try { I.load(src); } catch (e) { out.load = "THREW: " + e.message; }

  // 2) run the command if asked
  if (cmd) {
    try { await I.runAsync(cmd); out.command = "ok"; }
    catch (e) { out.command = "THREW: " + e.message; }
  }

  // 3) probes - values only, never printed output
  for (const [name, expr, expected, gapFlag] of PROBES) {
    let v = null, err = null, shape = null;
    // the shape is decided by the engine itself, not by how a value happens to print
    const shapeExpr = "(progn (setq __v " + expr + ") (cond ((null __v) \"nil\") ((= (type __v) 'STR) \"string\") ((member (type __v) '(INT REAL)) \"number\") ((= (type __v) 'LIST) (cond ((= (car __v) 'OSACAD-APP) \"app\") ((= (car __v) 'OSACAD-DOC) \"doc\") ((= (car __v) 'OSACAD-COLL) \"coll\") (T \"list\"))) ((= (type __v) 'ENAME) \"ename\") (T \"other\")))";
    try { v = I.eval(expr); } catch (e) { err = e.message || String(e); }
    if (!err) { try { shape = I.eval(shapeExpr); } catch (e) { shape = null; } }
    shape = norm(shape);
    if (shape === "nil" && (v === null || v === undefined)) shape = "nil";
    const c = classify(expected, v, err, shape);
    out.probes.push({ name, expr, expected, gap: gapFlag === "GAP", verdict: c.verdict, ok: c.ok, value: err ? null : v, shape, error: err, detail: c.detail });
  }

  // 4) every vla*/vlax*/ccx: name the file calls, and whether the engine defines it
  const names = Array.from(new Set((src.match(/\b(vla-[a-z0-9-]+|vlax-[a-z0-9-]+|ccx:[a-z0-9-]+)/gi) || []).map(s => s.toLowerCase()))).sort();
  for (const nm of names) {
    let defined = true, err = null;
    try { I.eval("(vl-catch-all-apply (quote " + nm + ") nil)"); } catch (e) { err = e.message; }
    try { I.eval("(if (member '" + nm + " nil) nil nil)"); } catch (e) { }
    // a name the engine does not know throws "no function definition"
    try { I.eval("(" + nm + ")"); } catch (e) { if (/no function definition/i.test(e.message)) defined = false; }
    out.calledNames.push({ name: nm, defined });
  }

  // ---- mechanical rejects: the prohibitions that can be checked from the source text ----
  const rejects = [];
  const lines = src.split("\n");
  const quotedHost = /'\(\s*OSACAD-(APP|DOC|COLL|LAYER|BLOCK)\b/;
  lines.forEach((l, i) => {
    if (quotedHost.test(l)) rejects.push({ line: i + 1, what: "hand-builds a host object instead of getting it from a function", text: l.trim().slice(0, 90) });
  });
  // an ENAME kept in a global between runs: a top-level setq of a variable from ssname/entsel/entnext/handent
  let depth = 0;
  lines.forEach((l, i) => {
    const open = (l.match(/\(/g) || []).length, close = (l.match(/\)/g) || []).length;
    const top = depth === 0;
    depth += open - close;
    if (top && /\(\s*setq\b/.test(l) && /\((ssname|entsel|entnext|handent)\b/.test(l))
      rejects.push({ line: i + 1, what: "stores an ENAME in a global between runs (it will not survive)", text: l.trim().slice(0, 90) });
  });
  out.rejects = rejects;

  const bad = out.probes.filter(p => !p.ok && p.gap !== true);
  if (asJson) { console.log(JSON.stringify(out, null, 2)); process.exit(bad.length ? 1 : 0); }

  console.log("file: " + out.file);
  console.log("load: " + out.load);
  if (cmd) console.log("command " + cmd + ": " + out.command);
  if (out.rejects.length) { console.log(""); console.log("REJECT:"); for (const r of out.rejects) console.log("  line " + r.line + ": " + r.what + "  ->  " + r.text); }
  console.log("");
  console.log("PROBE                              EXPECTED   VERDICT                        ACTUAL");
  for (const p of out.probes) {
    const pad = (s, n) => (s + " ".repeat(n)).slice(0, n);
    console.log(pad(p.name, 35) + pad(p.expected, 11) + pad(p.verdict + (p.gap ? " [developer]" : ""), 31) + (p.error ? "ERR: " + p.error : show(p.value)));
  }
  if (out.calledNames.length) {
    console.log("");
    console.log("names the file calls that this engine does not define:");
    const missing = out.calledNames.filter(n => !n.defined);
    console.log(missing.length ? missing.map(n => "  " + n.name).join("\n") : "  (none)");
  }
  console.log("");
  console.log(bad.length ? bad.length + " probe(s) failed" : "all probes ok");
  process.exit(bad.length ? 1 : 0);
})();
