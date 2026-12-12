// Levelling correction: equal share of the misclosure per row, applied only when asked. Hand-computed.
const T = require("./trades.js"); let fail = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) fail++; };
const txt = "1.500,0.800\n1.200,1.700\n0.900,1.100";
const near = (a, b) => Math.abs(a - b) < 1e-9;
const r0 = T.levelling(txt, "100", "100.030", "");
ok("unchanged without request: end RL 100, misclosure -0.03, no adjusted list", near(r0.endRL, 100) && near(r0.misclosure, -0.03) && r0.adjusted === undefined);
const r = T.levelling(txt, "100", "100.030", "", "yes");
ok("raw RLs 100.7, 100.2, 100.0", r.adjusted && near(r.adjusted[0].raw, 100.7) && near(r.adjusted[1].raw, 100.2) && near(r.adjusted[2].raw, 100.0));
ok("corrections +0.01, +0.02, +0.03", near(r.adjusted[0].corr, 0.01) && near(r.adjusted[1].corr, 0.02) && near(r.adjusted[2].corr, 0.03));
ok("adjusted RLs 100.71, 100.22, 100.03 and last equals typed closing RL", near(r.adjusted[0].rl, 100.71) && near(r.adjusted[1].rl, 100.22) && near(r.adjusted[2].rl, 100.03));
ok("method note says it was applied because asked", /because you asked/.test(r.corrNote));
const rn = T.levelling(txt, "100", "", "", "yes");
ok("asked but closing RL missing: no correction, blocked note", rn.adjusted === undefined && /closing RL/.test(rn.corrBlocked));
ok("blank request value: no correction", T.levelling(txt, "100", "100.03", "", "").adjusted === undefined);
ok("any other word is refused, not guessed", T.levelling(txt, "100", "100.03", "", "maybe").adjusted === undefined && /yes/.test(T.levelling(txt, "100", "100.03", "", "maybe").corrBlocked));
ok("tolerance judgement still independent: typed 0.05 passes", T.levelling(txt, "100", "100.03", "0.05", "yes").withinTolerance === true);
process.exit(fail ? 1 : 0);
