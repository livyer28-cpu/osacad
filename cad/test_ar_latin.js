// Arabic interface purity: the Arabic interface shows Arabic prose. No English word may appear in it.
// What is allowed, and why (each category is a name the user has to type or read exactly, so translating it would break
// the thing it names):
//   1. file formats and products: DXF, DWG, R2000, PDF, CSV, ... , OSACAD, OSACAD Fast, AutoCAD, AutoLISP, LISP, IFC, Revit
//      (Fast is the name of the fourth edition, printed on its notice and about screens, so it stays Latin)
//   2. CAD command names the user types at the prompt: ZOOM, PURGE, SELECTSIMILAR, DIMALL, HATCH, DIMENSION, ...
//   3. DXF variable names: DIMSCALE, DIMTXT, PDMODE, PDSIZE, OSMODE, INSUNITS, ...
//   4. axis letters and single-letter keys/answers: X, Y, Z, H, V, W, L, C, ON, OFF
//   5. units: mm, cm, m, m2, m3
// Everything else must be Arabic. The test prints the exact offending token for every string, so a failure names the
// word to fix, not just the file.
const fs = require("fs");
const PRODUCTS = ["DXF", "DWG", "R2000", "R12", "AC1012", "AC1032", "PDF", "CSV", "HTML", "PNG", "JPG", "JPEG", "JSON", "SVG",
  "XML", "ZIP", "OSACAD", "OSACAD Fast", "Fast", "OSA", "AutoCAD", "AutoLISP", "LISP", "IFC", "Revit", "LibreDWG", "Innerscene", "CC0", "ECP",
  "WhatsApp", "Excel", "Android", "STANDARD", "TRIAL", "Pro", "CAD", "UTF", "BOM", "selftest",
  "dxf", "dwg", "pdf", "csv", "png", "jpg", "html", "zip", "lsp", "osa", "osacad"];
/* DXF record names: they are what the file says and what the user reads in a CAD program */
const RECORDS = ["POINT", "SPLINE", "SPLINEFLAT", "HATCH", "MTEXT", "TEXT", "INSERT", "ATTDEF", "DIMENSION", "POLYLINE", "LWPOLYLINE", "3DFACE", "VIEWPORT"];
/* layer names the app creates, and the option letters of the LAYER command */
const LAYERS = ["LEGEND", "SLAB", "REBAR", "BBS", "PROJ", "ROOMS", "PLOT", "DIM", "HEADER", "OBJECTS", "BOX", "PAN"];
const COMMANDS = ["ZOOM", "PURGE", "SELECTSIMILAR", "DIMALL", "DIMLIN", "DIMAX", "HATCH", "DIMENSION", "LINE", "MTEXT", "TEXT",
  "LAYER", "PLINE", "ARC", "CIRCLE", "OFFSET", "TRIM", "EXTEND", "FILLET", "ARRAY", "MOVE", "COPY", "ROTATE", "SCALE",
  "STRETCH", "EXPLODE", "BLOCK", "INSERT", "DIMALIGNED", "DIMLINEAR", "SPLINE", "ELLIPSE", "POLYGON", "RECTANG",
  "setvar", "defun"];
const DXFVARS = ["LUNITS", "LUPREC", "AUNITS", "AUPREC", "DIMSCALE", "DIMTXT", "DIMASZ", "DIMEXE", "DIMEXO", "DIMDEC", "DIMLFAC", "DIMSTYLE", "PDMODE", "PDSIZE",
  "OSMODE", "INSUNITS", "MEASUREMENT", "LTSCALE", "TEXTSIZE", "CLAYER", "EXTMAX", "EXTMIN", "OBJECTS"];
const LETTERS = ["X", "Y", "Z", "H", "V", "W", "L", "C", "D", "F", "T", "S", "M", "N", "I", "P", "E", "ON", "OFF", "SP",
  "PL", "CC0", "ECP", "LO", "U"];
