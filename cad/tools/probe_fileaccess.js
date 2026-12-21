// F12: the file-access group. findfile, vl-directory-files and the vl-filename-* family are used by real programs
// to check whether a file is there before loading it. Written to fail on the 0.31.331 code, where every one of
// them throws "not supported".
const L = require(require("path").join(__dirname, "..", "lisp.js"));
let bad = 0, n = 0;
const ok = (nm, c, extra) => { n++; if (!c) { bad++; console.log("FAIL " + nm + (extra ? " :: " + extra : "")); } };

// a host with three saved files, which is what the app can really enumerate (AndroidBridge.listSaved)
const SAVED = ["stakeout_points.csv", "levels.csv", "notes.txt"];
const H = {
  findfile: nm => { const b = String(nm || "").split(/[\\/]/).pop(); return SAVED.find(x => x.toLowerCase() === b.toLowerCase()) || null; },
  directoryFiles: (pat, mode) => { const p = String(pat || "*").toUpperCase(); const re = new RegExp("^" + p.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$", "i"); return SAVED.filter(x => re.test(x)); }
};
const I = L.create(H);
const run = src => { try { return { r: I.eval(src) }; } catch (e) { return { err: e.message }; } };
const t = (nm, src, want) => { const r = run(src); ok(nm, !r.err && r.r === want, r.err || JSON.stringify(r.r)); };

t("findfile answers a file that is there", '(findfile "stakeout_points.csv")', '"stakeout_points.csv"');
t("findfile answers a name case-insensitively", '(findfile "LEVELS.CSV")', '"levels.csv"');
t("findfile answers nil for a file that is not there", '(findfile "nothing.csv")', "nil");
t("vl-directory-files lists what is saved", '(length (vl-directory-files nil "*.csv"))', "2");
t("vl-directory-files honours the pattern", '(length (vl-directory-files nil "*.txt"))', "1");
t("vl-directory-files with * lists everything", '(length (vl-directory-files nil "*"))', "3");

// the vl-filename-* family is string work, no host needed
t("vl-filename-base drops the extension", '(vl-filename-base "C:\\\\temp\\\\out.csv")', '"out"');
t("vl-filename-extension answers the extension", '(vl-filename-extension "out.csv")', '".csv"');
t("vl-filename-extension answers nil when there is none", '(vl-filename-extension "out")', "nil");
t("vl-filename-directory answers the folder it was given", '(vl-filename-directory "C:\\\\temp\\\\out.csv")', '"C:\\\\temp\\\\"');
t("vl-filename-directory answers empty when there is none", '(vl-filename-directory "out.csv")', '""');
const m1 = run('(vl-filename-mktemp "osacad")'), m2 = run('(vl-filename-mktemp "osacad")');
ok("vl-filename-mktemp answers a name", !m1.err && /"osacad/.test(String(m1.r)), m1.err || JSON.stringify(m1.r));
ok("two calls do not collide", !m1.err && !m2.err && m1.r !== m2.r, JSON.stringify([m1.r, m2.r]));

// things we cannot do are refused out loud, not answered as if they worked
const d = run('(vl-file-delete "levels.csv")');
ok("vl-file-delete refuses and says why", !!d.err && /delete|not available/i.test(d.err), d.err || JSON.stringify(d.r));
t("vl-file-directory-p answers nil: this app has no folders", '(vl-file-directory-p "C:\\\\temp")', "nil");

// a host that offers no file access at all still answers honestly rather than throwing
const I2 = L.create({});
const e = (() => { try { return { r: I2.eval('(findfile "x.csv")') }; } catch (er) { return { err: er.message }; } })();
ok("with no host support findfile answers nil", !e.err && e.r === "nil", e.err || JSON.stringify(e.r));

console.log(bad ? bad + " of " + n + " checks failed" : "all file-access checks pass");
process.exit(bad ? 1 : 0);
