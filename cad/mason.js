// TASK: implement MASON.validate and MASON.derive. See BRIEF.md.
// Units: millimetres in, m2 / m3 out. Approximate quantity take-off only.
const MASON = (function () {
  const isNum = v => typeof v === "number" && isFinite(v);
  const pos = v => isNum(v) && v > 0;
  const EPS = 1e-9;

  function validate(spec) {
    if (!spec || typeof spec !== "object" || Array.isArray(spec)) return ["spec must be an object"];
    const e = [];
    ["length", "height"].forEach(k => { if (!pos(spec[k])) e.push(k + " must be a finite number > 0 (mm)"); });
    const b = spec.block;
    if (!b || typeof b !== "object" || Array.isArray(b)) e.push("block must be an object { l, h, t }");
    else ["l", "h", "t"].forEach(k => { if (!pos(b[k])) e.push("block." + k + " must be a finite number > 0 (mm)"); });
    if (!isNum(spec.joint) || spec.joint < 0) e.push("joint must be a finite number >= 0 (mm), required");
    if (!Array.isArray(spec.openings)) e.push("openings must be an array (may be empty)");
    else {
      let total = 0, allOk = true;
      spec.openings.forEach((o, i) => {
        if (!o || typeof o !== "object" || Array.isArray(o)) { e.push("opening " + i + " must be an object { w, h, count }"); allOk = false; return; }
        if (!pos(o.w)) { e.push("opening " + i + ": w must be a finite number > 0 (mm)"); allOk = false; }
        if (!pos(o.h)) { e.push("opening " + i + ": h must be a finite number > 0 (mm)"); allOk = false; }
        if (!Number.isInteger(o.count) || o.count < 1) { e.push("opening " + i + ": count must be an integer >= 1"); allOk = false; }
        if (!allOk) return;
        if (pos(spec.length) && o.w > spec.length) e.push("opening " + i + " is wider than the wall");
        if (pos(spec.height) && o.h > spec.height) e.push("opening " + i + " is taller than the wall");
        total += o.w * o.h * o.count;
      });
      if (allOk && pos(spec.length) && pos(spec.height) && total > spec.length * spec.height) e.push("total opening area is larger than the wall area");
    }
    return e;
  }

  function derive(spec) {
    try {
      const errors = validate(spec);
      if (errors.length) return { out: null, errors };
      const { length, height, block, joint, openings } = spec;
      const grossArea = length * height / 1e6;
      const openingArea = openings.reduce((s, o) => s + o.w * o.h * o.count, 0) / 1e6;
      const netArea = grossArea - openingArea;
      const courses = Math.ceil(height / (block.h + joint) - EPS);
      const perCourse = Math.ceil(length / (block.l + joint) - EPS);
      const blocksGross = courses * perCourse;
      const blocksNet = Math.max(0, Math.min(blocksGross, Math.ceil(blocksGross * netArea / grossArea - EPS)));
      const wallVolume = netArea * block.t / 1000;
      const method = [
        "counts use the typed joint thickness added to the block face size (block + joint, in mm)",
        "openings are deducted by area ratio; this is an approximation: no bond pattern, no cut blocks, no lintels",
        "no mortar, waste, reinforcement or structural check is computed; not computed here"
      ];
      return { out: { grossArea, openingArea, netArea, courses, perCourse, blocksGross, blocksNet, wallVolume, method }, errors: [] };
    } catch (x) {
      return { out: null, errors: ["derive failed: " + (x && x.message ? x.message : String(x))] };
    }
  }

  return { validate, derive };
})();
if (typeof module !== "undefined") module.exports = MASON;
