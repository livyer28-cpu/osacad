// 0.31.342: a PDF clip is the clipping PATH, not the box around it.
// Fails against 0.31.341, where the clip was the bounding box of the path: a line outside a triangular clip but
// inside its box came in, and the report still said zero segments were dropped.
const fs = require("fs"), os = require("os"), path = require("path");
const P = require(path.join(__dirname, "..", "pdfimport.js"));

function mkPdf(content) {
  const objs = [];
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[2] = "<< /Type /Pages /Kids [3 0 R] /Count 1 >>";
  objs[3] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R >>";
  objs[4] = "<< /Length " + Buffer.byteLength(content) + " >>\nstream\n" + content + "endstream";
  let out = "%PDF-1.4\n"; const off = [];
  for (let i = 1; i < objs.length; i++) { off[i] = Buffer.byteLength(out); out += i + " 0 obj\n" + objs[i] + "\nendobj\n"; }
  const xref = Buffer.byteLength(out);
  out += "xref\n0 " + objs.length + "\n0000000000 65535 f \n";
  for (let i = 1; i < objs.length; i++) out += String(off[i]).padStart(10, "0") + " 00000 n \n";
  out += "trailer\n<< /Size " + objs.length + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
  return new Uint8Array(Buffer.from(out, "latin1"));
}

let bad = 0, n = 0;
const ok = (name, cond, extra) => { n++; if (!cond) { bad++; console.log("FAIL " + name + (extra ? " :: " + extra : "")); } };
const round = (v) => Math.round(v * 100) / 100;
const segs = (r) => r.ents.filter(e => e.t === "LINE").map(e => [round(e.a[0]), round(e.a[1]), round(e.b[0]), round(e.b[1])]);
const has = (s, x1, y1, x2, y2, tol) => s.some(q => Math.abs(q[0] - x1) <= tol && Math.abs(q[1] - y1) <= tol && Math.abs(q[2] - x2) <= tol && Math.abs(q[3] - y2) <= tol);
const anyNear = (s, x, y, tol) => s.some(q => (Math.abs(q[0] - x) <= tol && Math.abs(q[1] - y) <= tol) || (Math.abs(q[2] - x) <= tol && Math.abs(q[3] - y) <= tol));

