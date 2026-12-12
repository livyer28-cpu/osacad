// Round column: geometry from typed diameter and height only; nothing board-based is invented.
const T = require("./trades.js"); let fail = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) fail++; };
const cat = { timber: [], board: [] }; const get = (R, k) => (R.derived.find(d => d.k === k) || {}).v;
const R = T.derive("column", { shape: "round", mark: "C1", count: "2", d: "400", height: "3000" }, cat);
ok("concrete 2 x pi x 0.2^2 x 3 = 0.754 m3", get(R, "concrete") === 0.754 && Math.abs(R.concrete - 2 * Math.PI * 0.04 * 3) < 1e-12);
ok("form area 2 x pi x 0.4 x 3 = 7.54 m2", get(R, "formArea") === 7.54 && Math.abs(R.formArea - 2 * Math.PI * 0.4 * 3) < 1e-12);
ok("circumference pi x 400 = 1256.64 mm", get(R, "circumference") === 1256.64);
ok("boards, battens, straps are stated as not computed, no board numbers", R.boardPieces === null && R.timberLines.length === 0 && R.blocked.some(b => /boards, battens, straps/.test(b.out)));
ok("missing diameter blocks everything", T.derive("column", { shape: "round", mark: "C1", count: "2", height: "3000" }, cat).blocked[0].missing.includes("d (mm)") && T.derive("column", { shape: "round", mark: "C1", count: "2", height: "3000" }, cat).concrete === null);
ok("zero or negative diameter refused", T.derive("column", { shape: "round", mark: "C", count: "1", d: "0", height: "3000" }, cat).concrete === null && T.derive("column", { shape: "round", mark: "C", count: "1", d: "-5", height: "3000" }, cat).concrete === null);
ok("decimal count refused", T.derive("column", { shape: "round", mark: "C", count: "1.5", d: "400", height: "3000" }, cat).concrete === null);
ok("absurd diameter (6 m) blocked", T.derive("column", { shape: "round", mark: "C", count: "1", d: "6000", height: "3000" }, cat).concrete === null);
const Rc = T.derive("column", { mark: "C2", count: "2", b: "300", h: "400", height: "3000" }, cat);
ok("rectangular column unchanged: concrete 2 x 0.3 x 0.4 x 3 = 0.72", get(Rc, "concrete") === 0.72);
const S = T.summary([R, Rc]);
ok("summary total concrete 0.75398 + 0.72 and total form area 7.5398 (round form area counted, rectangular without a board is blocked as before)", Math.abs(S.totalConcrete - (2 * Math.PI * 0.04 * 3 + 0.72)) < 1e-12 && Math.abs(S.totalForm - 2 * Math.PI * 0.4 * 3) < 1e-12 && S.blocked.some(b => /^C1: /.test(b) && /not computed for round/.test(b)));
process.exit(fail ? 1 : 0);
