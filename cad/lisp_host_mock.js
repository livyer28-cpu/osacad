/* OSACAD AutoLISP engine - reference host (test double)
 *
 * This is a small in-memory drawing that implements the host contract the
 * engine expects. It doubles as the reference adapter: the real app adapter
 * (cad/lisp_host_osacad.js) must expose the same methods over doc/layers.
 *
 * Entity data is a plain array of DXF group-code pairs: [[0,"LINE"],[8,"WALLS"],
 * [10,[x,y,z]],[11,[x,y,z]]]. Points are plain [x,y,z] arrays.
 */
(function (root) {
  'use strict';

  function MockHost(opts) {
    opts = opts || {};
    this.layers = (opts.layers || [
      { name: '0', color: 7, on: true, frozen: false, locked: false },
      { name: 'WALLS', color: 1, on: true, frozen: false, locked: false },
      { name: 'TEXT', color: 3, on: true, frozen: false, locked: false },
      { name: 'GRID', color: 8, on: true, frozen: false, locked: false }
    ]).map(function (l) { return Object.assign({}, l); });
    this.current = opts.currentLayer || '0';
    this.language = opts.language || null;   // "ar" | "en" | "fr" -> *OSALANG*
    this.entities = [];
    this.seq = 0;
    this.vars = Object.assign({ OSMODE: 0, CLAYER: this.current, CMDECHO: 1, INSUNITS: 4, CTAB: 'Model', DWGPREFIX: '/mock/', DWGNAME: 'drawing1.dwg' }, opts.vars || {});
    this.files = Object.assign({}, opts.files || {});
    this.messages = [];
    this.confirmAnswer = opts.confirmAnswer === undefined ? false : opts.confirmAnswer;
    this.confirmRequests = [];
    this.commandsRun = [];
    this.env = Object.assign({ TEMP: '/mock/tmp' }, opts.env || {});
    this.failCommand = opts.failCommand || null;
    this.needInput = opts.needInput || null; // {command, kind, prompt}
    this.layerMutations = 0;
    this.doc = this;
  }

  MockHost.prototype.layersList = function () { return this.layers.map(function (l) { return Object.assign({}, l); }); };
  MockHost.prototype.currentLayer = function () { return this.current; };
  MockHost.prototype.addLayer = function (name, opts) {
    if (this.layers.some(function (l) { return l.name === name; })) return false;
    this.layers.push({ name: name, color: (opts && opts.color) || 7, on: true, frozen: false, locked: false });
    this.layerMutations++;
    return true;
  };
  MockHost.prototype.getenv = function (name) { return this.env[name]; };
  MockHost.prototype.setCurrentLayer = function (name) {
    if (!this.layers.some(function (l) { return l.name === name; })) return false;
    this.current = name;
    this.vars.CLAYER = name;
    return true;
  };
  MockHost.prototype.addEntity = function (data) {
    var id = 'E' + (++this.seq);
    var layer = layerOf(data) || this.current;
    this.entities.push({ id: id, layer: layer, data: clone(data) });
    return id;
  };
  MockHost.prototype.getEntity = function (id) {
    for (var i = 0; i < this.entities.length; i++) if (this.entities[i].id === id) return { id: id, layer: this.entities[i].layer, data: clone(this.entities[i].data) };
    return null;
  };
  MockHost.prototype.setEntity = function (id, data) {
    for (var i = 0; i < this.entities.length; i++) {
      if (this.entities[i].id === id) {
        this.entities[i].data = clone(data);
        this.entities[i].layer = layerOf(data) || this.entities[i].layer;
        return true;
      }
    }
    throw new Error('mock: no entity ' + id);
  };
  MockHost.prototype.eraseEntity = function (id) {
    for (var i = 0; i < this.entities.length; i++) {
      if (this.entities[i].id === id) { this.entities.splice(i, 1); return true; }
    }
    throw new Error('mock: no entity ' + id);
  };
  MockHost.prototype.listEntities = function (filter) {
    var self = this;
    return this.entities.map(function (e) { return { id: e.id, layer: e.layer, data: clone(e.data) }; });
  };
  MockHost.prototype.entitiesInBox = function (minx, miny, maxx, maxy, crossing) {
    return this.entities.filter(function (e) {
      var b = bbox(e.data);
      if (!b) return false;
      var inside = b[0] >= minx && b[2] <= maxx && b[1] >= miny && b[3] <= maxy;
      var overlap = !(b[2] < minx || b[0] > maxx || b[3] < miny || b[1] > maxy);
      return crossing ? overlap : inside;
    }).map(function (e) { return { id: e.id, layer: e.layer, data: clone(e.data) }; });
  };

  /* ---- commands ------------------------------------------------------- */

  MockHost.prototype.command = function (name, args, ctx) {
    var self = this;
    var layer = (ctx && ctx.currentLayer) || this.current;
    this.commandsRun.push({ name: name, args: clone(args), ctx: ctx });
    if (this.failCommand === name) return { ok: false, error: 'mock failure' };
    if (this.needInput && this.needInput.command === name && args.length <= this.needInput.after) {
      return { ok: true, need: { kind: this.needInput.kind, prompt: this.needInput.prompt } };
    }
    switch (name) {
      case 'LINE': {
        if (args.length < 3) return { ok: true, need: { kind: 'point', prompt: 'Specify next point' } };
        var id = this.addEntity([[0, 'LINE'], [8, layer], [10, args[0]], [11, args[1]]]);
        return { ok: true, created: [id] };
      }
      case 'CIRCLE': {
        if (args.length < 2) return { ok: true, need: { kind: 'point', prompt: 'Specify center' } };
        var id2 = this.addEntity([[0, 'CIRCLE'], [8, layer], [10, args[0]], [40, args[1]]]);
        return { ok: true, created: [id2] };
      }
      case 'ARC': {
        var id3 = this.addEntity([[0, 'ARC'], [8, layer], [10, args[0]], [40, args[1]], [50, args[2]], [51, args[3]]]);
        return { ok: true, created: [id3] };
      }
      case 'TEXT': {
        var id4 = this.addEntity([[0, 'TEXT'], [8, layer], [10, args[0]], [40, args[1]], [1, String(args[2])]]);
        return { ok: true, created: [id4] };
      }
      case 'PLINE': {
        var pts = [];
        for (var i = 0; i < args.length; i++) {
          if (args[i] === '' || args[i] === null) break;
          if (Array.isArray(args[i])) pts.push(args[i]);
        }
        if (pts.length < 2) return { ok: false, error: 'PLINE needs two points' };
        var data = [[0, 'LWPOLYLINE'], [8, layer], [70, 0]];
        for (var k = 0; k < pts.length; k++) data.push([10, pts[k]]);
        var id5 = this.addEntity(data);
        return { ok: true, created: [id5] };
      }
      case 'DIMALIGNED': {
        if (args.length < 3) return { ok: true, need: { kind: 'point', prompt: 'Specify dimension line location' } };
        var id6 = this.addEntity([[0, 'DIMENSION'], [8, layer], [10, args[2]], [13, args[0]], [14, args[1]]]);
        return { ok: true, created: [id6] };
      }
      case 'ERASE': {
        var target = args[0];
        var id7 = target && target.ename ? target.ename : target;
        if (typeof id7 !== 'string') return { ok: false, error: 'ERASE needs an entity name' };
        var rec = this.getEntity(id7);
        if (!rec) return { ok: false, error: 'no such entity' };
        this.eraseEntity(id7);
        return { ok: true, erased: [id7] };
      }
      case 'MOVE': {
        var sel = args[0];
        var ids = sel && sel.pickset ? sel.pickset : (sel && sel.ename ? [sel.ename] : []);
        var from = args[1], to = args[2];
        var changed = [];
        for (var m = 0; m < ids.length; m++) {
          var rec2 = this.getEntity(ids[m]);
          if (!rec2) continue;
          var moved = rec2.data.map(function (p) {
            if (Array.isArray(p[1]) && p[1].length >= 2) {
              return [p[0], [p[1][0] + to[0] - from[0], p[1][1] + to[1] - from[1], p[1][2] || 0]];
            }
            return p;
          });
          this.setEntity(ids[m], moved);
          changed.push(ids[m]);
        }
        return { ok: true, changed: changed };
      }
      case 'UNDO':
        return { ok: true };
      case 'LAYER':
      case '-LAYER': {
        this.layerMutations++;
        var nm = args[1];
        if (typeof nm === 'string') {
          this.addLayer(nm, { color: 7 });
          this.setCurrentLayer(nm);
        }
        return { ok: true };
      }
      default:
        return { ok: false, error: 'unknown command ' + name };
    }
  };

  /* ---- other host services -------------------------------------------- */

  MockHost.prototype.varsApi = null;
  MockHost.prototype.message = function (s) { this.messages.push(String(s)); };
  MockHost.prototype.confirm = function (req) {
    this.confirmRequests.push(req);
    return typeof this.confirmAnswer === 'function' ? this.confirmAnswer(req) : this.confirmAnswer;
  };
  MockHost.prototype.file = {
    exists: function (p) { return Object.prototype.hasOwnProperty.call(this._files(), p); },
    read: function (p) { return this._files()[p]; },
    write: function (p, t) { this._files()[p] = t; },
    delete: function (p) { var had = Object.prototype.hasOwnProperty.call(this._files(), p); delete this._files()[p]; return had; },
    rename: function (a, b) { var f = this._files(); if (!(a in f)) return false; f[b] = f[a]; delete f[a]; return true; },
    size: function (p) { var f = this._files(); return (p in f) ? f[p].length : null; },
    _files: function () { return this._owner.files; }
  };

  function layerOf(data) {
    for (var i = 0; i < data.length; i++) if (data[i][0] === 8) return data[i][1];
    return null;
  }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function bbox(data) {
    var xs = [], ys = [];
    for (var i = 0; i < data.length; i++) {
      var v = data[i][1];
      if (Array.isArray(v) && typeof v[0] === 'number') { xs.push(v[0]); ys.push(v[1]); }
    }
    if (!xs.length) return null;
    return [Math.min.apply(null, xs), Math.min.apply(null, ys), Math.max.apply(null, xs), Math.max.apply(null, ys)];
  }

  function createMockHost(opts) {
    var h = new MockHost(opts);
    h.file._owner = h;
    var vars = h.vars;
    h.vars = {
      get: function (name) { return vars[name]; },
      set: function (name, v) {
        if (['OSMODE', 'CLAYER', 'CMDECHO', 'INSUNITS'].indexOf(name) < 0) return false;
        vars[name] = v;
        if (name === 'CLAYER') h.current = v;
        return true;
      }
    };
    return h;
  }

  root.MockHost = createMockHost;
  if (typeof module !== 'undefined' && module.exports) module.exports = createMockHost;
})(typeof globalThis !== 'undefined' ? globalThis : this);
