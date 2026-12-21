/* Test host for lisp.js (the interpreter the app runs), with no cadcore.js: a small in-memory drawing that offers
   exactly the Doc methods lisp.js's docHost calls. It is a test double. What it does NOT do: real geometry.
   offsetAt only RECORDS what lisp.js asked for (doc.calls), so tests on OFFSET here cover the argument layer in lisp.js
   and not the offset geometry (that is offsetat_test.js). */
'use strict';
const L = require('./lisp.js');

class FakeDoc {
  constructor() {
    this.ents = []; this.layers = { '0': { color: 7 }, WALLS: { color: 1 } }; this.cur = '0';
    this.blocks = { B1: { base: [0, 0], ents: [] } }; this._n = 0; this.undoS = []; this._hold = false; this.calls = [];
  }
  add(e) { e.id = 'e' + (++this._n); e.handle = (0x2A + this._n - 1).toString(16).toUpperCase(); if (!e.layer) e.layer = this.cur; this.ents.push(e); return e; }
  push() { this.undoS.push(JSON.stringify(this.ents)); }
  restore(s) { this.ents = JSON.parse(s); }
  get(id) { return this.ents.find(e => e.id === id); }
  line(a, b) { return this.add({ t: 'LINE', a, b }).id; }
  circle(c, r) { return this.add({ t: 'CIRCLE', c, r }).id; }
  arc(c, r, a0, a1) { return this.add({ t: 'ARC', c, r, a0, a1 }).id; }
  text(p, h, s) { return this.add({ t: 'TEXT', p, h, s }).id; }
  pline(pts, closed) { return this.add({ t: 'PLINE', pts: pts.map(p => [p[0], p[1]]), closed: !!closed, bul: pts.map(() => 0) }).id; }
  erase(ids) { this.ents = this.ents.filter(e => !ids.includes(e.id)); }
  insert(name, p, s, rot) { this.calls.push(['insert', name, p, s, rot]); if (!this.blocks[name]) throw new Error('unknown block: ' + name); return this.add({ t: 'INSERT', name, p, s, rot: rot || 0 }).id; }
  offsetAt(id, dist, pt) { this.calls.push(['offsetAt', id, dist, pt]); if (!this.get(id)) throw new Error('offset: entity not found'); return null; }
  layer(n, c) { if (!this.layers[n]) this.layers[n] = { color: c || 7 }; }
  layerSet(n, o) { Object.assign(this.layers[n], o); }
  bbox() { return null; } areaOf() { return null; } explode() { return []; } commands() { return null; } cmd() { }
}

/* opts.files {name: text} is the library (load ...) reads from; opts.ask answers the prompts */
function makeTreeStub(opts) {
  opts = opts || {};
  const doc = new FakeDoc();
  doc.add({ t: 'LINE', a: [0, 0], b: [10, 0], layer: '0' });
  doc.add({ t: 'CIRCLE', c: [5, 5], r: 2, layer: 'WALLS' });
  doc.add({ t: 'TEXT', p: [1, 1], h: 2, s: 'stub', layer: '0' });
  const files = opts.files || {};
  const loadFile = (nm) => { const base = String(nm).split(/[\\/]/).pop().toLowerCase(); const k = Object.keys(files).find(x => x.toLowerCase() === base); return k ? files[k] : null; };
  const printed = [];
  const engine = L.create(Object.assign({}, L.docHost(() => doc, { ask: null, loadFile: opts.noLibrary ? undefined : loadFile }), {
    ask: async req => (opts.ask ? opts.ask(req) : { cancel: true }), print: s => printed.push(String(s)) }));
  return { doc, engine, printed, base: 3 };
}
module.exports = { FakeDoc, makeTreeStub, LISP: L };
