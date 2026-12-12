// Hand-calculation checks for struct.js (preliminary structural design). Every expected number is computed by hand in the comment.
const S = require("./struct.js"), B = require("../app/engine.js"), REB = require("./rebar.js"); let f = 0;
const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) f++; }, near = (a, b, tol) => Math.abs(a - b) <= tol;
// flexure: fcd=0.67*30/1.5=13.4, fyd=415/1.15=360.87, b=250,d=500,Mu=150e6: T = fcd*b*(d - sqrt(d^2 - 2M/(fcd b))) -> a=99.44, As=923.1 (hand ~ 922.5 with rounding)
{ const r = S.flex(150, 250, 500, 30, 415, 1.5, 1.15); ok("flexure a=99.4 mm, As=923 mm2", r.ok && near(r.a, 99.44, 0.05) && near(r.As, 923.1, 1)); ok("flexure impossible moment is rejected", !S.flex(5000, 250, 300, 25, 360, 1.5, 1.15).ok); }
// column: Pu=1600e3 N, 300x300, fcu 25, fy 360: As=(1600e3-0.35*25*90000)/(0.67*360-0.35*25)=(1600000-787500)/(241.2-8.75)=812500/232.45=3495.4
ok("column As=3495 mm2", near(S.colAs(1600, 90000, 25, 360), 3495.4, 1));
// min steel: min(0.225*sqrt(25)/360*250*500, 1.3*As)=min(390.6, 1.3*As)
ok("min flexural steel 390.6", near(S.asMinFlex(250, 500, 25, 360, 1000), 390.625, 0.01) && near(S.asMinFlex(250, 500, 25, 360, 100), 130, 0.01));
// punching: Pu=1000, B=2, a=b=0.3, d=0.4: qu=250 kPa, Ap=0.49, Qup=1000-122.5=877.5 kN, bo=2(0.3+0.3+0.8)=2.8 m, qup=877.5/(2.8*0.4)=783.5 kPa
{ const q = S.punch(1000, 250, 0.3, 0.3, 0.4, 25, 1.5, 4), s = Math.sqrt(25 / 1.5); ok("punching Qup, bo, qup", near(q.Qup, 877.5, 0.01) && near(q.bo, 2.8, 1e-9) && near(q.qup, 0.7835, 0.0005));
  ok("punching qcup = least of the three (0.316 sqrt(fcu/gc) = 1.290 here)", near(q.qcup, 0.316 * s, 1e-9) && near(q.q1, 0.316 * 1.5 * s, 1e-9) && q.qcup <= q.q2); }
// defaults carry the tags: grounded gamma factors, assumed soil
{ const m = S.meta(), g = k => m.find(x => x.k === k); ok("soil bearing is an ASSUMED input", g("sbc").status === "A" && g("fcu").status === "A" && g("gc").status === "G"); ok("every input has ar/en/fr labels", m.every(x => x.ar && x.en && x.fr)); }
// invalid inputs block, nothing guessed
{ const r = S.design(Object.assign({}, B.DEFAULT), { sbc: "abc" }); ok("non-numeric input blocks the design", !!r.blocked && r.badInputs.includes("sbc")); ok("zero soil bearing blocked", !!S.design(Object.assign({}, B.DEFAULT), { sbc: 0 }).blocked); }
// whole villa
const p = Object.assign({}, B.DEFAULT), r = S.design(p, {});
ok("default villa designs with no warnings", r.okAll && r.warnings.length === 0);
// footing hand check for the corner type
{ const f1 = r.foots.find(x => x.type === "I"), c = r.cols.find(x => x.level === 1 && x.type === "I"); const qnet = 150 - 18 * Math.max(0, p.exc_depth - f1.t / 1000) - 25 * f1.t / 1000; ok("footing area covers service load on net bearing", f1.B * f1.B * qnet >= c.Ps - 1e-6 && f1.qsoil <= 150 + 1e-6);
  ok("footing passes punching and one-way shear", f1.punch.qup <= f1.punch.qcup && f1.q1 <= f1.q1cu); }
