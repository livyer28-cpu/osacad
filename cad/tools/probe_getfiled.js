// F10: getfiled must ask the host for a file name instead of failing after the user has answered everything.
// Written to fail on the 0.31.329 code, where getfiled throws "getfiled is not supported".
// The engine's eval returns display text, so every check is made inside LISP and the display result is compared.
const L = require(require("path").join(__dirname, "..", "lisp.js"));
let bad = 0, n = 0;
const ok = (nm, c, extra) => { n++; if (!c) { bad++; console.log("FAIL " + nm + (extra ? " :: " + extra : "")); } };

const done = [];
const H = { getfiled: (title, name, ext, flag) => (name || "drawing") + (ext ? "." + ext : ""), fileDone: (p, t) => done.push(p) };
const I = L.create(H);
const run = src => { try { return { r: I.eval(src) }; } catch (e) { return { err: e.message }; } };

const a = run('(wcmatch (getfiled "Save stakeout CSV" "stakeout_points" "csv" 1) "stakeout_points.csv")');
ok("getfiled answers the name and extension that were asked for", !a.err && a.r === "T", a.err || JSON.stringify(a.r));

const b = run('(progn (setq f (open (getfiled "Save" "points" "csv" 1) "w")) (write-line "10,20" f) (close f) (list (length done)))');
ok("what it returns opens, writes and closes", !b.err && done.length === 1 && done[0] === "points.csv", (b.err || "") + JSON.stringify(done));

// a host that refuses the dialog gets nil, so (if fn ...) still takes its own branch
const I2 = L.create({ getfiled: () => null });
const d = (() => { try { return { r: I2.eval('(if (getfiled "Save" "x" "csv" 1) "got-a-name" "declined")') }; } catch (e) { return { err: e.message }; } })();
ok("a host that declines answers nil", !d.err && d.r === "\"declined\"", d.err || JSON.stringify(d.r));

// with no host support at all the built-in still names the file, because the app's save path asks for the name
const I3 = L.create({});
const e = (() => { try { return { r: I3.eval('(wcmatch (getfiled "Save" "points" "csv" 1) "points.csv")') }; } catch (er) { return { err: er.message }; } })();
ok("no host support still answers a default name", !e.err && e.r === "T", e.err || JSON.stringify(e.r));

// a name that tries to escape is not handed back
const I4 = L.create({ getfiled: () => "../../etc/passwd" });
const f = (() => { try { return { r: I4.eval('(getfiled "Save" "x" "csv" 1)') }; } catch (er) { return { err: er.message }; } })();
ok("a name from the host is held to the same rule as open", !!f.err, JSON.stringify(f.r));

// and the case that started this: the shipped command must get past the line that used to stop it
const g = run('(getfiled "Save stakeout CSV" "stakeout_points" "csv" 1)');
ok("the STAKEEXPORT call site no longer errors", !g.err, g.err);

console.log(bad ? bad + " of " + n + " checks failed" : "all getfiled checks pass");
process.exit(bad ? 1 : 0);
