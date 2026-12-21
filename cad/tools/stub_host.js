// Stub host: a drawing with two layers, one block and three entities, and no UI at all.
//
// What it fakes: the drawing model the LISP engine talks to (entities, layers, blocks),
// plus the prompt layer answered by a fixed script instead of a finger on a screen.
// What it does NOT fake: the app shell, the canvas, zoom, snapping, licence, saving to a
// device, or any Android bridge. Anything that needs those will throw here, and that is
// correct - this harness judges the LISP layer, not the app.

const fs0 = require("fs");
function makeStub(Cmod, Lmod, opts) {
  opts = opts || {};
  const path0 = require("path");
  const C = Cmod || require(fs0.existsSync(path0.join(__dirname, "..", "engine", "cadcore.js")) ? path0.join(__dirname, "..", "engine", "cadcore.js") : path0.join(__dirname, "..", "cadcore.js"));
  const L = Lmod || require("./lisp.js");
  const doc = new C.Doc();

  // two layers, one block, three entities - enough for the seven document-model names
  doc.layers = doc.layers || {};
  doc.layers["0"] = doc.layers["0"] || { color: 7 };
  doc.layers["WALLS"] = { color: 1 };
  doc.blocks = doc.blocks || {};
  doc.blocks["B1"] = { base: [0, 0], ents: [] };
  doc.ents = doc.ents || [];
  doc.ents.push({ id: "e1", t: "LINE", a: [0, 0], b: [10, 0], layer: "0", handle: "2A" });
  doc.ents.push({ id: "e2", t: "CIRCLE", c: [5, 5], r: 2, layer: "WALLS", handle: "2B" });
  doc.ents.push({ id: "e3", t: "TEXT", p: [1, 1], h: 2, s: "stub", layer: "0", handle: "2C" });

  // the scripted answers: a fixed list, consumed in order; running out cancels the prompt
  const answers = [{ pt: [0, 0, 0] }, { pt: [10, 0, 0] }, { text: "10" }, { text: "0" }];
  const asked = [];
  const printed = [];

  const engine = L.create({
    ...L.docHost(() => doc, { ask: null }),
    ask: async req => { asked.push(req); if (opts.ask) return opts.ask(req); return answers.length ? answers.shift() : { cancel: true }; },
    print: s => printed.push(String(s)),
  });

  return { doc, engine, asked, printed };
}

module.exports = { makeStub };