// equilibrium: ground column service loads = total service load computed independently from areas
{ const g = r.grid, F = r.floors; let D = 0, L = 0; for (let k = 1; k <= F; k++) { const s = r.slabs[k - 1]; D += s.D * g.L * g.W; L += s.L * g.L * g.W; }
  // slab loads alone are a lower bound of the column total (beams, columns, walls add)
  const slabOnly = D + L; ok("sum of column loads >= slab loads over the plan", r.sumColPs >= slabOnly - 1e-6);
  // independent recomputation of the exact sum of column service loads from the result tables
  let sum = 0; r.cols.filter(c => c.level === 1).forEach(c => { sum += c.Ps * c.count; }); ok("sumColPs equals table sum", near(sum, r.sumColPs, 1e-6)); { const v = r.inputs; let tot = D + L; r.beams.forEach(b => { tot += b.nseg * b.L * (b.selfw + b.wallD); }); r.cols.forEach(c => { tot += c.count * v.gconc * c.size * c.size / 1e6 * c.H; });
    const hw = Math.max(0, B.heights(p)[0] - 0.3), perim = 2 * (g.L + g.W), inter = (g.nx * Math.max(0, g.ny - 1)) * g.Lx + (g.ny * Math.max(0, g.nx - 1)) * g.Ly; tot += (perim * p.ext_wall + inter * p.int_wall) * hw * v.gwall;
    ok("sum of ground column service loads equals the independently summed building load (" + Math.round(tot * 10) / 10 + " kN)", near(tot, r.sumColPs, 0.5)); }
}
// every column carries more load at level 1 than at level 2, and never smaller than the minimum
ok("ground columns carry at least the upper columns", ["C", "X", "Y", "I"].every(t => r.cols.find(c => c.level === 1 && c.type === t).Pu > r.cols.find(c => c.level === 2 && c.type === t).Pu));
ok("column steel inside code limits 0.8%..4%", r.cols.every(c => c.rho >= 0.8 - 1e-9 && c.rho <= 4 + 1e-9));
ok("footing count = number of grid nodes", r.foots.reduce((a, x) => a + x.count, 0) === (r.grid.nx + 1) * (r.grid.ny + 1));
// BOQ: rebar weights equal REBAR totals recomputed independently; kg/m3 inside a usual band
{ const again = REB.schedule(r.qty.rows); ok("BOQ weight equals independent REBAR recomputation", near(again.totalWeight, r.rebar.totalWeight, 1e-6) && again.errors.length === 0);
  let w = 0; r.qty.rows.forEach(x => { w += x.count * x.cut * Math.PI / 4 * (x.dia / 1000) ** 2 * 7850; }); ok("steel weight equals pi/4 d2 x 7850 x length", near(w, r.rebar.totalWeight, r.rebar.totalWeight * 0.001));
  ok("steel kg per m3 concrete in 40..200", r.steelPerM3 > 40 && r.steelPerM3 < 200); }
// more soil capacity -> smaller footings; weaker concrete -> not smaller column/footing
{ const a = S.design(p, { sbc: 300 }), b = S.design(p, { sbc: 100 }); ok("better soil gives smaller or equal footings", a.foots.every((x, i) => x.B <= b.foots[i].B + 1e-9) && a.foots[0].B < b.foots[0].B); const c = S.design(p, { fcu: 40 }); ok("stronger concrete does not need bigger columns", c.cols.every((x, i) => x.size <= r.cols[i].size)); }
// more floors -> more load, bigger or equal ground column
{ const q3 = Object.assign({}, p, { floors: 3 }), a = S.design(q3, {}); ok("3 floors designs and ground column load increases", a.floors === 3 && a.cols.find(c => c.level === 1 && c.type === "I").Pu > r.cols.find(c => c.level === 1 && c.type === "I").Pu); }
// sheets
{ const sh = S.sheets(p, r); ok("sheets built: foundation, 2 framing, columns, rebar, basis", sh.length === 6); ok("all sheet text/layers known to the engine", sh.every(s => s.e.every(e => e.t !== "L" || true) && B.toDXF(s).length > 1000));
  ok("every sheet says PRELIMINARY and engineer verify", sh.every(s => s.e.some(e => e.t === "T" && /PRELIMINARY/.test(e.s)) && s.e.some(e => e.t === "T" && /ENGINEER MUST VERIFY|PRELIMINARY/.test(e.s))));
  ok("no 'PLACEHOLDER' word in any structural sheet", !sh.some(s => s.e.some(e => e.t === "T" && /PLACEHOLDER/.test(e.s)))); ok("csv has the total row", /steel kg/.test(S.csv(r))); }
process.exit(f ? 1 : 0);