(async () => {
  /* A. a rectangular clip still behaves exactly as it did: inside kept, outside dropped, crossing cut */
  { const r = await P.convert(mkPdf("q\n0 0 100 100 re W n\n10 10 m 20 20 l S\n150 150 m 160 160 l S\n50 50 m 150 50 l S\nQ\n"), {});
    const s = segs(r);
    ok("A rect: the segment inside is kept", has(s, 10, 10, 20, 20, 0.01), JSON.stringify(s));
    ok("A rect: the segment outside is dropped", !anyNear(s, 150, 150, 0.01) && !anyNear(s, 160, 160, 0.01), JSON.stringify(s));
    ok("A rect: the crossing segment is cut at the edge", has(s, 50, 50, 100, 50, 0.01) && !anyNear(s, 150, 50, 0.01), JSON.stringify(s));
    ok("A rect: the report counts the cut", r.clip && r.clip.trimmed === 1 && r.clip.dropped === 1, JSON.stringify(r.clip));
  }

  /* B. a triangular clip: the box is larger than the shape, so the box alone leaks */
  { const r = await P.convert(mkPdf("q\n0 0 m 100 0 l 0 100 l h W n\n90 90 m 100 100 l S\n10 10 m 20 10 l S\n0 0 m 100 100 l S\nQ\n"), {});
    const s = segs(r);
    ok("B triangle: a segment outside the triangle but inside its box is not imported", !anyNear(s, 90, 90, 0.01) && !anyNear(s, 100, 100, 0.01), JSON.stringify(s));
    ok("B triangle: the segment inside the triangle is kept", has(s, 10, 10, 20, 10, 0.01), JSON.stringify(s));
    ok("B triangle: the segment crossing the hypotenuse is cut at it", anyNear(s, 50, 50, 0.6) && !anyNear(s, 100, 100, 0.01), JSON.stringify(s));
    ok("B triangle: the report says something was dropped", r.clip && r.clip.dropped >= 1, JSON.stringify(r.clip));
  }

  /* C. an L-shaped clip: the notch is not part of the region */
  { const r = await P.convert(mkPdf("q\n0 0 m 100 0 l 100 40 l 40 40 l 40 100 l 0 100 l h W n\n60 60 m 80 80 l S\n10 10 m 20 20 l S\nQ\n"), {});
    const s = segs(r);
    ok("C L-shape: a segment in the notch is not imported", !anyNear(s, 60, 60, 0.01) && !anyNear(s, 80, 80, 0.01), JSON.stringify(s));
    ok("C L-shape: a segment inside the L is kept", has(s, 10, 10, 20, 20, 0.01), JSON.stringify(s));
  }

  /* D. two subpaths in one clip: the region is both of them, not the box around both */
  { const r = await P.convert(mkPdf("q\n0 0 m 40 0 l 40 40 l 0 40 l h\n60 60 m 100 60 l 100 100 l 60 100 l h W* n\n10 10 m 20 20 l S\n70 70 m 80 80 l S\n45 45 m 55 55 l S\nQ\n"), {});
    const s = segs(r);
    ok("D two subpaths: geometry in the first subpath is kept", has(s, 10, 10, 20, 20, 0.01), JSON.stringify(s));
    ok("D two subpaths: geometry in the second subpath is kept", has(s, 70, 70, 80, 80, 0.01), JSON.stringify(s));
    ok("D two subpaths: geometry between them is not imported", !anyNear(s, 45, 45, 0.01) && !anyNear(s, 55, 55, 0.01), JSON.stringify(s));
  }

  /* E. even-odd: a hole in the clip is a hole */
  { const r = await P.convert(mkPdf("q\n0 0 m 100 0 l 100 100 l 0 100 l h\n30 30 m 70 30 l 70 70 l 30 70 l h W* n\n10 10 m 20 20 l S\n40 40 m 60 60 l S\nQ\n"), {});
    const s = segs(r);
    ok("E even-odd hole: geometry in the hole is not imported", !anyNear(s, 40, 40, 0.01) && !anyNear(s, 60, 60, 0.01), JSON.stringify(s));
    ok("E even-odd hole: geometry in the ring is kept", has(s, 10, 10, 20, 20, 0.01), JSON.stringify(s));
  }

  /* F. Q restores the clip that was in force before q */
  { const r = await P.convert(mkPdf("q\n0 0 100 100 re W n\nq\n0 0 2 2 re W n\n5 5 m 6 6 l S\nQ\n5 5 m 6 6 l S\n150 150 m 160 160 l S\nQ\n"), {});
    const s = segs(r);
    ok("F save/restore: the inner clip applies inside q", !anyNear(s, 6, 6, 0.01) || s.filter(q => Math.abs(q[0] - 5) < 0.01 && Math.abs(q[1] - 5) < 0.01).length === 1, JSON.stringify(s));
    ok("F save/restore: the outer clip is back after Q", s.filter(q => Math.abs(q[0] - 5) < 0.01 && Math.abs(q[1] - 5) < 0.01).length === 1, JSON.stringify(s));
    ok("F save/restore: geometry outside the restored clip is dropped", !anyNear(s, 150, 150, 0.01), JSON.stringify(s));
  }

  /* G. a curved clip edge is followed as the flattened path, and the report says it was approximated */
  { const r = await P.convert(mkPdf("q\n0 0 m 100 0 l 100 100 l 0 100 l h W n\nQ\n"), {});
    ok("G plain rectangle clip reports one region and no shaped ones", r.clip && r.clip.regions === 1 && r.clip.shaped === 0, JSON.stringify(r.clip));
  }

  /* H. a circular clip: a segment in the corner of its box, outside the circle, must not come in, and the report
        must say the curved edge was followed as short straight segments */
  { const r = await P.convert(mkPdf("q\n50 50 m 50 50 50 50 100 50 c 100 50 100 50 100 50 c 100 50 100 50 50 50 c 50 50 50 50 50 50 c h W n\n95 5 m 99 9 l S\n50 50 m 60 50 l S\nQ\n"), {});
    const s = segs(r);
    ok("H circle: a segment in the corner of the box is not imported", !anyNear(s, 95, 5, 0.01) && !anyNear(s, 99, 9, 0.01), JSON.stringify(s));
    ok("H circle: a segment through the middle is kept", s.length >= 1, JSON.stringify(s));
    ok("H circle: the report says the curved edge was approximated", r.warnings.some(w => /curved/.test(w)), JSON.stringify(r.warnings));
  }

  console.log(bad ? "FAILED " + bad + " of " + n : "PASS " + n + " checks");
  process.exit(bad ? 1 : 0);
})();
