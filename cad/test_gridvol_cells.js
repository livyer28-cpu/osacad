// The grid is a set of LEVEL points, so a grid of R rows x C columns of levels holds (R-1) x (C-1) cells.
// Osama read "2" on a 2 x 3 grid as the row count; these checks pin the real rule and the volumes that go with it.
const G = require("./gridvol.js");
let pass = 0, fail = 0;
const ck = (n, c, x) => { if (c) { pass++; console.log("PASS " + n); } else { fail++; console.log("FAIL " + n + (x ? " :: " + x : "")); } };
const d = (rows, dx, dy) => G.derive({ dx: dx || 10, dy: dy || 10, level: 100, rows: rows });

let r = d([[101, 102, 103], [103, 104, 105]]);
ck("2 rows x 3 columns of levels is 2 cells, not 6", r.out.cells === 2, JSON.stringify(r.out));
ck("2 rows x 3 columns: area 200 m2 for 10 x 10 cells", r.out.area === 200, String(r.out.area));
ck("2 rows x 3 columns: cut 600 m3, the two cells mean 2.5 and 3.5 m deep", r.out.cut === 600 && r.out.fill === 0, JSON.stringify({ cut: r.out.cut, fill: r.out.fill }));

r = d([[101, 102, 103, 104], [103, 104, 105, 106], [105, 106, 107, 108]]);
ck("3 rows x 4 columns of levels is 6 cells", r.out.cells === 6, String(r.out.cells));
ck("3 rows x 4 columns: area 600 m2", r.out.area === 600, String(r.out.area));

r = d([[101, 102], [103, 104]]);
ck("2 rows x 2 columns of levels is 1 cell", r.out.cells === 1 && r.out.area === 100, JSON.stringify({ c: r.out.cells, a: r.out.area }));

r = d([[101, 102, 103], [103, 104, 105]], 5, 4);
ck("cell size scales the area and the volume together", r.out.cells === 2 && r.out.area === 40 && Math.abs(r.out.cut - 120) < 1e-9, JSON.stringify({ a: r.out.area, cut: r.out.cut }));

const bad = G.derive({ dx: 10, dy: 10, level: 100, rows: [[1]] });
ck("one row of levels is refused, a cell needs two", bad.out === null && bad.errors.length > 0, JSON.stringify(bad.errors));

console.log("RESULT failed=" + fail + " total=" + (pass + fail));
process.exit(fail ? 1 : 0);
