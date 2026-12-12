// segInt numerical limits: absolute EPS (1e-9) on the cross product |r||s|sin(angle).
const C = require("./cadcore.js"); let f = 0;
const ok = (n, c) => { if (!c) { f++; console.log("FAIL " + n); } else console.log("ok " + n); };
const near = (p, x, y, t) => p && Math.abs(p[0] - x) < t && Math.abs(p[1] - y) < t;
ok("normal crossing", near(C.segInt([[0, 0], [1, 1]], [[0, 1], [1, 0]]), .5, .5, 1e-12));
ok("0.1 unit crossing", near(C.segInt([[0, 0], [.1, .1]], [[0, .1], [.1, 0]]), .05, .05, 1e-12));
ok("0.001 unit crossing", near(C.segInt([[0, 0], [.001, .001]], [[0, .001], [.001, 0]]), .0005, .0005, 1e-12));
ok("large 1e6 crossing", near(C.segInt([[0, 0], [1e6, 1e6]], [[0, 1e6], [1e6, 0]]), 5e5, 5e5, 1e-3));
ok("1e-5 unit segments are below the limit (null, documented)", C.segInt([[0, 0], [1e-5, 1e-5]], [[0, 1e-5], [1e-5, 0]]) === null);
ok("parallel returns null", C.segInt([[0, 0], [1, 0]], [[0, 1], [1, 1]]) === null);
ok("collinear overlap returns null (by design)", C.segInt([[0, 0], [2, 0]], [[1, 0], [3, 0]]) === null);
ok("endpoint touch found", near(C.segInt([[0, 0], [1, 0]], [[1, 0], [1, 1]]), 1, 0, 1e-9));
process.exit(f ? 1 : 0);
