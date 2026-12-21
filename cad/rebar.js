// Sources checked 2026-11-26: unit weight = pi/4*d^2*7850 kg/m3 (site rule d^2/162 differs about 0.1%): civilengpro.com/how-to-calculate-unit-weight-of-steel, civilpracticalknowledge.com; bend deductions are shape/standard specific (BS 8666 shape-code formulas, rebar.co.uk/bs-8666-2020), so they are supplied, not computed.
// OSACAD rebar quantities. QUANTITY TOOL ONLY: no reinforcement design, no default bend allowances, no default lap lengths.
// Every length, count, bend deduction and stock length is supplied by the user (from the approved bar schedule / drawings).
const REBAR = (function () {
  const STD = [6, 8, 10, 12, 14, 16, 18, 20, 22, 25, 28, 32, 36, 40], DENSITY = 7850; // kg/m3 (standard value for steel)
  const unitW = d => Math.PI / 4 * d * d * 1e-6 * DENSITY; // kg per metre, from diameter in mm
  const r3 = x => Math.round(x * 1000) / 1000, r2 = x => Math.round(x * 100) / 100;
  function parseSegs(s) { if (Array.isArray(s)) return s.map(Number); return String(s == null ? "" : s).split(/[+;\s]+/).filter(Boolean).map(Number); }
  // marks: [{mark, level, member, dia(mm), count, cutMode: "dev" (segs = ONE already-developed cut length from the approved schedule) or "seg" (default: segs = leg lengths, minus bends x deduct per bend), segs, bends, deduct}]
  // Strict numeric parsing: accepts Arabic-Indic digits, rejects empty, NaN, negative, exponent and text.
  function num(v) { if (typeof v === "number") return isFinite(v) ? v : NaN; let t = String(v == null ? "" : v).trim().replace(/[\u0660-\u0669]/g, c => String(c.charCodeAt(0) - 0x660)).replace(/[\u06F0-\u06F9]/g, c => String(c.charCodeAt(0) - 0x6F0)).replace(/[\u066B\u066C]/g, c => c === "\u066B" ? "." : ""); if (!/^\d+(\.\d+)?$/.test(t)) return NaN; return Number(t); }
  // marks: [{mark, level, member, dia (mm), count (whole number), cut (m)}]. cut = the ENGINEER-SUPPLIED FINAL DEVELOPED CUT LENGTH from the approved bar schedule.
  // Leg-sum minus bend-deduction mode is deliberately NOT available: deductions depend on shape code, bend radius, hooks and dimension convention (BS 8666 / the project standard), which this tool does not implement.
  function schedule(marks) {
    const errors = [], warnings = [], rows = [], seen = new Set();
    (marks || []).forEach((m, i) => {
      const id = String(m.mark || "").trim(), tag = "row " + (i + 1) + (id ? " (" + id + ")" : ""), e0 = errors.length;
      if (!id) errors.push(tag + ": mark is empty"); else if (seen.has(id.toLowerCase())) errors.push(tag + ": duplicate mark (same mark used twice)"); seen.add(id.toLowerCase());
      if (m.cutMode === "seg" || (m.bends != null && String(m.bends).trim() !== "" && num(m.bends) !== 0) || (m.segs != null && String(m.segs).indexOf("+") >= 0)) errors.push(tag + ": leg-sum / bend-deduction mode is not available; enter the final developed cut length from the approved bar schedule");
      const d = num(m.dia); if (!(d >= 4 && d <= 50)) errors.push(tag + ": diameter (mm) missing or outside 4-50"); else if (!STD.includes(d)) warnings.push(tag + ": diameter " + d + " mm is not in the common list " + STD.join("/"));
      const n = num(m.count); if (!Number.isInteger(n) || n < 1 || n > 100000) errors.push(tag + ": count must be a whole number 1-100000 (no decimals)");
      const cut = num(m.cut != null ? m.cut : m.segs); if (!(cut > 0 && cut <= 100)) errors.push(tag + ": developed cut length (m) must be a number > 0 and <= 100");
      if (cut > 0 && r3(cut) <= 0) errors.push(tag + ": developed cut length is below 1 mm"); if (!String(m.level || "").trim()) warnings.push(tag + ": no level assigned");
      if (errors.length > e0) return;
      const cutR = r3(cut); if (Math.abs(cutR - cut) > 1e-9) warnings.push(tag + ": cut length " + cut + " m is rounded to the nearest mm (" + cutR + " m); total length and weight use the rounded value"); rows.push({ mark: id, level: String(m.level || "").trim(), member: String(m.member || "").trim(), dia: d, count: n, cut: cutR, total: r3(cutR * n), weight: cutR * n * unitW(d) });
    });
    const byDia = {}, byLevel = {}; let W = 0, Ltot = 0;
    rows.forEach(r => { const a = byDia[r.dia] || (byDia[r.dia] = { dia: r.dia, length: 0, weight: 0, unit: unitW(r.dia) }); a.length += r.total; a.weight += r.weight; const lv = r.level || "-"; const c = byLevel[lv] || (byLevel[lv] = { level: lv, weight: 0 }); c.weight += r.weight; W += r.weight; Ltot += r.total; });
    return { rows, byDia: Object.values(byDia).sort((a, b) => a.dia - b.dia), byLevel: Object.values(byLevel), totalWeight: W, totalLength: Ltot, errors, warnings, note: "Theoretical nominal mass (BS 4449:2005 cl. 7.3.1 note 6: 0.00785 kg per mm2 per metre run = 7850 kg/m3). Delivered mass may deviate by +/-4.5% (above 8 mm) or +/-6% (8 mm and below) per cl. 7.3.2. Not a design." };
  }
  // Cutting list: stock bar length supplied by the user. Kerf convention: EVERY piece consumes its length + the supplied cut allowance (including the last piece on a bar), so a bar never holds more than stock. Longest-first packing per diameter. No laps are created: a piece longer than the stock is reported.
  function cutting(rows, stock, kerf, minOffcut) {
    const errors = [], bins = [], k = kerf == null || kerf === "" ? 0 : num(kerf), stockN = num(stock), mo = minOffcut == null || minOffcut === "" ? null : num(minOffcut);
    const mm = x => Math.round(x * 1000), isMM = x => Math.abs(x * 1000 - Math.round(x * 1000)) < 1e-9; // all packing is done in whole millimetres, so nothing drifts
    if (!(stockN > 0 && stockN <= 100) || !isMM(stockN)) return { errors: ["stock bar length (m) is required: a number above 0, up to 100, in whole millimetres"], bins, byDia: [] };
    if (!(k >= 0 && k < 0.1) || !isMM(k)) return { errors: ["cut allowance (m) must be between 0 and 0.1, in whole millimetres"], bins, byDia: [] };
    if (mo != null && !(mo >= 0 && mo <= stockN && isMM(mo))) return { errors: ["minimum reusable offcut (m) must be between 0 and the stock length, in whole millimetres"], bins, byDia: [] };
    const S = mm(stockN), K = mm(k), MO = mo == null ? null : mm(mo), byD = {};
    rows.forEach(r => { for (let i = 0; i < r.count; i++) (byD[r.dia] = byD[r.dia] || []).push({ mark: r.mark, level: r.level, mm: mm(r.cut) }); });
    const out = [];
    Object.keys(byD).map(Number).sort((a, b) => a - b).forEach(d => {
      const items = byD[d].sort((a, b) => b.mm - a.mm), bs = [], over = new Set();
      items.forEach(it => { if (it.mm > S) { over.add(it.mark); return; } const need = it.mm + K; let b = bs.find(x => x.leftMM >= need); if (!b) { if (need > S) { over.add(it.mark); return; } b = { dia: d, leftMM: S, pieces: [] }; bs.push(b); } b.pieces.push({ mark: it.mark, level: it.level, len: it.mm / 1000 }); b.leftMM -= need; });
      over.forEach(m => errors.push("mark " + m + " (" + d + " mm) is longer than the stock bar (with cut allowance); a lap/splice detail from the engineer is needed, not computed here"));
      bs.forEach(b => { b.left = b.leftMM / 1000; bins.push(b); });
      const tot = bs.length * S, offMM = bs.reduce((a, b) => a + b.leftMM, 0), kerfMM = bs.reduce((a, b) => a + b.pieces.length * K, 0), pieceMM = tot - offMM - kerfMM;
      const reuse = MO == null ? null : bs.filter(b => b.leftMM >= MO).reduce((a, b) => a + b.leftMM, 0);
      out.push({ dia: d, bars: bs.length, stock: S / 1000, pieces: bs.reduce((a, b) => a + b.pieces.length, 0), pieceLength: pieceMM / 1000, kerfTotal: kerfMM / 1000, waste: (offMM + kerfMM) / 1000, offcut: offMM / 1000, wastePct: tot ? r2((offMM + kerfMM) / tot * 100) : 0, reusable: reuse == null ? null : reuse / 1000, scrap: reuse == null ? null : (offMM - reuse + kerfMM) / 1000, weight: bs.length * S / 1000 * unitW(d) });
    });
    return { errors, bins, byDia: out, note: "Longest-first packing heuristic: a practical result, not a guaranteed minimum waste. Every piece consumes its length plus the supplied cut allowance (also the last piece on a bar). Cut allowance and reusable offcut length are only applied when supplied. All lengths in m, packed in whole mm." };
  }
  const guard = v => { v = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  function csvSchedule(sc) { const L = [["Mark", "Level", "Member", "Dia mm", "Count", "Developed cut length m", "Total length m", "Weight kg"].join(",")]; sc.rows.forEach(r => L.push([r.mark, r.level, r.member, r.dia, r.count, r.cut, r.total, r2(r.weight)].map(guard).join(","))); L.push(""); L.push("Dia mm,Length m,Unit kg/m,Weight kg"); sc.byDia.forEach(a => L.push([a.dia, r2(a.length), a.unit.toFixed(3), r2(a.weight)].join(","))); L.push("TOTAL,," + "," + r2(sc.totalWeight)); L.push(sc.note); return L.join("\n"); }
  function csvCutting(cl) { const L = ["Dia mm,Bar no,Pieces (mark:length m),Offcut m"]; const n = {}; cl.bins.forEach(b => { n[b.dia] = (n[b.dia] || 0) + 1; L.push([b.dia, n[b.dia], b.pieces.map(p => p.mark + ":" + p.len).join(" | "), b.left].map(guard).join(",")); }); L.push(""); L.push("Dia mm,Stock bars,Pieces,Cut allowance m,Offcuts m,Reusable offcut m,Unusable offcuts m,Scrap m,Scrap %,Total unused m"); cl.byDia.forEach(a => { const bad = a.reusable == null ? null : r3(a.offcut - a.reusable), scrap = bad == null ? null : r3(a.kerfTotal + bad), pct = bad == null ? null : r2((a.kerfTotal + bad) / (a.bars * a.stock) * 100); L.push([a.dia, a.bars, a.pieces, a.kerfTotal, a.offcut, a.reusable == null ? "n/a" : a.reusable, bad == null ? "n/a" : bad, scrap == null ? "n/a" : scrap, pct == null ? "n/a" : pct, a.waste].join(",")); }); L.push(cl.note); return L.join("\n"); }
  return { STD, DENSITY, unitW, num, parseSegs, schedule, cutting, csvSchedule, csvCutting };
})();
if (typeof module !== "undefined") module.exports = REBAR;
