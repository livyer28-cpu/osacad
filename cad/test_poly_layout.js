// Polygon rooms in the generator: the same door/window/wall rules the rectangle path uses, applied to outlines.
// Every expected number below is a hand calculation, written next to the check.
global.POLY = require("/tmp/osacad-new/cad/poly.js");
const E = require("/tmp/osacad-new/app/engine.js");
let fail = 0;
const eq = (name, got, want, tol) => { const ok = Math.abs(got - want) <= (tol || 0.005); if (!ok) fail++; console.log((ok ? "ok   " : "FAIL ") + name + ": " + got + " (hand calc " + want + ")"); };
const lay = (rooms, area, aspect) => E.layout(Object.assign({}, E.DEFAULT, {
  area: area, aspect: aspect, ext_wall: 0.25, int_wall: 0.12, door_w: 0.9, win_w: 1.2, floors: 1, free: { floors: [{ rooms: rooms }] }
}), 0);

// A 6x6 plot split into an L room (27 m2) and the 3x3 corner it leaves (9 m2).
// They share two walls, 3 m each. Exterior perimeter 24 m: 5 windows at 1.2 m and one entrance at 0.9 m.
// Walls built = 24 - 6 - 0.9 = 17.1 exterior, plus 6 m of shared wall less one 0.9 m door = 5.1, so 22.2 m.
{ const L = lay([{ name: "A", pts: [[0, 0], [6, 0], [6, 3], [3, 3], [3, 6], [0, 6]] }, { name: "B", pts: [[3, 3], [6, 3], [6, 6], [3, 6]] }], 36, 1);
  eq("the polygon path is used", L.poly ? 1 : 0, 1);
  eq("no errors on a valid polygon layout", L.errs.length, 0);
  eq("the L room keeps its real area", L.rooms[0].area, 27);
  eq("the corner room is 9 m2", L.rooms[1].area, 9);
  eq("one door between the two rooms", L.doors.length, 1);
  eq("the door sits at the middle of the shared wall", L.doors[0].c[0], 4.5);
  eq("the door sits on the shared wall line", L.doors[0].c[1], 3);
  eq("five windows on the plot edge", L.windows.length, 5);
  eq("there is an entrance", L.entrance ? 1 : 0, 1);
  eq("the walls built add up to the perimeter less the openings", L.wallLen, 22.2, 0.05); }

// Two 6x4 rooms side by side in a 12x4 plot: the shared 4 m wall takes one door,
// the plot perimeter 32 m takes one entrance and the windows, and no wall is built twice.
{ const L = lay([{ name: "A", pts: [[0, 0], [6, 0], [6, 4], [0, 4]] }, { name: "B", pts: [[6, 0], [12, 0], [12, 4], [6, 4]] }], 48, 3);
  eq("no errors", L.errs.length, 0);
  eq("one door", L.doors.length, 1);
  eq("the shared wall is not counted twice", L.wallLen <= 32 - 0.9 + 4 - 0.9 + 0.05 ? 1 : 0, 1);
  eq("the two rooms have equal area", L.rooms[0].area, 24); }

// Rooms that really overlap are refused, not drawn
{ const L = lay([{ name: "A", pts: [[0, 0], [4, 0], [4, 4], [0, 4]] }, { name: "B", pts: [[2, 2], [6, 2], [6, 6], [2, 6]] }], 36, 1);
  eq("an overlap is an error", L.errs.length > 0 ? 1 : 0, 1); }

// A room that runs off the plot is refused
{ const L = lay([{ name: "A", pts: [[0, 0], [8, 0], [8, 4], [0, 4]] }], 36, 1);
  eq("a room outside the plot is an error", L.errs.length > 0 ? 1 : 0, 1); }

console.log(fail ? "POLY LAYOUT: " + fail + " FAILED" : "POLY LAYOUT: all checks passed");
process.exit(fail ? 1 : 0);
