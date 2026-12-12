// The header mascot is fixed: one constant, never assigned from user input, storage or a file picker.
const fs = require("fs"); let fail = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) fail++; };
const s = fs.readFileSync(__dirname + "/index.src.html", "utf8").replace(/base64,[A-Za-z0-9+\/=]+/g, "B64");
ok("APPLOGO is declared once, as a const data URL", (s.match(/\bAPPLOGO\s*=/g) || []).length === 1 && /const APPLOGO = "data:image\/png;B64"/.test(s));
ok("APPLOGO is only read as an img src (2 uses)", (s.match(/\.src = APPLOGO/g) || []).length === 2 && (s.match(/APPLOGO/g) || []).length === 3);
ok("no storage key for a logo or icon", !/localStorage\.(get|set)Item\(\s*["'][^"']*(logo|icon|mascot)/i.test(s));
const lines = s.split("\n").filter(l => /APPLOGO|applogo/.test(l)); const seg = lines.join("\n").replace(/const APPLOGO = "[^"]*";/, "");
ok("the logo is never looked up by id", !/getElementById\(["']applogo/.test(s) && !/querySelector[^;]*applogo/.test(s));
ok("the two logo statements contain only img setup", seg.split("\n").every(l => !/\.on(click|change)\s*=/.test(l.slice(Math.max(0, l.search(/applogo|APPLOGO/) - 120), l.search(/applogo|APPLOGO/) + 200)) ));
process.exit(fail ? 1 : 0);
