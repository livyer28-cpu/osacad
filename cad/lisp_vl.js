/* OSACAD AutoLISP engine - layer 2: the vl- functions
 * Pure list and string work (Visual LISP library functions). Load after
 * lisp_engine.js and lisp_builtins.js. Complete for the documented set;
 * anything else stays an explicit unsupported error.
 */
(function (root) {
  'use strict';
  var E = root.LispEngine || (root.LispEngine = {});
  var V;

  function CatchAll(message) { this.message = message; }

  function install(engine) {
    V = E.values;
    var S = V.S, T = V.T, Real = V.Real, Dotted = V.Dotted, Ename = V.Ename;
    var isNil = V.isNil, isNum = V.isNum, num = V.num, mkNum = V.mkNum;
    var listToArray = V.listToArray, mkList = V.mkList, print = E.print, fail = V.fail;

    function def(name, fn, opts) { engine.defineBuiltin(name, fn, opts); }
    function needStr(v, fn) {
      if (typeof v !== 'string') fail(fn + ': bad argument type: stringp ' + print(v, true), { code: 'type' });
      return v;
    }
    function needList(v, fn) {
      if (!Array.isArray(v) && !(v instanceof Dotted) && !isNil(v)) fail(fn + ': bad argument type: listp ' + print(v, true), { code: 'type' });
      return listToArray(v, fn);
    }
    function truthy(v) { return isNil(v) ? null : T; }
    function designator(fn, env) {
      if (fn instanceof V.Lambda) return fn;
      if (fn instanceof V.Sym) {
        var g = engine.globals.get(fn.name);
        if (g) return g;
        return engine.builtins.get(fn.name) || null;
      }
      if (typeof fn === 'string') return engine.builtins.get(fn.toUpperCase()) || null;
      if (Array.isArray(fn) && fn[0] instanceof V.Sym && fn[0].name === 'LAMBDA') {
        var arr = listToArray(fn[1], 'lambda');
        var params = [], locals = [], afterSlash = false;
        for (var i = 0; i < arr.length; i++) {
          var p = arr[i];
          if (p instanceof V.Sym && p.name === '/') { afterSlash = true; continue; }
          (afterSlash ? locals : params).push(p.name);
        }
        return new V.Lambda(params, locals, fn.slice(2), env, 'lambda');
      }
      return null;
    }
    function call(eng, fn, args, env, what) {
      var f = designator(fn, env);
      if (!f) fail(what + ': bad function: ' + print(fn, true), { code: 'eval' });
      return eng.applyFunction(f, args, env, null);
    }

    /* ------------------------------------------------------- strings (vl) */

    def('VL-STRING-SEARCH', function (eng, a) {
      var needle = needStr(a[0], 'vl-string-search'), hay = needStr(a[1], 'vl-string-search');
      var start = a.length > 2 ? Math.trunc(num(a[2], 'vl-string-search')) : 0;
      var i = hay.indexOf(needle, start);
      return i < 0 ? null : i;
    }, { min: 2, max: 3 });
    def('VL-STRING-SUBST', function (eng, a) {
      var nw = needStr(a[0], 'vl-string-subst'), old = needStr(a[1], 'vl-string-subst'), s = needStr(a[2], 'vl-string-subst');
      var start = a.length > 3 ? Math.trunc(num(a[3], 'vl-string-subst')) : 0;
      var i = s.indexOf(old, start);
      if (i < 0) return s;
      return s.slice(0, i) + nw + s.slice(i + old.length);
    }, { min: 3, max: 4 });
    def('VL-STRING-TRANSLATE', function (eng, a) {
      var from = needStr(a[0], 'vl-string-translate'), to = needStr(a[1], 'vl-string-translate'), s = needStr(a[2], 'vl-string-translate');
      if (from.length !== to.length) fail('vl-string-translate: the two character sets must be the same length', { code: 'args' });
      var out = '';
      for (var i = 0; i < s.length; i++) {
        var k = from.indexOf(s[i]);
        out += k < 0 ? s[i] : to[k];
      }
      return out;
    }, { min: 3, max: 3 });
    def('VL-STRING-TRIM', function (eng, a) {
      var chars = needStr(a[0], 'vl-string-trim'), s = needStr(a[1], 'vl-string-trim');
      var i = 0, j = s.length;
      while (i < j && chars.indexOf(s[i]) >= 0) i++;
      while (j > i && chars.indexOf(s[j - 1]) >= 0) j--;
      return s.slice(i, j);
    }, { min: 2, max: 2 });
    def('VL-STRING-LEFT-TRIM', function (eng, a) {
      var chars = needStr(a[0], 'vl-string-left-trim'), s = needStr(a[1], 'vl-string-left-trim');
      var i = 0;
      while (i < s.length && chars.indexOf(s[i]) >= 0) i++;
      return s.slice(i);
    }, { min: 2, max: 2 });
    def('VL-STRING-RIGHT-TRIM', function (eng, a) {
      var chars = needStr(a[0], 'vl-string-right-trim'), s = needStr(a[1], 'vl-string-right-trim');
      var j = s.length;
      while (j > 0 && chars.indexOf(s[j - 1]) >= 0) j--;
      return s.slice(0, j);
    }, { min: 2, max: 2 });
    def('VL-STRING-MISMATCH', function (eng, a) {
      var s1 = needStr(a[0], 'vl-string-mismatch'), s2 = needStr(a[1], 'vl-string-mismatch');
      var n = Math.min(s1.length, s2.length), i = 0;
      while (i < n && s1[i] === s2[i]) i++;
      return i;
    }, { min: 2, max: 2 });
    def('VL-STRING-POSITION', function (eng, a) {
      var ch = a[0];
      var code = typeof ch === 'string' ? ch.charCodeAt(0) : Math.trunc(num(ch, 'vl-string-position'));
      var s = needStr(a[1], 'vl-string-position');
      var start = a.length > 2 ? Math.trunc(num(a[2], 'vl-string-position')) : 0;
      var fromEnd = a.length > 3 && !isNil(a[3]);
      if (fromEnd) {
        for (var i = Math.min(start, s.length - 1); i >= 0; i--) if (s.charCodeAt(i) === code) return i;
      } else {
        for (var j = Math.max(0, start); j < s.length; j++) if (s.charCodeAt(j) === code) return j;
      }
      return null;
    }, { min: 2, max: 4 });
    def('VL-STRING->LIST', function (eng, a) {
      var s = needStr(a[0], 'vl-string->list');
      var out = [];
      for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
      return mkList(out);
    }, { min: 1, max: 1 });
    def('VL-LIST->STRING', function (eng, a) {
      var arr = needList(a[0], 'vl-list->string');
      var out = '';
      for (var i = 0; i < arr.length; i++) out += String.fromCharCode(Math.trunc(num(arr[i])));
      return out;
    }, { min: 1, max: 1 });
    def('VL-PRINC-TO-STRING', function (eng, a) {
      return print(a[0], false);
    }, { min: 1, max: 1 });
    def('VL-PRIN1-TO-STRING', function (eng, a) {
      return print(a[0], true);
    }, { min: 1, max: 1 });

    /* --------------------------------------------------------- lists (vl) */

    def('VL-POSITION', function (eng, a) {
      var arr = needList(a[1], 'vl-position');
      for (var i = 0; i < arr.length; i++) if (equalish(arr[i], a[0])) return i;
      return null;
    }, { min: 2, max: 2 });
    function equalish(x, y) {
      if (isNil(x) && isNil(y)) return true;
      if (isNum(x) && isNum(y)) return num(x) === num(y);
      if (typeof x === 'string' && typeof y === 'string') return x === y;
      if (x instanceof Ename && y instanceof Ename) return x.id === y.id;
      return x === y;
    }
    def('VL-REMOVE', function (eng, a) {
      var arr = needList(a[1], 'vl-remove');
      return mkList(arr.filter(function (x) { return !equalish(x, a[0]); }));
    }, { min: 2, max: 2 });
    def('VL-REMOVE-IF', function* (eng, a, env) {
      var arr = needList(a[1], 'vl-remove-if');
      var out = [];
      for (var i = 0; i < arr.length; i++) {
        var r = yield* call(eng, a[0], [arr[i]], env, 'vl-remove-if');
        if (isNil(r)) out.push(arr[i]);
      }
      return mkList(out);
    }, { min: 2, max: 2 });
    def('VL-REMOVE-IF-NOT', function* (eng, a, env) {
      var arr = needList(a[1], 'vl-remove-if-not');
      var out = [];
      for (var i = 0; i < arr.length; i++) {
        var r = yield* call(eng, a[0], [arr[i]], env, 'vl-remove-if-not');
        if (!isNil(r)) out.push(arr[i]);
      }
      return mkList(out);
    }, { min: 2, max: 2 });
    def('VL-MEMBER-IF', function* (eng, a, env) {
      var arr = needList(a[1], 'vl-member-if');
      for (var i = 0; i < arr.length; i++) {
        if (!isNil(yield* call(eng, a[0], [arr[i]], env, 'vl-member-if'))) return mkList(arr.slice(i));
      }
      return null;
    }, { min: 2, max: 2 });
    def('VL-MEMBER-IF-NOT', function* (eng, a, env) {
      var arr = needList(a[1], 'vl-member-if-not');
      for (var i = 0; i < arr.length; i++) {
        if (isNil(yield* call(eng, a[0], [arr[i]], env, 'vl-member-if-not'))) return mkList(arr.slice(i));
      }
      return null;
    }, { min: 2, max: 2 });
    def('VL-EVERY', function* (eng, a, env) {
      var arr = needList(a[1], 'vl-every');
      for (var i = 0; i < arr.length; i++) {
        if (isNil(yield* call(eng, a[0], [arr[i]], env, 'vl-every'))) return null;
      }
      return T;
    }, { min: 2, max: 2 });
    def('VL-SOME', function* (eng, a, env) {
      var arr = needList(a[1], 'vl-some');
      for (var i = 0; i < arr.length; i++) {
        var r = yield* call(eng, a[0], [arr[i]], env, 'vl-some');
        if (!isNil(r)) return r;
      }
      return null;
    }, { min: 2, max: 2 });
    def('VL-SORT', function* (eng, a, env) {
      var arr = needList(a[0], 'vl-sort');
      var f = designator(a[1], env);
      if (!f) fail('vl-sort: bad function: ' + print(a[1], true), { code: 'eval' });
      var decorated = arr.map(function (x, i) { return { x: x, i: i }; });
      var err = null;
      // simple insertion sort: comparator is a Lisp function and may yield
      var out = [];
      for (var i = 0; i < decorated.length; i++) {
        var item = decorated[i];
        var placed = false;
        for (var j = 0; j < out.length; j++) {
          var less = yield* eng.applyFunction(f, [item.x, out[j].x], env, null);
          if (!isNil(less)) { out.splice(j, 0, item); placed = true; break; }
        }
        if (!placed) out.push(item);
      }
      // vl-sort removes duplicates (comparator false in both directions)
      var res = [];
      for (var k = 0; k < out.length; k++) {
        if (!res.length) { res.push(out[k]); continue; }
        var a1 = yield* eng.applyFunction(f, [out[k].x, res[res.length - 1].x], env, null);
        var a2 = yield* eng.applyFunction(f, [res[res.length - 1].x, out[k].x], env, null);
        if (isNil(a1) && isNil(a2)) continue; // duplicate
        res.push(out[k]);
      }
      return mkList(res.map(function (d) { return d.x; }));
    }, { min: 2, max: 2 });
    def('VL-LIST*', function (eng, a) {
      if (!a.length) return null;
      var out = a.slice(0, a.length - 1);
      return mkList(out.concat(needList(a[a.length - 1], 'vl-list*')));
    }, { min: 1 });
    def('VL-CONSP', function (eng, a) {
      return (Array.isArray(a[0]) || a[0] instanceof Dotted) ? T : null;
    }, { min: 1, max: 1 });
    def('VL-LISTP', function (eng, a) {
      return (Array.isArray(a[0]) || isNil(a[0])) ? T : null;
    }, { min: 1, max: 1 });
    def('VL-SYMBOL-NAME', function (eng, a) {
      if (!(a[0] instanceof V.Sym)) fail('vl-symbol-name: bad argument type: symbolp ' + print(a[0], true), { code: 'type' });
      return a[0].name;
    }, { min: 1, max: 1 });
    def('VL-SYMBOL-VALUE', function (eng, a) {
      if (!(a[0] instanceof V.Sym)) fail('vl-symbol-value: bad argument type: symbolp ' + print(a[0], true), { code: 'type' });
      return engine.lookup(eng._env || null, a[0]);
    }, { min: 1, max: 1 });
    def('VL-SYMBOLP', function (eng, a) {
      return a[0] instanceof V.Sym ? T : null;
    }, { min: 1, max: 1 });

    def('VL-FILENAME-BASE', function (eng, a) {
      var p = needStr(a[0], 'vl-filename-base');
      var base = p.replace(/^.*[\\/]/, '');
      var dot = base.lastIndexOf('.');
      return dot > 0 ? base.slice(0, dot) : base;
    }, { min: 1, max: 1 });
    def('VL-FILENAME-DIRECTORY', function (eng, a) {
      var p = needStr(a[0], 'vl-filename-directory');
      var i = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'));
      return i < 0 ? '' : p.slice(0, i + 1);
    }, { min: 1, max: 1 });
    def('VL-FILENAME-EXTENSION', function (eng, a) {
      var p = needStr(a[0], 'vl-filename-extension');
      var base = p.replace(/^.*[\\/]/, '');
      var dot = base.lastIndexOf('.');
      return dot > 0 ? base.slice(dot) : '';
    }, { min: 1, max: 1 });

    /* --------------------------------------------------- error trapping (vl) */

    def('VL-CATCH-ALL-APPLY', function* (eng, a, env) {
      var f = designator(a[0], env);
      if (!f) fail('vl-catch-all-apply: bad function: ' + print(a[0], true), { code: 'eval' });
      var args = needList(a[1], 'vl-catch-all-apply');
      try {
        return yield* eng.applyFunction(f, args, env, null);
      } catch (err) {
        if (err instanceof V.LispError) return new CatchAll(err.message);
        throw err;
      }
    }, { min: 2, max: 2 });
    def('VL-CATCH-ALL-ERROR-P', function (eng, a) {
      return a[0] instanceof CatchAll ? T : null;
    }, { min: 1, max: 1 });
    def('VL-CATCH-ALL-ERROR-MESSAGE', function (eng, a) {
      if (!(a[0] instanceof CatchAll)) return null;
      return a[0].message;
    }, { min: 1, max: 1 });

    /* ------------------------------------------------------------- system */

    def('VL-LOAD-COM', function (eng) {
      eng.emit({ type: 'message', data: { kind: 'info', text: 'vl-load-com: OSACAD emulates the common vla/vlax calls without COM' } });
      return null;
    }, { min: 0, max: 0 });

    E.vlFunctionList = Array.from(engine.builtins.keys()).sort();
    E.CatchAll = CatchAll;
  }

  E.installVL = install;
  if (typeof module !== 'undefined' && module.exports) module.exports = E;
})(typeof globalThis !== 'undefined' ? globalThis : this);
