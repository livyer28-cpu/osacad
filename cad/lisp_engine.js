/* OSACAD AutoLISP engine - core (reader, evaluator, driver, layer scope, run log)
 *
 * Standalone module. Load order in the app: lisp_engine.js, lisp_builtins.js,
 * lisp_vl.js, lisp_vla.js. All four attach to the single global LispEngine
 * object; nothing else in the app is touched.
 *
 * The evaluator is a generator machine: input functions yield a request and
 * the host answers later with resume(value). That is what lets a touch app
 * feed getpoint/entsel from its own interaction layer without blocking.
 */
(function (root) {
  'use strict';
  var E = root.LispEngine || (root.LispEngine = {});

  /* ------------------------------------------------------------------ values */

  function Sym(name) { this.name = name; }
  var symtab = Object.create(null);
  function S(name) {
    name = String(name).toUpperCase();
    var s = symtab[name];
    if (!s) { s = new Sym(name); symtab[name] = s; }
    return s;
  }
  var T = S('T');

  function Real(v) { this.v = v; }
  Real.prototype.valueOf = function () { return this.v; };
  Real.prototype.toString = function () { return fmtNum(this); };

  function Dotted(a, d) { this.a = a; this.d = d; }

  function Ename(id) { this.id = id; }
  function PickSet(ids) { this.ids = ids || []; }
  function Lambda(params, locals, body, env, name) {
    this.params = params; this.locals = locals; this.body = body; this.env = env; this.name = name || 'lambda';
  }
  function Builtin(name, fn, opts) {
    this.name = name; this.fn = fn; this.min = opts && opts.min; this.max = opts && opts.max;
    this.quiet = !!(opts && opts.quiet);
  }
  function FileHandle(path, mode, lines, pos) {
    this.path = path; this.mode = mode; this.lines = lines || []; this.pos = pos || 0; this.open = true;
  }

  function LispError(message, opts) {
    this.name = 'LispError';
    this.message = message;
    this.code = (opts && opts.code) || 'error';
    this.form = opts && opts.form;
    this.line = opts && opts.line;
    this.fn = opts && opts.fn;
    this.unsupported = !!(opts && opts.unsupported);
    this.stack = (new Error(message)).stack;
  }
  LispError.prototype = Object.create(Error.prototype);
  LispError.prototype.constructor = LispError;

  function fail(msg, opts) { throw new LispError(msg, opts); }

  /* --------------------------------------------------------------- utilities */

  function isNil(x) { return x === null || x === undefined; }
  function isNum(x) { return typeof x === 'number' || x instanceof Real; }
  function isReal(x) { return x instanceof Real; }
  function num(x, what) {
    if (typeof x === 'number') return x;
    if (x instanceof Real) return x.v;
    fail('bad argument type: numberp ' + print(x, true) + (what ? ' (' + what + ')' : ''), { code: 'type' });
  }
  function mkNum(v, real) {
    if (real || !Number.isInteger(v)) return new Real(v);
    return v;
  }
  function isList(x) { return Array.isArray(x); }
  function isDotted(x) { return x instanceof Dotted; }
  function isSym(x) { return x instanceof Sym; }
  function isStr(x) { return typeof x === 'string'; }
  function isEname(x) { return x instanceof Ename; }
  function isPickSet(x) { return x instanceof PickSet; }
  function isLambda(x) { return x instanceof Lambda; }

  function car(x) {
    if (isNil(x)) return null;
    if (Array.isArray(x)) return x.length ? x[0] : null;
    if (x instanceof Dotted) return x.a;
    fail('bad argument type: consp ' + print(x, true), { code: 'type' });
  }
  function cdr(x) {
    if (isNil(x)) return null;
    if (Array.isArray(x)) return x.length > 1 ? x.slice(1) : null;
    if (x instanceof Dotted) return x.d;
    fail('bad argument type: consp ' + print(x, true), { code: 'type' });
  }
  function listToArray(x, what) {
    var out = [];
    var seen = 0;
    while (!isNil(x)) {
      if (!Array.isArray(x)) fail('bad argument type: listp ' + print(x, true) + (what ? ' (' + what + ')' : ''), { code: 'type' });
      out.push(x[0]);
      x = x.length > 1 ? x.slice(1) : null;
      if (++seen > 1000000) fail('list too long', { code: 'limit' });
    }
    return out;
  }
  function mkList(arr) { return arr.length ? arr.slice() : null; }
  function toPoint(v) {
    var a = listToArray(v, 'point');
    if (a.length < 2) fail('bad point: ' + print(v, true), { code: 'type' });
    var out = [];
    for (var i = 0; i < a.length; i++) out.push(num(a[i]));
    while (out.length < 3) out.push(0);
    return out;
  }
  function fromPoint(a) {
    var out = [];
    for (var i = 0; i < a.length; i++) out.push(new Real(a[i]));
    return out;
  }

  function fmtNum(x) {
    var v = x instanceof Real ? x.v : x;
    if (!isFinite(v)) return v > 0 ? 'inf' : (v < 0 ? '-inf' : 'nan');
    if (x instanceof Real) {
      var s = String(v);
      if (s.indexOf('.') < 0 && s.indexOf('e') < 0 && s.indexOf('E') < 0) s += '.0';
      return s;
    }
    return String(v);
  }

  function print(x, readably) {
    if (isNil(x)) return 'nil';
    if (typeof x === 'number' || x instanceof Real) return fmtNum(x);
    if (typeof x === 'string') return readably ? '"' + x.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n') : x;
    if (x instanceof Sym) return x.name;
    if (x instanceof Ename) return '<Entity name: ' + x.id + '>';
    if (x instanceof PickSet) return '<Selection set: ' + x.ids.length + '>';
    if (x instanceof Lambda) return '<Function: ' + x.name + '>';
    if (x instanceof Builtin) return '<Subr: ' + x.name + '>';
    if (x instanceof FileHandle) return '<file "' + x.path + '">';
    if (Array.isArray(x)) {
      var parts = [];
      for (var i = 0; i < x.length; i++) parts.push(print(x[i], readably));
      return '(' + parts.join(' ') + ')';
    }
    if (x instanceof Dotted) return '(' + print(x.a, readably) + ' . ' + print(x.d, readably) + ')';
    return String(x);
  }

  /* ------------------------------------------------------------------ reader */

  function Reader(src) {
    this.src = src;
    this.i = 0;
    this.line = 1;
  }
  Reader.prototype.peek = function () { return this.src[this.i]; };
  Reader.prototype.next = function () {
    var c = this.src[this.i++];
    if (c === '\n') this.line++;
    return c;
  };
  Reader.prototype.skipWs = function () {
    for (;;) {
      var c = this.peek();
      if (c === undefined) return;
      if (c === ';') { while (this.peek() !== undefined && this.peek() !== '\n') this.next(); continue; }
      if (c === ' ' || c === '\t' || c === '\r' || c === '\n' || c === '\f') { this.next(); continue; }
      return;
    }
  };
  Reader.prototype.isDelim = function (c) {
    return c === undefined || c === ' ' || c === '\t' || c === '\r' || c === '\n' || c === '\f' ||
      c === '(' || c === ')' || c === '"' || c === "'" || c === ';';
  };
  Reader.prototype.readAll = function () {
    var forms = [];
    for (;;) {
      this.skipWs();
      if (this.peek() === undefined) break;
      forms.push(this.readForm());
    }
    return forms;
  };
  Reader.prototype.readForm = function () {
    this.skipWs();
    var c = this.peek();
    if (c === undefined) fail('unexpected end of file', { code: 'read', line: this.line });
    if (c === '(') return this.readList();
    if (c === ')') fail('unexpected ")"', { code: 'read', line: this.line });
    if (c === "'") {
      this.next();
      var form = this.readForm();
      return withPos([S('QUOTE'), form], this.line);
    }
    if (c === '"') return this.readString();
    return this.readAtom();
  };
  Reader.prototype.readList = function () {
    var line = this.line;
    this.next(); // (
    var items = [];
    for (;;) {
      this.skipWs();
      var c = this.peek();
      if (c === undefined) fail('unexpected end of file inside list (opened line ' + line + ')', { code: 'read', line: line });
      if (c === ')') { this.next(); return withPos(mkList(items), line); }
      // dotted pair: a lone '.' between elements
      if (c === '.') {
        var save = this.i, saveLine = this.line;
        this.next();
        if (this.isDelim(this.peek())) {
          if (!items.length) fail('dotted pair with no first element', { code: 'read', line: this.line });
          var tail = this.readForm();
          this.skipWs();
          if (this.peek() !== ')') fail('dotted pair needs exactly one tail element', { code: 'read', line: this.line });
          this.next();
          var head = mkList(items);
          var node = new Dotted(items[items.length - 1], tail);
          if (items.length === 1) return withPos(node, line);
          var arr = items.slice(0, items.length - 1);
          arr.push(node);
          // rebuild right-nested dotted chain
          var built = tail;
          for (var k = arr.length - 1; k >= 0; k--) {
            if (k === arr.length - 1) built = new Dotted(arr[k], tail);
            else built = new Dotted(arr[k], built);
          }
          return withPos(built, line);
        }
        this.i = save; this.line = saveLine;
      }
      items.push(this.readForm());
    }
  };
  Reader.prototype.readString = function () {
    var line = this.line;
    this.next(); // "
    var out = '';
    for (;;) {
      var c = this.next();
      if (c === undefined) fail('unterminated string (opened line ' + line + ')', { code: 'read', line: line });
      if (c === '"') return out;
      if (c === '\\') {
        var e = this.next();
        if (e === 'n') out += '\n';
        else if (e === 't') out += '\t';
        else if (e === 'r') out += '\r';
        else if (e === 'e') out += '\x1b';
        else if (e === '\\') out += '\\';
        else if (e === '"') out += '"';
        else if (e === undefined) fail('unterminated string escape', { code: 'read', line: line });
        else if (/[0-7]/.test(e)) {
          var oct = e;
          while (oct.length < 3 && /[0-7]/.test(this.peek())) oct += this.next();
          out += String.fromCharCode(parseInt(oct, 8));
        } else out += e;
        continue;
      }
      out += c;
    }
  };
  Reader.prototype.readAtom = function () {
    var line = this.line;
    var start = this.i;
    while (!this.isDelim(this.peek())) this.next();
    var tok = this.src.slice(start, this.i);
    if (!tok.length) fail('unexpected character ' + JSON.stringify(this.peek()), { code: 'read', line: line });
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(tok)) {
      var isRealTok = tok.indexOf('.') >= 0 || /[eE]/.test(tok);
      var v = Number(tok);
      return isRealTok ? new Real(v) : v;
    }
    return withPos(S(tok), line);
  };

  function withPos(x, line) {
    if (x && (Array.isArray(x) || x instanceof Sym || x instanceof Dotted)) {
      try { Object.defineProperty(x, '__line', { value: line, enumerable: false, configurable: true }); } catch (e) { /* frozen */ }
    }
    return x;
  }
  function lineOf(x) {
    if (x && x.__line) return x.__line;
    return undefined;
  }

  /* ------------------------------------------------------------------ engine */

  var DEFAULT_LIMITS = {
    steps: 20000000,        // evaluation steps per run
    pump: 60000,            // steps per pump() slice (keeps the UI alive)
    depth: 800,             // recursion depth
    listLength: 1000000
  };

  function Engine(opts) {
    opts = opts || {};
    this.host = opts.host || null;
    this.logSink = typeof opts.log === 'function' ? opts.log : null;
    this.limits = Object.assign({}, DEFAULT_LIMITS, opts.limits || {});
    this.globals = new Map();
    // *OSALANG* : "ar" | "en" | "fr", taken from the app's language setting (host.language); English when absent
    this.globals.set('*OSALANG*', /^ar/i.test(String((this.host && this.host.language) || '')) ? 'ar' : (/^fr/i.test(String((this.host && this.host.language) || '')) ? 'fr' : 'en'));
    this.builtins = new Map();
    this.commandTable = new Map(); // C:NAME -> Lambda
    this.scopeHint = null;
    this.gen = null;
    this.report = null;
    this.lastRequest = null;
    this.steps = 0;
    this.depth = 0;
    this.currentForm = null;
    this.currentLine = null;
    this.fileHandles = [];
    this.pendingConfirm = null;
    this.installAll();
  }

  Engine.prototype.installAll = function () {
    var before = 0;
    if (typeof E.installCore === 'function') E.installCore(this);
    var core = Array.from(this.builtins.keys());
    if (typeof E.installVL === 'function') E.installVL(this);
    var vl = Array.from(this.builtins.keys()).filter(function (n) { return core.indexOf(n) < 0; });
    if (typeof E.installVLA === 'function') E.installVLA(this);
    var vla = Array.from(this.builtins.keys()).filter(function (n) { return core.indexOf(n) < 0 && vl.indexOf(n) < 0; });
    this.defineBuiltin('QUOTE', null, { special: true });
    E.lists = { core: core.sort(), vl: vl.sort(), vla: vla.sort() };
  };

  Engine.prototype.defineBuiltin = function (name, fn, opts) {
    opts = opts || {};
    var up = String(name).toUpperCase();
    if (opts.special) { this.builtins.set(up, { special: true, name: up }); return; }
    var isGen = Object.prototype.toString.call(fn) === '[object GeneratorFunction]';
    var wrapped = isGen ? fn : (function* (eng, args, env) { return fn(eng, args, env); });
    this.builtins.set(up, new Builtin(up, wrapped, opts));
  };

  Engine.prototype.hasBuiltin = function (name) { return this.builtins.has(String(name).toUpperCase()); };
  Engine.prototype.builtinNames = function () { return Array.from(this.builtins.keys()).sort(); };

  /* ---- host access ------------------------------------------------------ */

  Engine.prototype.requireHost = function (what) {
    if (!this.host) fail('no drawing is attached: ' + what + ' needs the host', { code: 'host' });
    return this.host;
  };
  Engine.prototype.doc = function () {
    var h = this.requireHost('drawing access');
    if (!h.doc) fail('host.doc is missing (entity/layer access)', { code: 'host' });
    return h.doc;
  };
  Engine.prototype.emit = function (ev) {
    if (this.report) {
      var r = this.report;
      if (ev.type === 'command') r.commands.push(ev.data);
      else if (ev.type === 'unsupported') r.unsupported.push(ev.data);
      else if (ev.type === 'blocked') r.blocked.push(ev.data);
      else if (ev.type === 'note') r.notes.push(ev.data);
      else if (ev.type === 'warning') r.warnings.push(ev.data);
      else if (ev.type === 'input') r.inputs.push(ev.data);
      else if (ev.type === 'error') r.errors.push(ev.data);
      else if (ev.type === 'message') r.messages.push(ev.data);
      else if (ev.type === 'file') r.files.push(ev.data);
    }
    if (this.logSink) { try { this.logSink(ev); } catch (e) { /* sink must not break the run */ } }
  };

  /* ---- layers (AutoCAD behaviour: create on demand, never modify) --------- */

  // Kept for API compatibility. OSACAD does not restrict a routine to a set of
  // layers; the names are recorded in the run report for information only.
  Engine.prototype.setLayerScope = function (names) {
    this.scopeHint = names ? names.slice() : [];
    return this.scopeHint;
  };
  Engine.prototype.scopeList = function () { return this.scopeHint ? this.scopeHint.slice() : []; };

  Engine.prototype.layerRows = function () {
    var doc = this.doc();
    var fn = doc.layerList || doc.layersList || (typeof doc.layers === 'function' ? doc.layers : null);
    if (!fn) fail('host.doc.layerList is missing (layer table access)', { code: 'host' });
    return fn.call(doc);
  };

  Engine.prototype.layerTable = function () { return this.layerRows(); };

  Engine.prototype.layerExists = function (name) {
    try {
      var rows = this.layerRows();
      for (var i = 0; i < rows.length; i++) {
        if (String(rows[i].name).toUpperCase() === String(name).toUpperCase()) return true;
      }
    } catch (e) { /* no layer table: treat as unknown */ }
    return false;
  };

  Engine.prototype.layerState = function (name) {
    try {
      var rows = this.layerRows();
      for (var i = 0; i < rows.length; i++) {
        if (String(rows[i].name).toUpperCase() === String(name).toUpperCase()) {
          return { exists: true, on: rows[i].on !== false, frozen: rows[i].frozen === true, locked: rows[i].locked === true };
        }
      }
    } catch (e) { /* ignore */ }
    return { exists: false, on: true, frozen: false, locked: false };
  };

  Engine.prototype.formText = function () {
    try { return this.currentForm ? print(this.currentForm, true) : ''; } catch (e) { return ''; }
  };

  Engine.prototype.note = function (kind, data) {
    this.emit({ type: 'note', data: Object.assign({ kind: kind, form: this.formText() }, data || {}) });
  };

  // Create the layer if it does not exist yet. An existing layer is never
  // modified: no colour, flag or state change.
  Engine.prototype.ensureLayer = function (name, opts) {
    var n = name === undefined || name === null ? null : String(name);
    if (!n) return null;
    if (this.layerExists(n)) return n;
    var doc = this.doc();
    if (!doc.addLayer) {
      fail('the host cannot create layer "' + n + '" (doc.addLayer is missing)', { code: 'host' });
    }
    doc.addLayer(n, { color: (opts && opts.color) || 7, flags: (opts && opts.flags) || 0 });
    this.note('layer-created', { layer: n });
    return n;
  };

  /* ---- entity access (all mutation goes through these) ------------------- */

  function layerOfData(data) {
    if (!data) return null;
    if (Array.isArray(data)) {
      for (var i = 0; i < data.length; i++) {
        var p = data[i];
        if (p && (Array.isArray(p) || p instanceof Dotted)) {
          var code = Array.isArray(p) ? p[0] : p.a;
          var val = Array.isArray(p) ? p[1] : p.d;
          if (code === 8) return val;
        }
      }
    }
    return null;
  }

  Engine.prototype.getEntity = function (id) {
    var doc = this.doc();
    var rec = doc.getEntity(id);
    if (!rec) fail('entity not found: ' + id, { code: 'entity' });
    return rec;
  };

  Engine.prototype.addEntity = function (data) {
    var layer = layerOfData(data) || this.currentLayer();
    if (layer) this.ensureLayer(layer);
    var doc = this.doc();
    var id = doc.addEntity(data);
    this.report.created.push(id);
    return id;
  };

  Engine.prototype.setEntity = function (id, data) {
    var rec = this.getEntity(id);
    var newLayer = layerOfData(data) || rec.layer;
    if (newLayer) this.ensureLayer(newLayer);
    var doc = this.doc();
    doc.setEntity(id, data);
    if (this.report.changed.indexOf(id) < 0) this.report.changed.push(id);
    return true;
  };

  Engine.prototype.eraseEntity = function (id) {
    this.getEntity(id);
    var doc = this.doc();
    doc.eraseEntity(id);
    this.report.erased.push(id);
    return true;
  };

  Engine.prototype.selectEntities = function (filter) {
    var doc = this.doc();
    var listFn = doc.listEntities || doc.entities;
    if (typeof listFn !== 'function') fail('host.doc.listEntities is missing (entity query)', { code: 'host' });
    var all = listFn.call(doc, filter || null) || [];
    var out = [];
    for (var i = 0; i < all.length; i++) {
      var rec = all[i];
      var layer = rec.layer || layerOfData(rec.data);
      // AutoCAD: objects on frozen or off layers are not selected
      if (layer) {
        var st = this.layerState(layer);
        if (st.exists && (!st.on || st.frozen)) continue;
      }
      out.push(rec);
    }
    return out;
  };

  Engine.prototype.entitySelectable = function (id) {
    var rec = null;
    try { rec = this.getEntity(id); } catch (e) { return true; }
    var layer = rec.layer || layerOfData(rec.data);
    if (!layer) return true;
    var st = this.layerState(layer);
    return !(st.exists && (!st.on || st.frozen));
  };

  Engine.prototype.currentLayer = function () {
    var doc = this.doc();
    var cur = doc.currentLayer ? doc.currentLayer() : null;
    if (cur) return cur;
    var rows = this.layerRows();
    return rows.length ? rows[0].name : '0';
  };

  Engine.prototype.layerTable = function () {
    var doc = this.doc();
    var fn = doc.layerList || doc.layersList || (typeof doc.layers === 'function' ? doc.layers : null);
    if (!fn) fail('host.doc.layerList is missing (layer table access)', { code: 'host' });
    return fn.call(doc);
  };

  /* ---- commands --------------------------------------------------------- */

  Engine.prototype.commandGenerator = function (name, args) {
    var self = this;
    return (function* () {
      var host = self.requireHost('command ' + name);
      if (!host.command) fail('host.command is missing: cannot run "' + name + '"', { code: 'host' });
      var clean = normalizeCommandName(name);
      var sent = args.slice();
      var ctx = {
        currentLayer: self.currentLayer(),
        resumeToken: 'cmd' + (++self._cmdSeq || (self._cmdSeq = 1))
      };
      var guard = 0;
      for (;;) {
        if (++guard > 200) fail('command "' + clean + '" asked for more than 200 inputs', { code: 'limit' });
        var res = host.command(clean, sent.map(toHostValue), ctx);
        if (!res) res = { ok: true };
        if (res.need) {
          var answer = yield {
            type: 'input',
            kind: res.need.kind || 'point',
            prompt: res.need.prompt || '',
            options: res.need.options || null,
            command: clean
          };
          sent.push(fromHostInput(answer, res.need.kind));
          continue;
        }
        if (res.ok === false) {
          fail('command "' + clean + '" failed: ' + (res.error || 'unknown reason'), { code: 'command' });
        }
        (res.created || []).forEach(function (id) { if (self.report.created.indexOf(id) < 0) self.report.created.push(id); });
        (res.changed || []).forEach(function (id) { if (self.report.changed.indexOf(id) < 0) self.report.changed.push(id); });
        (res.erased || []).forEach(function (id) { if (self.report.erased.indexOf(id) < 0) self.report.erased.push(id); });
        self.emit({
          type: 'command',
          data: {
            name: clean,
            args: sent.map(function (a) { return print(a, true); }),
            created: (res.created || []).slice(),
            changed: (res.changed || []).slice(),
            erased: (res.erased || []).slice()
          }
        });
        return null; // AutoLISP (command ...) returns nil
      }
    })();
  };

  function normalizeCommandName(n) {
    var s = String(n);
    s = s.replace(/^[_.]+/, '');
    return s.toUpperCase();
  }

  function toHostValue(v) {
    if (isNil(v)) return null;
    if (typeof v === 'number') return v;
    if (v instanceof Real) return v.v;
    if (typeof v === 'string') return v;
    if (v instanceof Sym) return v.name;
    if (v instanceof Ename) return { ename: v.id };
    if (v instanceof PickSet) return { pickset: v.ids.slice() };
    if (Array.isArray(v)) {
      // point or list of numbers
      var nums = true;
      for (var i = 0; i < v.length; i++) if (!isNum(v[i])) { nums = false; break; }
      if (nums) return v.map(function (x) { return num(x); });
      return v.map(toHostValue);
    }
    if (v instanceof Dotted) return { dotted: [toHostValue(v.a), toHostValue(v.d)] };
    return v;
  }

  function fromHostInput(v, kind) {
    if (v === null || v === undefined) return null;
    if (kind === 'point' || kind === 'corner') return fromPoint(v);
    if (kind === 'selection') {
      if (v.ids) return new PickSet(v.ids.slice());
      if (v.id) return new Ename(v.id);
      return null;
    }
    if (typeof v === 'number') return v;
    if (typeof v === 'string') return v;
    return v;
  }

  /* ---- evaluation ------------------------------------------------------- */

  Engine.prototype.lookup = function (env, sym) {
    var name = sym.name;
    for (var f = env; f; f = f.parent) {
      if (f.vars.has(name)) return f.vars.get(name);
    }
    if (name === 'T') return T;
    if (name === 'NIL') return null;
    if (name === 'PI') return new Real(Math.PI);
    if (this.globals.has(name)) return this.globals.get(name);
    return null; // AutoLISP: unbound symbol evaluates to nil
  };

  Engine.prototype.assign = function (env, sym, value) {
    var name = sym.name;
    for (var f = env; f; f = f.parent) {
      if (f.vars.has(name)) { f.vars.set(name, value); return value; }
    }
    this.globals.set(name, value);
    return value;
  };

  function Frame(parent) { this.vars = new Map(); this.parent = parent || null; }

  Engine.prototype.step = function () {
    this.steps++;
    if (this.steps > this.limits.steps) {
      fail('step limit exceeded (' + this.limits.steps + ' steps) - the routine may loop forever', { code: 'limit' });
    }
    if (this.steps % this.limits.pump === 0) return true; // caller yields a tick
    return false;
  };

  Engine.prototype.evalForm = function* (form, env) {
    var self = this;
    if (this.step()) yield { type: 'tick' };
    if (isNil(form)) return null;
    if (typeof form === 'number' || form instanceof Real || typeof form === 'string') return form;
    if (form instanceof Ename || form instanceof PickSet || form instanceof Lambda ||
      form instanceof Builtin || form instanceof FileHandle) return form;
    if (form instanceof Sym) return this.lookup(env, form);
    if (form instanceof Dotted) fail('cannot evaluate a dotted pair: ' + print(form, true), { code: 'eval', line: lineOf(form) });
    if (!Array.isArray(form)) return form;
    if (!form.length) return null;

    var head = form[0];
    var prevForm = this.currentForm, prevLine = this.currentLine;
    this.currentForm = form;
    this.currentLine = lineOf(form) || prevLine;
    try {
      // special forms by symbol head
      if (head instanceof Sym) {
        switch (head.name) {
          case 'QUOTE': return form.length > 1 ? form[1] : null;
          case 'FUNCTION': {
            var target = form[1];
            if (Array.isArray(target) && target[0] instanceof Sym && target[0].name === 'LAMBDA') {
              return yield* self.makeLambda(target, env);
            }
            return target;
          }
          case 'LAMBDA': return yield* self.makeLambda(form, env);
          case 'DEFUN': return yield* self.evalDefun(form, env);
          case 'SETQ': return yield* self.evalSetq(form, env);
          case 'IF': return yield* self.evalIf(form, env);
          case 'PROGN': return yield* self.evalBody(form.slice(1), env);
          case 'COND': return yield* self.evalCond(form, env);
          case 'WHILE': return yield* self.evalWhile(form, env);
          case 'REPEAT': return yield* self.evalRepeat(form, env);
          case 'FOREACH': return yield* self.evalForeach(form, env);
          case 'AND': return yield* self.evalAnd(form, env);
          case 'OR': return yield* self.evalOr(form, env);
          case 'SET': {
            var s = form[1];
            if (!(s instanceof Sym)) fail('set: first argument must be a symbol', { code: 'eval' });
            var val = yield* self.evalForm(form[2], env);
            self.globals.set(s.name, val);
            return val;
          }
          default: break;
        }
      }
      // ordinary application: a builtin is applied directly, a user function
      // or variable with the same name takes precedence (AutoLISP allows redefining)
      var fn;
      if (head instanceof Sym && self.builtins.has(head.name) && !self.globals.has(head.name)) {
        fn = self.builtins.get(head.name);
      } else {
        fn = yield* self.evalForm(head, env);
      }
      var args = [];
      for (var i = 1; i < form.length; i++) args.push(yield* self.evalForm(form[i], env));
      return yield* self.applyFunction(fn, args, env, form);
    } catch (err) {
      if (err instanceof LispError) {
        if (!err.form) err.form = self.formText();
        if (err.line === undefined) err.line = self.currentLine;
      }
      throw err;
    } finally {
      this.currentForm = prevForm;
      this.currentLine = prevLine;
    }
  };

  Engine.prototype.evalBody = function* (forms, env) {
    var v = null;
    for (var i = 0; i < forms.length; i++) v = yield* this.evalForm(forms[i], env);
    return v;
  };

  Engine.prototype.evalDefun = function* (form, env) {
    var name = form[1];
    if (!(name instanceof Sym)) fail('defun: name must be a symbol', { code: 'eval' });
    var lam = yield* this.makeLambda([S('LAMBDA'), form[2]].concat(form.slice(3)), env, name.name);
    this.globals.set(name.name, lam);
    if (/^C:/.test(name.name)) this.commandTable.set(name.name.slice(2), lam);
    return name;
  };

  Engine.prototype.makeLambda = function* (form, env, name) {
    var paramsForm = form[1];
    var arr = listToArray(paramsForm, 'defun/lambda argument list');
    var params = [], locals = [], afterSlash = false;
    for (var i = 0; i < arr.length; i++) {
      var p = arr[i];
      if (p instanceof Sym && p.name === '/') { afterSlash = true; continue; }
      if (!(p instanceof Sym)) fail('defun/lambda: argument names must be symbols, got ' + print(p, true), { code: 'eval' });
      (afterSlash ? locals : params).push(p.name);
    }
    return new Lambda(params, locals, form.slice(2), env, name);
  };

  Engine.prototype.evalSetq = function* (form, env) {
    if (form.length === 1) return null; // (setq) is valid and returns nil
    if ((form.length - 1) % 2 !== 0) {
      fail('setq: needs an even number of arguments (symbol value ...)', { code: 'eval' });
    }
    var v = null;
    for (var i = 1; i < form.length; i += 2) {
      var s = form[i];
      if (!(s instanceof Sym)) fail('setq: "' + print(s, true) + '" is not a symbol', { code: 'eval' });
      v = yield* this.evalForm(form[i + 1], env);
      this.assign(env, s, v);
    }
    return v;
  };

  Engine.prototype.evalIf = function* (form, env) {
    var test = yield* this.evalForm(form[1], env);
    if (!isNil(test)) return yield* this.evalForm(form[2], env);
    if (form.length > 3) return yield* this.evalForm(form[3], env);
    return null;
  };

  Engine.prototype.evalCond = function* (form, env) {
    for (var i = 1; i < form.length; i++) {
      var clause = form[i];
      if (!Array.isArray(clause)) fail('cond: clause is not a list: ' + print(clause, true), { code: 'eval' });
      var test = yield* this.evalForm(clause[0], env);
      if (!isNil(test)) {
        if (clause.length === 1) return test;
        return yield* this.evalBody(clause.slice(1), env);
      }
    }
    return null;
  };

  Engine.prototype.evalWhile = function* (form, env) {
    while (!isNil(yield* this.evalForm(form[1], env))) {
      yield* this.evalBody(form.slice(2), env);
      if (this.step()) yield { type: 'tick' };
    }
    return null;
  };

  Engine.prototype.evalRepeat = function* (form, env) {
    var n = num(yield* this.evalForm(form[1], env), 'repeat count');
    var count = Math.floor(n);
    for (var i = 0; i < count; i++) {
      yield* this.evalBody(form.slice(2), env);
      if (this.step()) yield { type: 'tick' };
    }
    return null;
  };

  Engine.prototype.evalForeach = function* (form, env) {
    var sym = form[1];
    if (!(sym instanceof Sym)) fail('foreach: first argument must be a symbol', { code: 'eval' });
    var seq = yield* this.evalForm(form[2], env);
    var items = isPickSet(seq) ? seq.ids.map(function (id) { return new Ename(id); }) : listToArray(seq, 'foreach list');
    for (var i = 0; i < items.length; i++) {
      this.assign(env, sym, items[i]);
      yield* this.evalBody(form.slice(3), env);
      if (this.step()) yield { type: 'tick' };
    }
    return null;
  };

  Engine.prototype.evalAnd = function* (form, env) {
    for (var i = 1; i < form.length; i++) {
      if (isNil(yield* this.evalForm(form[i], env))) return null;
    }
    return T;
  };

  Engine.prototype.evalOr = function* (form, env) {
    for (var i = 1; i < form.length; i++) {
      if (!isNil(yield* this.evalForm(form[i], env))) return T;
    }
    return null;
  };

  Engine.prototype.applyFunction = function* (fn, args, env, callForm) {
    var self = this;
    if (fn instanceof Builtin) {
      if (fn.min !== undefined && args.length < fn.min) {
        fail(fn.name.toLowerCase() + ': too few arguments (' + args.length + ')', { code: 'args' });
      }
      if (fn.max !== undefined && args.length > fn.max) {
        fail(fn.name.toLowerCase() + ': too many arguments (' + args.length + ')', { code: 'args' });
      }
      try {
        return yield* fn.fn(self, args, env);
      } catch (err) {
        if (err instanceof LispError) {
          if (!err.fn) err.fn = fn.name;
          if (!err.form && callForm) err.form = print(callForm, true);
        }
        throw err;
      }
    }
    if (fn instanceof Lambda) {
      if (this.depth >= this.limits.depth) {
        fail('recursion too deep (' + this.limits.depth + ') in ' + (fn.name || 'lambda'), { code: 'limit' });
      }
      var frame = new Frame(fn.env);
      for (var i = 0; i < fn.params.length; i++) frame.vars.set(fn.params[i], i < args.length ? args[i] : null);
      for (var j = 0; j < fn.locals.length; j++) frame.vars.set(fn.locals[j], null);
      this.depth++;
      try {
        return yield* this.evalBody(fn.body, frame);
      } finally { this.depth--; }
    }
    if (fn instanceof Sym) {
      // symbol used as function: look up again (builtins are not values)
      var b = this.builtins.get(fn.name);
      if (b && !b.special) return yield* this.applyFunction(b, args, env, callForm);
      var v = this.lookup(env, fn);
      if (v && v !== fn) return yield* this.applyFunction(v, args, env, callForm);
    }
    if (isNil(fn)) {
      var head = callForm && callForm[0];
      var nm = head instanceof Sym ? head.name : print(head, true);
      if (head instanceof Sym && !this.hasBuiltin(nm) && !this.globals.has(nm)) {
        this.emit({ type: 'unsupported', data: { name: nm, form: this.formText(), line: this.currentLine } });
        if (/^VLA-|^VLAX-/.test(nm)) {
          fail(nm.toLowerCase() + ' is unsupported in OSACAD (there is no COM on Android; only the mapped vla calls work)', { code: 'unsupported', unsupported: true });
        }
        fail('unsupported function: ' + nm + ' (not implemented in OSACAD)', { code: 'unsupported', unsupported: true });
      }
      fail('no function: ' + nm, { code: 'eval' });
    }
    fail('bad function: ' + print(fn, true), { code: 'eval' });
  };

  /* ---- run driver ------------------------------------------------------- */

  Engine.prototype.scan = function (source) {
    var out = { functions: [], writesFiles: [], deletesFiles: [], readsFiles: [], commands: [], layersMentioned: [], risk: 'none' };
    var forms;
    try { forms = new Reader(String(source)).readAll(); } catch (e) { return out; }
    var self = this;
    var defined = Object.create(null);
    (function collect(x) {
      if (Array.isArray(x)) {
        if (x[0] instanceof Sym && x[0].name === 'DEFUN' && x[1] instanceof Sym) defined[x[1].name] = 1;
        for (var i = 0; i < x.length; i++) collect(x[i]);
      } else if (x instanceof Dotted) { collect(x.a); collect(x.d); }
    })(forms);
    walk(forms);
    out.functions.sort();
    out.commands.sort();
    out.layersMentioned.sort();
    if (out.deletesFiles.length) out.risk = 'deletes';
    else if (out.writesFiles.length) out.risk = 'writes';
    return out;

    function walk(x) {
      if (Array.isArray(x)) {
        if (x[0] instanceof Sym) {
          var n = x[0].name;
          if (!self.builtins.has(n) && !defined[n] && !/^C:/.test(n) && !['QUOTE', 'FUNCTION', 'LAMBDA', 'DEFUN', 'SETQ', 'IF', 'PROGN', 'COND', 'WHILE', 'REPEAT', 'FOREACH', 'AND', 'OR', 'SET'].includes(n)) {
            if (out.functions.indexOf(n) < 0) out.functions.push(n);
          }
          if (n === 'COMMAND' && x[1]) {
            var cn = x[1];
            if (typeof cn === 'string') out.commands.push(cn.replace(/^[_.]+/, '').toUpperCase());
            else if (cn instanceof Sym) out.commands.push(cn.name);
          }
          if (n === 'OPEN') {
            var mode = x[2];
            if (mode instanceof Sym && (mode.name === 'W' || mode.name === 'A')) out.writesFiles.push(print(x, true));
          }
          if (n === 'VL-FILE-DELETE' || n === 'VL-FILE-RENAME') out.deletesFiles.push(print(x, true));
          if (n === 'WRITE-LINE' || n === 'VL-FILE-COPY') out.writesFiles.push(print(x, true));
          if (n === 'LOAD' && typeof x[1] === 'string') out.readsFiles.push(x[1]);
        }
        for (var i = 0; i < x.length; i++) walk(x[i]);
      } else if (x instanceof Dotted) { walk(x.a); walk(x.d); }
    }
  };

  Engine.prototype.run = function (source, opts) {
    opts = opts || {};
    var self = this;
    this.report = {
      name: opts.name || 'lisp',
      status: 'running',
      layers: this.scopeList(),
      started: Date.now(),
      ended: null,
      steps: 0,
      commands: [],
      created: [],
      changed: [],
      erased: [],
      unsupported: [],
      blocked: [],
      notes: [],
      warnings: [],
      inputs: [],
      errors: [],
      messages: [],
      files: [],
      value: null
    };
    this.steps = 0;
    this.depth = 0;
    this.currentForm = null;
    this.currentLine = null;
    this.gen = null;
    this.lastRequest = null;
    this.pendingConfirm = null;

    var forms;
    try {
      forms = new Reader(String(source)).readAll();
    } catch (e) {
      return this.finishError(e);
    }
    this.emit({ type: 'run-start', data: { name: this.report.name, layers: this.scopeList(), forms: forms.length } });
    this.gen = this.program(forms);
    return this.pump();
  };

  Engine.prototype.program = function* (forms) {
    var env = new Frame(null);
    // globals live in the engine; the root frame sees them through lookup fallback
    var self = this;
    var value = null;
    try {
      for (var i = 0; i < forms.length; i++) {
        value = yield* self.evalForm(forms[i], env);
      }
      return value;
    } catch (err) {
      throw err;
    }
  };

  Engine.prototype.pump = function (budget) {
    if (!this.gen) return { status: 'idle', report: this.report };
    var left = budget || this.limits.pump;
    var self = this;
    try {
      for (;;) {
        var res = this.gen.next();
        if (res.done) {
          return this.finishOk(res.value);
        }
        var req = res.value;
        if (req && req.type === 'tick') {
          if (--left <= 0) {
            this.report.status = 'running';
            return { status: 'running', report: this.report };
          }
          continue;
        }
        if (req && req.type === 'input') {
          this.lastRequest = req;
          this.report.status = 'awaiting';
          this.emit({ type: 'input', data: { kind: req.kind, prompt: req.prompt, command: req.command || null } });
          return { status: 'awaiting', request: req, report: this.report };
        }
        if (req && req.type === 'confirm') {
          this.pendingConfirm = req;
          this.report.status = 'awaiting';
          return { status: 'awaiting', request: req, report: this.report };
        }
        // unknown yield: pass it back
        this.lastRequest = req;
        return { status: 'awaiting', request: req, report: this.report };
      }
    } catch (err) {
      /* 0.31.403: (exit) ends the routine normally - what it did stays, and the run closes as a finished run, not an error */
      if (err && err.lispExit) return this.finishOk(null);
      return this.finishError(err);
    }
  };

  Engine.prototype.resume = function (value) {
    if (!this.gen) return { status: 'idle', report: this.report };
    if (this.pendingConfirm) {
      this.pendingConfirm = null;
    }
    this.lastRequest = null;
    try {
      var res = this.gen.next(value);
      return this.handleStep(res);
    } catch (err) {
      return this.finishError(err);
    }
  };

  Engine.prototype.handleStep = function (res) {
    if (res.done) return this.finishOk(res.value);
    var req = res.value;
    if (req && req.type === 'tick') return this.pump();
    this.lastRequest = req;
    this.report.status = 'awaiting';
    if (req && req.type === 'input') {
      this.emit({ type: 'input', data: { kind: req.kind, prompt: req.prompt, command: req.command || null } });
    }
    return { status: 'awaiting', request: req, report: this.report };
  };

  Engine.prototype.finishOk = function (value) {
    var rep = this.report;
    rep.status = 'ok';
    rep.value = value;
    rep.steps = this.steps;
    rep.ended = Date.now();
    rep.durationMs = rep.ended - rep.started;
    this.gen = null;
    this.closeFiles();
    this.emit({ type: 'run-end', data: summarize(rep) });
    return { status: 'done', value: value, report: rep, summary: summarize(rep) };
  };

  Engine.prototype.finishError = function (err) {
    /* 0.31.403: (exit) is a normal ending, wherever the throw surfaces. It used to be "unsupported function: EXIT" and the
       routine died on its last line with nothing drawn. */
    if (err && (err.lispExit || /routine ended by \(exit\)/.test(String(err.message || "")))) return this.finishOk(null);

    var rep = this.report;
    var le = err instanceof LispError ? err : new LispError(String(err && err.message || err), { code: 'internal' });
    rep.status = (le.code === 'scope' || le.code === 'blocked') ? 'blocked' : 'error';
    rep.errors.push({ message: le.message, code: le.code, form: le.form || this.formText(), line: le.line, fn: le.fn });
    rep.steps = this.steps;
    rep.ended = Date.now();
    rep.durationMs = rep.ended - rep.started;
    this.gen = null;
    this.closeFiles();
    // AutoLISP *error* handler
    var handler = this.globals.get('*ERROR*');
    if (handler && !this.inErrorHandler) {
      this.inErrorHandler = true;
      try {
        var g = this.applyFunction(handler, [le.message], new Frame(null), null);
        var r = g.next(), guard = 0;
        while (!r.done && ++guard < 50) r = g.next(null);
      } catch (e2) { /* handler errors are not re-entered */ }
      this.inErrorHandler = false;
    }
    this.emit({ type: 'run-end', data: summarize(rep) });
    return {
      status: rep.status,
      error: { message: le.message, code: le.code, form: le.form, line: le.line, fn: le.fn, unsupported: le.unsupported },
      report: rep,
      summary: summarize(rep)
    };
  };

  Engine.prototype.cancel = function (reason) {
    if (!this.gen) return { status: 'idle', report: this.report };
    this.report.status = 'cancelled';
    this.report.errors.push({ message: 'cancelled: ' + (reason || 'by user'), code: 'cancelled' });
    this.report.ended = Date.now();
    this.report.durationMs = this.report.ended - this.report.started;
    this.gen = null;
    this.closeFiles();
    return { status: 'cancelled', report: this.report };
  };

  Engine.prototype.closeFiles = function () {
    for (var i = 0; i < this.fileHandles.length; i++) this.fileHandles[i].open = false;
    this.fileHandles = [];
  };

  function summarize(rep) {
    return {
      status: rep.status,
      name: rep.name,
      layers: rep.layers,
      commands: rep.commands.length,
      created: rep.created.length,
      changed: rep.changed.length,
      erased: rep.erased.length,
      unsupported: rep.unsupported.length,
      blocked: rep.blocked.length,
      warnings: rep.warnings.length,
      errors: rep.errors.length,
      steps: rep.steps,
      durationMs: rep.durationMs
    };
  }

  /* ---- convenience: synchronous run with canned answers ----------------- */

  Engine.prototype.runSync = function (source, opts) {
    opts = opts || {};
    var answers = (opts.answers || []).slice();
    var res = this.run(source, opts);
    var guard = 0;
    while (res.status === 'awaiting' || res.status === 'running') {
      if (++guard > 10000) throw new Error('runSync: too many suspend points');
      if (res.status === 'running') { res = this.pump(); continue; }
      var req = res.request;
      if (req && req.type === 'confirm') {
        var ok = opts.confirm ? opts.confirm(req) : false;
        res = this.resume(ok);
      } else {
        res = this.resume(answers.length ? answers.shift() : null);
      }
    }
    return res;
  };

  /* ---- commands (C:NAME) ------------------------------------------------ */

  Engine.prototype.commands = function () { return Array.from(this.commandTable.keys()).sort(); };

  Engine.prototype.runCommand = function (name, opts) {
    var key = String(name).toUpperCase().replace(/^C:/, '');
    var lam = this.commandTable.get(key);
    if (!lam) fail('unknown LISP command: ' + key, { code: 'command' });
    opts = opts || {};
    var self = this;
    this.report = {
      name: 'C:' + key, status: 'running', layers: this.scopeList(), started: Date.now(), ended: null,
      steps: 0, commands: [], created: [], changed: [], erased: [], unsupported: [], blocked: [],
      warnings: [], notes: [], inputs: [], errors: [], messages: [], files: [], value: null
    };
    this.steps = 0; this.depth = 0; this.currentForm = null; this.currentLine = null;
    this.gen = null;
    this.gen = (function* () { return yield* self.applyFunction(lam, [], new Frame(null), [S('C:' + key)]); })();
    return this.pump();
  };

  /* ---- exports ---------------------------------------------------------- */

  E.version = '1.0.0';
  E.create = function (opts) { return new Engine(opts); };
  E.Engine = Engine;
  E.read = function (src) { return new Reader(String(src)).readAll(); };
  E.print = print;
  E.values = {
    S: S, Sym: Sym, T: T, Real: Real, Dotted: Dotted, Ename: Ename, PickSet: PickSet, Lambda: Lambda,
    isNil: isNil, isNum: isNum, isReal: isReal, isStr: isStr, isList: isList, isSym: isSym,
    isEname: isEname, isPickSet: isPickSet, isLambda: isLambda, num: num, mkNum: mkNum,
    car: car, cdr: cdr, listToArray: listToArray, mkList: mkList, toPoint: toPoint,
    fromPoint: fromPoint, fmtNum: fmtNum, fail: fail, LispError: LispError, FileHandle: FileHandle,
    lineOf: lineOf
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = E;
})(typeof globalThis !== 'undefined' ? globalThis : this);
