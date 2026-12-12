// Slab openings: typed rectangles only. Hand-computed: slab 6000 x 4000 x 150, openings 1000x500 and 800x800.
const T = require("./trades.js"); let fail = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) fail++; };
const cat = T.parseCatalogue("T,B50x100,50,100,4\nB,PLY18,1220,2440,18\n");
const get = (R, k) => (R.derived.find(d => d.k === k) || {}).v;
const base = { mark: "S1", L: "6000", W: "4000", thk: "150" }, c0 = cat || { timber: [], board: [] };
const R0 = T.derive("slab", base, c0); ok("no openings: concrete 6 x 4 x 0.15 = 3.6", get(R0, "concrete") === 3.6);
const R1 = T.derive("slab", Object.assign({}, base, { openings: "500,500,1000,500\n3000,1000,800,800" }), c0);
ok("openings area 0.5 + 0.64 = 1.14 m2", get(R1, "openingArea") === 1.14);
ok("concrete (24 - 1.14) x 0.15 = 3.429", get(R1, "concrete") === 3.429 && Math.abs(R1.concrete - 3.429) < 1e-12);
ok("boards, joists, props blocked with openings", R1.boardPieces === null && R1.props === null && R1.timberLines.length === 0 && R1.blocked.some(b => /boards, joists/.test(b.out)));
ok("outside the slab refused", T.derive("slab", Object.assign({}, base, { openings: "5500,0,1000,500" }), c0).concrete === null);
ok("negative origin refused", T.derive("slab", Object.assign({}, base, { openings: "-1,0,100,100" }), c0).concrete === null);
ok("zero width refused", T.derive("slab", Object.assign({}, base, { openings: "0,0,0,100" }), c0).concrete === null);
ok("three values refused", T.derive("slab", Object.assign({}, base, { openings: "0,0,100" }), c0).concrete === null);
ok("text value refused", T.derive("slab", Object.assign({}, base, { openings: "0,0,abc,100" }), c0).concrete === null);
ok("overlap refused (no double deduction)", T.derive("slab", Object.assign({}, base, { openings: "0,0,1000,1000\n500,500,1000,1000" }), c0).concrete === null);
ok("touching edges allowed", T.derive("slab", Object.assign({}, base, { openings: "0,0,1000,1000\n1000,0,1000,1000" }), c0).concrete === 3.3);
ok("opening exactly filling slab accepted: concrete 0", T.derive("slab", Object.assign({}, base, { openings: "0,0,6000,4000" }), c0).concrete === 0);
ok("blank openings text = no openings", get(T.derive("slab", Object.assign({}, base, { openings: "  \n" }), c0), "concrete") === 3.6);
if (cat) { const Rb = T.derive("slab", Object.assign({}, base, { openings: "500,500,1000,500", board: "PLY18", orient: "w" }), c0); ok("soffit area with board typed: 24 - 0.5 = 23.5", get(Rb, "formArea") === 23.5); }
const Rl = T.derive("slab", Object.assign({}, base, { openings: "0,0,100,100\n\n\n5900,0,500,100" }), c0);
ok("error line number is the original line (4), blank lines counted", Rl.blocked[0] && /^opening line 4:/.test(Rl.blocked[0].missing[0]));
const Ro = T.derive("slab", Object.assign({}, base, { openings: "0,0,1000,1000\n\n500,500,1000,1000" }), c0);
ok("overlap message uses original line numbers 1 and 3", Ro.blocked[0] && /^openings 1 and 3 overlap/.test(Ro.blocked[0].missing[0]));
process.exit(fail ? 1 : 0);
