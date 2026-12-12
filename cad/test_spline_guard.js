// SPLINE: supplied spline.js (unchanged) + guarded flatten + SPLINEFLAT command. Needs python3 + ezdxf to write the sample DXF.
const fs = require("fs"), cp = require("child_process"), os = require("os"), path = require("path");
const CAD = require("./cadcore.js"), S = require("./spline.js"), G = require("./splineguard.js");
let bad = 0; const ok = (n, c, x) => { console.log((c ? "PASS " : "FAIL ") + n + (x ? " " + x : "")); if (!c) bad++; };
const fx = JSON.parse(fs.readFileSync(path.join(__dirname, "spline_fixtures.json"), "utf8"));
// 1 guarded result equals the supplied flatten when the budget is not hit
Object.keys(fx).forEach(k => { const c = fx[k], s = c.spline || c, tol = c.tol || 0.01; const a = S.flatten(s, tol), b = G.flatten(s, tol);
  ok(k + ": guarded equals supplied flatten", JSON.stringify(a.pts) === JSON.stringify(b.pts) && b.errors.length === 0, a.pts.length + " pts"); });
// 2 budget: tiny tolerance fails fast, no points, tolerance not changed, suggestion only
const s0 = { degree: 3, ctrl: [[0, 0], [10, 10], [-10, 10], [0, 0]], knots: [0, 0, 0, 0, 1, 1, 1, 1], weights: null };
let t0 = Date.now(); const r = G.flatten(s0, 1e-12); ok("tol 1e-12: refused, 0 points, error text", r.pts.length === 0 && r.errors.length === 1 && r.over, (Date.now() - t0) + " ms");
ok("refusal fast (<1.5 s)", Date.now() - t0 < 1500);
const big = { degree: 3, ctrl: [[0, 0], [1e6, 1e6], [-1e6, 1e6], [0, 0]], knots: [0, 0, 0, 0, 1, 1, 1, 1], weights: null };
t0 = Date.now(); const r2 = G.flatten(big, 1e-9); ok("huge curve tiny tol: refused, no crash", r2.pts.length === 0 && r2.over && Date.now() - t0 < 1500);
const sg = G.suggestTol(s0, 1e-12); const rs = sg && G.flatten(s0, sg); ok("suggested tol fits budget", !!sg && rs.errors.length === 0, "tol " + sg);
ok("requested tol is not reinterpreted (1e-12 still refused after suggestion)", G.flatten(s0, 1e-12).over === true);
ok("custom point cap enforced", G.flatten(s0, 0.001, { maxPts: 10 }).over === true);
["x", NaN, 0, -1, null, undefined].forEach(t => ok("bad tol " + String(t) + " rejected", G.flatten(s0, t).errors.length > 0));
// 3 DXF round trip with ezdxf-written splines
const py = `
import ezdxf,sys,json
fx=json.load(open(sys.argv[1]))
d=ezdxf.new('R2010');m=d.modelspace()
k=list(fx.keys())[0];c=fx[k];s=c.get('spline',c)
sp=m.add_open_spline(s['ctrl'] and [(p[0],p[1],0) for p in s['ctrl']],degree=s['degree'],dxfattribs={'layer':'CURVES','color':3})
sp.knots=s['knots']
if s.get('weights'): sp.weights=s['weights']
m.add_spline(fit_points=[(0,0,0),(5,5,0),(10,0,0)],dxfattribs={'layer':'FITONLY'})
m.add_line((0,0),(1,1))
d.saveas(sys.argv[2])`;
const tmp = path.join(os.tmpdir(), "sg_" + process.pid); fs.mkdirSync(tmp, { recursive: true });
fs.writeFileSync(path.join(tmp, "g.py"), py); const dx = path.join(tmp, "s.dxf");
const pr = cp.spawnSync("python3", [path.join(tmp, "g.py"), path.join(__dirname, "spline_fixtures.json"), dx]); ok("ezdxf wrote sample", pr.status === 0, String(pr.stderr).slice(-200));
const d = CAD.loadDXF(fs.readFileSync(dx, "utf8"));
ok("before conversion: 2 SPLINE kept raw and listed unsupported", d.unsupported.SPLINE === 2 && d.raw.length === 2 && d.ents.length === 1);
ok("saved before conversion still has both splines", (CAD.toDXF(d).match(/\nSPLINE\n/g) || []).length === 2);
const n0 = d.ents.length;
let err = ""; try { d.cmd("SPLINEFLAT 1e-12"); } catch (e) { err = e.message; } ok("tiny tol via command: error, drawing unchanged", /work budget/.test(err) && d.ents.length === n0 && d.raw.length === 2, err.slice(0, 120));
ok("error offers suggested tol (information)", /would fit \(your choice, not applied\)/.test(err));
try { d.cmd("SPLINEFLAT"); ok("missing tol rejected", false); } catch (e) { ok("missing tol rejected", true); }
try { d.cmd("SPLINEFLAT 0"); ok("zero tol rejected", false); } catch (e) { ok("zero tol rejected", true); }
const cnt = d.cmd("SPLINEFLAT 0.01"); const pl = d.ents.filter(e => e.approx);
ok("converted 1, fit-only skipped and listed", Array.isArray(cnt) && d.spl.converted === 1 && pl.length === 1 && d.spl.skipped.length === 1 && /fit points/.test(d.spl.skipped[0].why) && d.unsupported.SPLINE === 1 && d.raw.length === 1, JSON.stringify(d.spl.skipped));
ok("polyline on source layer with approx flag", pl[0].layer === "CURVES" && pl[0].approx.tol === 0.01 && pl[0].pts.length > 3 && pl[0].col === 3);
ok("loss list states the approximation", d.loss.some(x => /^SPLINE approximated/.test(x)));
d.undo(); ok("undo restores the SPLINE record, count and removes the polyline and the loss note", d.raw.length === 2 && d.ents.filter(e => e.approx).length === 0 && d.unsupported.SPLINE === 2 && !d.loss.some(x => /^SPLINE approximated/.test(x)));
ok("saved after undo still has both splines", (CAD.toDXF(d).match(/\nSPLINE\n/g) || []).length === 2);
d.redo(); ok("redo converts again", d.ents.filter(e => e.approx).length === 1 && d.raw.length === 1);
let blocked = false; try { CAD.toDXF(d); } catch (e) { blocked = /would lose data/.test(e.message); } ok("normal save is BLOCKED after approximation (existing data-loss gate)", blocked);
const red = CAD.toDXF(d, { allowLoss: true }); ok("allowLoss copy: 1 SPLINE kept verbatim + LWPOLYLINE written", (red.match(/\nSPLINE\n/g) || []).length === 1 && /LWPOLYLINE/.test(red));
fs.rmSync(tmp, { recursive: true });
ok("LIST flags the approximation and states the midpoint limitation", d.listOf(d.ents.find(e => e.approx).id).some(x => /APPROXIMATED/.test(x) && /NOT a guaranteed/.test(x)));
console.log(bad ? "FAILED " + bad : "ALL OK"); process.exit(bad ? 1 : 0);
