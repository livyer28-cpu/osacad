/* 0.31.278: the plan generator's `units` keyword accepts the Arabic names and hands the engine the Latin code. */
const P = require("./plangen.js"); let bad = 0;
const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) bad++; };
const run = u => P.parse("units " + u + "\nwall 0.2\ntext 0.25\nroom living 0 0 400 300", {});
for (const [ar, code] of [["م", "m"], ["سم", "cm"], ["مم", "mm"], ["متر", "m"], ["سنتيمتر", "cm"], ["مليمتر", "mm"]]) {
  const r = run(ar);
  ok("units " + ar + " is read as " + code, r.cfg.units === code && !r.errors.some(e => /units must be/.test(e)));
}
const latin = run("m"), arabic = run("م");
ok("the arabic and latin names produce the same model", JSON.stringify(latin.cfg) === JSON.stringify(arabic.cfg));
ok("a genuinely unknown unit is still refused", run("furlong").errors.some(e => /units must be/.test(e)));
process.exit(bad ? 1 : 0);
