// RC74x (Telegram 94722428): he saw two room labels on top of each other in one view
// ("17.2 m2 (net)" and "18.2 m ..."). A room label must sit inside its own room and never
// touch another label; when it cannot fit, it is skipped and counted, never overlapped.
const B = require("./engine.js"), assert = require("assert");
let checks = 0;
const ok = (c, m) => { assert(c, m); checks++; };
const overlap = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

// 1. a normal plan: every label placed, none skipped, no two boxes overlap
[{}, { rooms: 7, floors: 3 }, { rooms: 4, floors: 1 }].forEach((c, ci) => {
  const p = Object.assign({}, B.DEFAULT, c), g = B.generate(p);
  g.sheets.filter(s => s.title.startsWith("FLOOR PLAN")).forEach(s => {
    ok(s.labelSkips === 0, `case ${ci}: ${s.title} skipped ${s.labelSkips} labels it should have room for`);
    for (let i = 0; i < s.labBoxes.length; i++)
      for (let j = i + 1; j < s.labBoxes.length; j++)
        ok(!overlap(s.labBoxes[i], s.labBoxes[j]), `case ${ci}: two labels overlap in ${s.title}`);
  });
});

// 2. two rooms side by side, one of them too narrow for its own name: the narrow one drops
//    the label it cannot fit and counts it, and nothing lands on the neighbour
{ const s = new B.Sheet(1, "TEST PLAN");
  const wide = { name: "Majlis", net: 17.2, x: 0, y: 0, w: 4, h: 3 };
  const narrow = { name: "Bathroom", net: 2.5, x: 4, y: 0, w: 0.8, h: 3 };
  s.roomLabel(wide); s.roomLabel(narrow);
  ok(s.labBoxes.length >= 2, "the wide room keeps both of its labels");
  ok(s.labelSkips >= 1, `the 0.8 m wide room drops what cannot fit (skipped ${s.labelSkips})`);
  for (let i = 0; i < s.labBoxes.length; i++) {
    const b = s.labBoxes[i];
    ok(!(b[0] < wide.x + wide.w && b[2] > wide.x && b[1] < wide.y + wide.h && b[3] > wide.y) || b[2] <= narrow.x,
      "no label box crosses from one room into the other");
    for (let j = i + 1; j < s.labBoxes.length; j++) ok(!overlap(b, s.labBoxes[j]), "no two label boxes overlap");
  } }

// 3. the same room labelled twice (a re-run) must not print the label twice at the same point:
//    the second pass finds its own boxes in the way and counts them instead of duplicating
{ const s = new B.Sheet(1, "TEST PLAN");
  const r = { name: "Kitchen", net: 9.4, x: 0, y: 0, w: 5, h: 4 };
  s.roomLabel(r); const first = s.e.filter(e => e.t === "T").length;
  s.roomLabel(r); const second = s.e.filter(e => e.t === "T").length;
  ok(first === 2 && second === 2, "a second pass over the same room adds nothing (" + first + " -> " + second + ")");
  ok(s.labelSkips === 2, "and counts the two labels it refused to duplicate (skipped " + s.labelSkips + ")");
  const keys = s.e.filter(e => e.t === "T").map(e => e.s + "@" + e.x.toFixed(3) + "," + e.y.toFixed(3));
  ok(new Set(keys).size === keys.length, "no two labels share a string and a point"); }

console.log("LABEL OK " + checks + " checks");
