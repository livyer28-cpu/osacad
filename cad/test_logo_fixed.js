// The header mascot is fixed: one constant, never assigned from user input, storage or a file picker.
const fs = require("fs"); let fail = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) fail++; };
const s = fs.readFileSync(__dirname + "/index.src.html", "utf8").replace(/base64,[A-Za-z0-9+\/=]+/g, "B64");
ok("APPLOGO is declared once, as a const data URL", (s.match(/\bAPPLOGO\s*=/g) || []).length === 1 && /const APPLOGO = "data:image\/png;B64"/.test(s));
/* 0.31.252: the count was pinned at 2 img placements when the app had two screens showing the mascot. There are four
   now (the welcome card, the top bar, the More sheet and the intro logo), all of them `img.src = APPLOGO`, so the number
   itself was the stale part. The invariant the check exists for is kept and tightened: one const, and every other use of
   the name is exactly a `.src = APPLOGO` read - nothing else can reach it. */
const _srcUses = (s.match(/\.src = APPLOGO/g) || []).length, _allUses = (s.match(/APPLOGO/g) || []).length;
ok("APPLOGO is only read as an img src (" + _srcUses + " placements)", _srcUses >= 2 && _allUses === _srcUses + 1);
ok("no storage key for a logo or icon", !/localStorage\.(get|set)Item\(\s*["'][^"']*(logo|icon|mascot)/i.test(s));
const lines = s.split("\n").filter(l => /APPLOGO|applogo/.test(l)); const seg = lines.join("\n").replace(/const APPLOGO = "[^"]*";/, "");
ok("the logo is never looked up by id", !/getElementById\(["']applogo/.test(s) && !/querySelector[^;]*applogo/.test(s));
ok("the two logo statements contain only img setup", seg.split("\n").every(l => !/\.on(click|change)\s*=/.test(l.slice(Math.max(0, l.search(/applogo|APPLOGO/) - 120), l.search(/applogo|APPLOGO/) + 200)) ));
process.exit(fail ? 1 : 0);
