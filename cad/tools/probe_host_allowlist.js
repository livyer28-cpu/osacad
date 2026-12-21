// F9: the engine must not hand the app arbitrary command text or an arbitrary path.
// Written to fail on the 0.31.327 code, where osacad-cmd forwards any string and open accepts any path.
const L = require(require("path").join(__dirname, "..", "lisp.js"));
let bad = 0, n = 0;
const ok = (nm, c, extra) => { n++; if (!c) { bad++; console.log("FAIL " + nm + (extra ? " :: " + extra : "")); } };
const calls = [], done = [];
const host = { cmd: s => { calls.push(String(s)); return 1; }, fileDone: (p, t) => { done.push([p, t]); } };
const I = L.create(host);
const run = src => { calls.length = 0; try { const r = I.eval(src); return { r, err: null }; } catch (e) { return { r: null, err: e.message }; } };

// a real command still goes through
const a = run('(osacad-cmd "LINE 0,0 1,1")');
ok("a known app command reaches the host", !a.err && calls.length === 1 && /^LINE /.test(calls[0]), a.err || JSON.stringify(calls));

// text that is not one of the app's commands never reaches it
for (const t of ['SHELL rm -rf /', 'OPEN C:\\Windows\\x.dwg', 'SAVEAS /sdcard/x.dwg', 'QUIT', '']) {
  const r = run('(osacad-cmd "' + t.replace(/\\/g, "\\\\") + '")');
  ok("refused and not forwarded: " + (t || "(empty)"), !!r.err && calls.length === 0, (r.err || "no error") + " / forwarded " + calls.length);
}

// the verb is matched case-insensitively and the rest of the line is passed through untouched
const b = run('(osacad-cmd "line 0,0 2,2")');
ok("a lower-case verb is accepted", !b.err && calls.length === 1 && calls[0] === "line 0,0 2,2", b.err || JSON.stringify(calls));

// paths: the app is given a bare file name, never a path
const c = run('(open "notes.csv" "w")');
ok("a plain name opens", !c.err, c.err);
const d = run('(close ' + (c.r ? c.r : '""') + ')');
ok("closing writes the bare name", !d.err && done.length === 1 && done[0][0] === "notes.csv", d.err || JSON.stringify(done.map(x => x[0])));

done.length = 0;
const e1 = run('(open "C:/temp/out.csv" "w")');
ok("a drive path is accepted but only the file name is handed over", !e1.err, e1.err);
if (!e1.err) run('(close ' + e1.r + ')');
ok("the host saw out.csv, not the path", done.length === 1 && done[0][0] === "out.csv", JSON.stringify(done.map(x => x[0])));

for (const p of ['../../secret.txt', '..\\..\\secret.txt', '/etc/passwd', '', '.']) {
  const r = run('(open "' + p.replace(/\\/g, "\\\\") + '" "w")');
  ok("refused: " + (p || "(empty)"), !!r.err, r.err || "accepted");
}

// the command list is asked for: a host that declares one may add commands, and still gets nothing it did not declare
{
  const seen = [];
  const h2 = { cmd: x => { seen.push(String(x)); return 1; }, commands: () => ["LINE", "DXFOUT"] };
  const I2 = L.create(h2);
  const r1 = (() => { try { return { v: I2.eval('(osacad-cmd "DXFOUT /tmp/x.dxf")') }; } catch (e) { return { err: e.message }; } })();
  ok("a command the host declares is accepted", !r1.err && seen.length === 1, r1.err || JSON.stringify(seen));
  const r2 = (() => { try { return { v: I2.eval('(osacad-cmd "SHELL rm -rf /")') }; } catch (e) { return { err: e.message }; } })();
  ok("a command neither list has is still refused", !!r2.err && seen.length === 1, (r2.err || "accepted") + " / forwarded " + seen.length);
}
// a host that declares nothing gets the built-in list
{
  const seen = [];
  const I3 = L.create({ cmd: x => { seen.push(String(x)); return 1; } });
  const r1 = (() => { try { return { v: I3.eval('(osacad-cmd "LINE 0,0 1,1")') }; } catch (e) { return { err: e.message }; } })();
  ok("with no declared list the built-in list still works", !r1.err && seen.length === 1, r1.err);
  const r2 = (() => { try { return { v: I3.eval('(osacad-cmd "SAVEAS /sdcard/x.dwg")') }; } catch (e) { return { err: e.message }; } })();
  ok("with no declared list a foreign command is still refused", !!r2.err && seen.length === 1, (r2.err || "accepted") + " / forwarded " + seen.length);
}
// the declared list must match the commands the app really switches on, or the two drift apart silently
{
  const fs2 = require("fs"), path2 = require("path");
  const src = fs2.readFileSync(path2.join(__dirname, "..", "cadcore.js"), "utf8");
  const body = src.slice(src.indexOf("\n  cmd(s) {"));
  const cases = new Set([...body.slice(0, body.indexOf("default:")).matchAll(/case "([A-Z0-9_]+)"/g)].map(m => m[1]));
  const declared = new Set(require(path2.join(__dirname, "..", "cadcore.js")).Doc.prototype.commands.call({}));
  const missing = [...cases].filter(c => !declared.has(c));
  const extra = [...declared].filter(c => !cases.has(c));
  ok("the declared command list matches the switch in cmd()", missing.length === 0 && extra.length === 0, "only in the switch: " + missing.join(",") + " / only declared: " + extra.join(","));
}

console.log(bad ? bad + " of " + n + " checks failed" : "all host allow-list checks pass");
process.exit(bad ? 1 : 0);