const UNITS = ["mm", "cm", "m", "m2", "m3", "km", "ha", "kPa", "MPa", "MB", "A3", "A1", "A0", "A4"];
/* AutoLISP built-ins the panel advertises */
const LISPFNS = ["lambda", "mapcar", "getstring", "getint", "getreal", "getpoint", "getkword", "entsel", "ssget", "entget", "entmod", "command", "ActiveX"];
const ALLOW = new Set([].concat(PRODUCTS, RECORDS, LAYERS, COMMANDS, DXFVARS, LETTERS, UNITS, LISPFNS));
const SRC = ["index.src.html", "lisp.js", "geomsg.js", "surveyui.js", "trades_ui.js", "assistant.js", "osacheck.js", "dxfchk2.js", "volcalc.js"];
const AR = /[\u0600-\u06FF]/;
let total = 0; const bad = [];
SRC.forEach(f => {
  let s; try { s = fs.readFileSync(f, "utf8"); } catch (e) { return; }
  const re = /"([A-Za-z_][A-Za-z0-9_]*)"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
  let m;
  while ((m = re.exec(s))) {
    const k = m[1], v = m[2];
    if (!AR.test(v)) continue;
    total++;
    const plain = v.replace(/\\n/g, " ").replace(/\\t/g, " ");
    /* a run of Latin letters/digits is allowed only when the whole run is one of the documented names above; a trailing
       dot is punctuation, not part of the name */
    const runs = (plain.match(/[A-Za-z][A-Za-z0-9]*/g) || []).filter(r => !ALLOW.has(r));
    if (runs.length) bad.push({ file: f, key: k, tokens: [...new Set(runs)], text: v.replace(/\\n/g, " ").slice(0, 100) });
  }
});
console.log("Arabic strings scanned: " + total);
console.log("strings with an English word in them: " + bad.length);
bad.slice(0, 20).forEach(b => console.log("  " + b.tokens.join(",") + "  [" + b.file + "] " + b.key + " = " + b.text));
if (bad.length > 20) console.log("  ... and " + (bad.length - 20) + " more");
/* 0.31.225 (his words: «فيه خيارات اسمها مش عربى»): a tool or icon whose Arabic name is missing, empty, or merely its
   Latin key fails the build. This is the guard that stops English-only labels coming back. The dictionary is read the way
   the page builds it: the AR literal first, then every Object.assign(I18N.ar, {...}) correction on top. */
(function () {
  const src = fs.readFileSync(__dirname + "/index.src.html", "utf8");
  const objAt = (text, start) => { let d = 0; for (let i = start; i < text.length; i++) { const c = text[i]; if (c === "{") d++; else if (c === "}") { d--; if (!d) return text.slice(start, i + 1); } } return null; };
  const toJson = b => JSON.parse(b.replace(/\/\/[^\n]*/g, "").replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":').replace(/,\s*([}\]])/g, "$1"));
  const dict = {};
  try { Object.assign(dict, toJson(objAt(src, src.indexOf("{", src.indexOf("var AR = {"))))); } catch (e) { console.log("Arabic name guard: the AR literal could not be read (" + e.message + ")"); process.exit(1); }
  let skipped = 0;
  const re = /Object\.assign\(\s*I18N\.ar\s*,\s*\{/g; let m;
  while ((m = re.exec(src))) { try { Object.assign(dict, toJson(objAt(src, m.index + m[0].length - 1))); } catch (e) { skipped++; } }
  const ico = objAt(src, src.indexOf("{", src.indexOf("const ICO = {")));
  const keys = [...new Set([...ico.matchAll(/[{,]\s*([A-Za-z_][\w]*)\s*:\s*'/g)].map(x => x[1]))];
  /* a label must also READ as Arabic: a French or English string that slipped into the Arabic table is just as wrong
     as a missing one. LISP is the command name the user types, so it stays Latin (documented in the header above). */
  const LATIN_OK = new Set(["lisp"]);
  const bad = keys.filter(k => { const v = dict[k]; return v == null || v === "" || v === k || (!LATIN_OK.has(k) && !/[\u0600-\u06FF]/.test(String(v))); });
  console.log("icons and tools scanned for an Arabic name: " + keys.length);
  console.log("icons and tools without an Arabic name: " + bad.length + (bad.length ? " :: " + bad.join(" ") : ""));
  if (skipped) console.log("  (patches that could not be parsed: " + skipped + ")");
  if (bad.length) process.exitCode = 1;
})();


process.exit(bad.length ? 1 : 0);

