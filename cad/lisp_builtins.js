/* OSACAD AutoLISP engine - layer 1 builtins (AutoLISP proper)
 * Load after lisp_engine.js. Registers the standard AutoLISP function set on
 * the engine. Every name is the real AutoLISP name; anything not implemented
 * is registered as an explicit "unsupported in OSACAD" error, never a no-op.
 */
(function (root) {
  'use strict';
  var E = root.LispEngine || (root.LispEngine = {});
  var V = null; // E.values, set at install time

  function install(engine) {
    V = E.values;
    var S = V.S, T = V.T, Real = V.Real, Dotted = V.Dotted, Ename = V.Ename, PickSet = V.PickSet;
    var isNil = V.isNil, isNum = V.isNum, isReal = V.isReal, num = V.num, mkNum = V.mkNum;
    var car = V.car, cdr = V.cdr, listToArray = V.listToArray, mkList = V.mkList;
    var toPoint = V.toPoint, fromPoint = V.fromPoint, print = E.print, fail = V.fail;

    function def(name, fn, opts) { engine.defineBuiltin(name, fn, opts); }
    function needStr(v, fn) {
      if (typeof v !== 'string') fail(fn + ': bad argument type: stringp ' + print(v, true), { code: 'type' });
      return v;
    }
    function needList(v, fn) {
      if (!Array.isArray(v) && !(v instanceof Dotted)) fail(fn + ': bad argument type: listp ' + print(v, true), { code: 'type' });
      return v;
    }
    function truthy(v) { return isNil(v) ? null : T; }
    function isTruthy(v) { return !isNil(v); }

    /* ---------------------------------------------------------- arithmetic */

    def('+', function (eng, a) {
      if (!a.length) return 0;
      var real = false, sum = 0;
      for (var i = 0; i < a.length; i++) { if (isReal(a[i])) real = true; sum += num(a[i], '+'); }
      return mkNum(sum, real);
    });
    def('-', function (eng, a) {
      if (!a.length) return 0;
      if (a.length === 1) return mkNum(-num(a[0], '-'), isReal(a[0]));
      var real = isReal(a[0]), r = num(a[0], '-');
      for (var i = 1; i < a.length; i++) { if (isReal(a[i])) real = true; r -= num(a[i], '-'); }
      return mkNum(r, real);
    });
    def('*', function (eng, a) {
      if (!a.length) return 1;
      var real = false, r = 1;
      for (var i = 0; i < a.length; i++) { if (isReal(a[i])) real = true; r *= num(a[i], '*'); }
      return mkNum(r, real);
    });
    def('/', function (eng, a) {
      if (!a.length) return 0;
      if (a.length === 1) {
        if (num(a[0]) === 0) fail('divide by zero', { code: 'math' });
        return mkNum(1 / num(a[0]), true);
      }
      var real = isReal(a[0]), r = num(a[0], '/');
      for (var i = 1; i < a.length; i++) {
        if (isReal(a[i])) real = true;
        var d = num(a[i], '/');
        if (d === 0) fail('divide by zero', { code: 'math' });
        r = r / d;
      }
      if (!real) r = Math.trunc(r);
      return mkNum(r, real);
    });
    def('1+', function (eng, a) { return mkNum(num(a[0], '1+') + 1, isReal(a[0])); }, { min: 1, max: 1 });
    def('1-', function (eng, a) { return mkNum(num(a[0], '1-') - 1, isReal(a[0])); }, { min: 1, max: 1 });
    def('ABS', function (eng, a) { return mkNum(Math.abs(num(a[0], 'abs')), isReal(a[0])); }, { min: 1, max: 1 });
    def('FIX', function (eng, a) { return Math.trunc(num(a[0], 'fix')); }, { min: 1, max: 1 });
    def('FLOAT', function (eng, a) { return new Real(num(a[0], 'float')); }, { min: 1, max: 1 });
    def('REM', function (eng, a) {
      var d = num(a[1], 'rem');
      if (d === 0) fail('divide by zero', { code: 'math' });
      return mkNum(num(a[0], 'rem') % d, isReal(a[0]) || isReal(a[1]));
    }, { min: 2, max: 2 });
    def('GCD', function (eng, a) {
      var x = Math.abs(Math.trunc(num(a[0], 'gcd'))), y = Math.abs(Math.trunc(num(a[1], 'gcd')));
      while (y) { var t = y; y = x % y; x = t; }
      return x;
    }, { min: 2, max: 2 });
    def('LOGAND', function (eng, a) {
      var r = -1;
      for (var i = 0; i < a.length; i++) r &= Math.trunc(num(a[i], 'logand'));
      return r;
    }, { min: 1 });
    def('LOGIOR', function (eng, a) {
      var r = 0;
      for (var i = 0; i < a.length; i++) r |= Math.trunc(num(a[i], 'logior'));
      return r;
    }, { min: 1 });
    def('LOGXOR', function (eng, a) {
      var r = 0;
      for (var i = 0; i < a.length; i++) r ^= Math.trunc(num(a[i], 'logxor'));
      return r;
    }, { min: 1 });
    def('LSH', function (eng, a) {
      var v = Math.trunc(num(a[0], 'lsh')), n = Math.trunc(num(a[1], 'lsh'));
      return n >= 0 ? v << n : v >> (-n);
    }, { min: 2, max: 2 });
    def('MIN', function (eng, a) {
      var r = num(a[0]), real = isReal(a[0]);
      for (var i = 1; i < a.length; i++) { if (isReal(a[i])) real = true; r = Math.min(r, num(a[i])); }
      return mkNum(r, real);
    }, { min: 1 });
    def('MAX', function (eng, a) {
      var r = num(a[0]), real = isReal(a[0]);
      for (var i = 1; i < a.length; i++) { if (isReal(a[i])) real = true; r = Math.max(r, num(a[i])); }
      return mkNum(r, real);
    }, { min: 1 });
    def('SQRT', function (eng, a) {
      var x = num(a[0], 'sqrt');
      if (x < 0) fail('sqrt of a negative number', { code: 'math' });
      return new Real(Math.sqrt(x));
    }, { min: 1, max: 1 });
    def('EXPT', function (eng, a) { return new Real(Math.pow(num(a[0], 'expt'), num(a[1], 'expt'))); }, { min: 2, max: 2 });
    def('EXP', function (eng, a) { return new Real(Math.exp(num(a[0], 'exp'))); }, { min: 1, max: 1 });
    def('LOG', function (eng, a) { return new Real(Math.log(num(a[0], 'log'))); }, { min: 1, max: 1 });
    def('SIN', function (eng, a) { return new Real(Math.sin(num(a[0], 'sin'))); }, { min: 1, max: 1 });
    def('COS', function (eng, a) { return new Real(Math.cos(num(a[0], 'cos'))); }, { min: 1, max: 1 });
    def('ATAN', function (eng, a) {
      if (a.length === 2) return new Real(Math.atan2(num(a[0], 'atan'), num(a[1], 'atan')));
      return new Real(Math.atan(num(a[0], 'atan')));
    }, { min: 1, max: 2 });
    def('ZEROP', function (eng, a) { return num(a[0], 'zerop') === 0 ? T : null; }, { min: 1, max: 1 });
    def('MINUSP', function (eng, a) { return num(a[0], 'minusp') < 0 ? T : null; }, { min: 1, max: 1 });
    def('NUMBERP', function (eng, a) { return isNum(a[0]) ? T : null; }, { min: 1, max: 1 });

    /* --------------------------------------------------------- comparison */

    function cmpValues(x, y) {
      // AutoLISP: numbers by value, strings by content, everything else by identity
      if (isNil(x) && isNil(y)) return true;
      if (isNil(x) || isNil(y)) return false;
      if (isNum(x) && isNum(y)) return num(x) === num(y);
      if (typeof x === 'string' && typeof y === 'string') return x === y;
      if (x instanceof Ename && y instanceof Ename) return x.id === y.id;
      if (x instanceof V.Sym && y instanceof V.Sym) return x.name === y.name;
      return x === y;
    }
    def('=', function (eng, a) {
      for (var i = 1; i < a.length; i++) {
        if (cmpValues(a[i - 1], a[i]) !== true) return null;
      }
      return T;
    }, { min: 1 });
    def('/=', function (eng, a) {
      if (a.length < 2) return T;
      for (var i = 1; i < a.length; i++) if (cmpValues(a[0], a[i]) === true) return null;
      return T;
    }, { min: 1 });
    function numCmp(name, fn) {
      def(name, function (eng, a) {
        for (var i = 1; i < a.length; i++) if (!fn(num(a[i - 1], name), num(a[i], name))) return null;
        return T;
      }, { min: 2 });
    }
    numCmp('<', function (x, y) { return x < y; });
    numCmp('<=', function (x, y) { return x <= y; });
    numCmp('>', function (x, y) { return x > y; });
    numCmp('>=', function (x, y) { return x >= y; });

    def('EQ', function (eng, a) {
      var x = a[0], y = a[1];
      if (isNil(x) && isNil(y)) return T;
      if (isNum(x) && isNum(y)) return num(x) === num(y) ? T : null;
      if (typeof x === 'string' && typeof y === 'string') return x === y ? T : null;
      if (x instanceof Ename && y instanceof Ename) return x.id === y.id ? T : null;
      return x === y ? T : null;
    }, { min: 2, max: 2 });
    def('EQUAL', function (eng, a) {
      var fuzz = a.length > 2 ? num(a[2], 'equal') : 0;
      return deepEqual(a[0], a[1], fuzz) ? T : null;
    }, { min: 2, max: 3 });
    function deepEqual(x, y, fuzz) {
      if (isNil(x) && isNil(y)) return true;
      if (isNum(x) && isNum(y)) return Math.abs(num(x) - num(y)) <= fuzz;
      if (typeof x === 'string' && typeof y === 'string') return x === y;
      if (x instanceof Ename && y instanceof Ename) return x.id === y.id;
      if (x instanceof Dotted && y instanceof Dotted) return deepEqual(x.a, y.a, fuzz) && deepEqual(x.d, y.d, fuzz);
      if (Array.isArray(x) && Array.isArray(y)) {
        if (x.length !== y.length) return false;
        for (var i = 0; i < x.length; i++) if (!deepEqual(x[i], y[i], fuzz)) return false;
        return true;
      }
      return x === y;
    }

    /* --------------------------------------------------------- predicates */

    def('NULL', function (eng, a) { return isNil(a[0]) ? T : null; }, { min: 1, max: 1 });
    def('NOT', function (eng, a) { return isNil(a[0]) ? T : null; }, { min: 1, max: 1 });
    def('ATOM', function (eng, a) { return (Array.isArray(a[0]) || a[0] instanceof Dotted) ? null : T; }, { min: 1, max: 1 });
    def('LISTP', function (eng, a) {
      return (Array.isArray(a[0]) || a[0] instanceof Dotted || isNil(a[0])) ? T : null;
    }, { min: 1, max: 1 });
    def('CONSP', function (eng, a) { return (Array.isArray(a[0]) || a[0] instanceof Dotted) ? T : null; }, { min: 1, max: 1 });
    def('STRINGP', function (eng, a) { return typeof a[0] === 'string' ? T : null; }, { min: 1, max: 1 });
    def('BOUNDP', function (eng, a) {
      var s = a[0];
      if (!(s instanceof V.Sym)) fail('boundp: bad argument type: symbolp ' + print(s, true), { code: 'type' });
      if (s.name === 'T' || s.name === 'PI') return T;
      return engine.lookup(null, s) === null ? null : T;
    }, { min: 1, max: 1 });
    def('TYPE', function (eng, a) {
      var v = a[0];
      if (isNil(v)) return S('NIL');
      if (typeof v === 'number') return S('INT');
      if (v instanceof Real) return S('REAL');
      if (typeof v === 'string') return S('STR');
      if (v instanceof V.Sym) return S('SYM');
      if (Array.isArray(v) || v instanceof Dotted) return S('LIST');
      if (v instanceof Ename) return S('ENAME');
      if (v instanceof PickSet) return S('PICKSET');
      if (v instanceof V.Lambda) return S('USUBR');
      if (v instanceof V.FileHandle) return S('FILE');
      return S('SUBR');
    }, { min: 1, max: 1 });

    /* -------------------------------------------------------------- lists */

    function cxxr(pattern) {
      // "CADR" -> cdr(car(x)) applied right to left
      return function (eng, a) {
        var v = a[0];
        for (var i = pattern.length - 1; i >= 0; i--) {
          v = pattern[i] === 'A' ? car(v) : cdr(v);
        }
        return v;
      };
    }
    ['CAR', 'CDR', 'CADR', 'CDDR', 'CAAR', 'CDAR', 'CADDR', 'CDDDR', 'CAADR', 'CADAR', 'CDAAR', 'CDDAR'].forEach(function (name) {
      def(name, cxxr(name.slice(1, -1)), { min: 1, max: 1 });
    });

    def('NTH', function (eng, a) {
      var i = Math.trunc(num(a[0], 'nth'));
      var arr = listToArray(a[1], 'nth');
      if (i < 0 || i >= arr.length) return null;
      return arr[i];
    }, { min: 2, max: 2 });
    def('CONS', function (eng, a) {
      var x = a[0], l = a[1];
      if (isNil(l)) return mkList([x]);
      if (Array.isArray(l)) { var arr = l.slice(); arr.unshift(x); return arr; }
      return new Dotted(x, l); // AutoLISP cons onto an atom makes a dotted pair
    }, { min: 2, max: 2 });
    def('LIST', function (eng, a) { return mkList(a.slice()); });
    def('APPEND', function (eng, a) {
      var out = [];
      for (var i = 0; i < a.length; i++) {
        if (i === a.length - 1 && a[i] instanceof Dotted) {
          var head = mkList(out);
          if (!head) return a[i];
          var node = new Dotted(head[head.length - 1], a[i]);
          var arr2 = head.slice(0, head.length - 1);
          var built = a[i];
          for (var k = arr2.length - 1; k >= 0; k--) built = new Dotted(arr2[k], built);
          return built;
        }
        out = out.concat(listToArray(a[i], 'append'));
      }
      return mkList(out);
    });
    def('LENGTH', function (eng, a) {
      if (a[0] instanceof Dotted) fail('length: bad argument type: listp ' + print(a[0], true), { code: 'type' });
      return listToArray(a[0], 'length').length;
    }, { min: 1, max: 1 });
    def('LAST', function (eng, a) {
      // AutoLISP: (last '(a b c)) => C, and a nested list comes back as that list
      var arr = listToArray(a[0], 'last');
      if (!arr.length) return null;
      return arr[arr.length - 1];
    }, { min: 1, max: 1 });
    def('REVERSE', function (eng, a) { return mkList(listToArray(a[0], 'reverse').reverse()); }, { min: 1, max: 1 });
    def('MEMBER', function (eng, a) {
      var arr = listToArray(a[1], 'member');
      for (var i = 0; i < arr.length; i++) {
        if (deepEqual(arr[i], a[0], 0)) return mkList(arr.slice(i));
      }
      return null;
    }, { min: 2, max: 2 });
    def('ASSOC', function (eng, a) {
      var arr = listToArray(a[1], 'assoc');
      for (var i = 0; i < arr.length; i++) {
        var p = arr[i];
        var key = null;
        if (p instanceof Dotted) key = p.a;
        else if (Array.isArray(p) && p.length) key = p[0];
        if (key !== null && deepEqual(key, a[0], 0)) return p;
      }
      return null;
    }, { min: 2, max: 2 });
    def('SUBST', function (eng, a) {
      var nv = a[0], ov = a[1], list = a[2];
      function walk(x) {
        if (deepEqual(x, ov, 0)) return nv;
        if (x instanceof Dotted) return new Dotted(walk(x.a), walk(x.d));
        if (Array.isArray(x)) return x.map(walk);
        return x;
      }
      return walk(list);
    }, { min: 3, max: 3 });

    /* ------------------------------------------------------- functions as data */

    function designator(fn, env) {
      if (fn instanceof V.Lambda) return fn;
      if (typeof fn === 'string') return engine.builtins.get(fn.toUpperCase()) || null;
      if (fn instanceof V.Sym) {
        var g = engine.globals.get(fn.name);
        if (g) return g;
        var b = engine.builtins.get(fn.name);
        return b || null;
      }
      if (Array.isArray(fn) && fn[0] instanceof V.Sym && fn[0].name === 'LAMBDA') {
        var lam = new V.Lambda([], [], fn.slice(2), null, 'lambda');
        var arr = listToArray(fn[1], 'lambda');
        var params = [], locals = [], afterSlash = false;
        for (var i = 0; i < arr.length; i++) {
          var p = arr[i];
          if (p instanceof V.Sym && p.name === '/') { afterSlash = true; continue; }
          (afterSlash ? locals : params).push(p.name);
        }
        lam.params = params; lam.locals = locals; lam.env = env;
        return lam;
      }
      return null;
    }

    def('APPLY', function* (eng, a, env) {
      var f = designator(a[0], env);
      if (!f) fail('apply: bad function: ' + print(a[0], true), { code: 'eval' });
      var args = listToArray(a[1], 'apply');
      return yield* eng.applyFunction(f, args, env, null);
    }, { min: 2, max: 2 });
    def('FUNCALL', function* (eng, a, env) {
      var f = designator(a[0], env);
      if (!f) fail('funcall: bad function: ' + print(a[0], true), { code: 'eval' });
      return yield* eng.applyFunction(f, a.slice(1), env, null);
    }, { min: 1 });
    def('INITGET', function (eng, a) {
      var bits = null, words = null;
      for (var i = 0; i < a.length; i++) {
        if (typeof a[i] === 'string') words = a[i];
        else if (isNum(a[i])) bits = Math.trunc(num(a[i]));
      }
      eng.initget = { bits: bits, keywords: words ? words.split(/\s+/).filter(function (w) { return w.length; }) : [] };
      return null;
    }, { min: 0, max: 2 });
    def('GETKWORD', function* (eng, a) {
      var prompt = typeof a[0] === 'string' ? a[0] : '';
      var ig = eng.initget || { bits: null, keywords: [] };
      eng.initget = null;
      var ans = yield { type: 'input', kind: 'keyword', prompt: prompt, keywords: ig.keywords.slice(), allowNone: !(ig.bits && (ig.bits & 1)) };
      if (ans === null || ans === undefined || ans === '') return null;
      var s = String(ans);
      if (!ig.keywords.length) return s;
      for (var i = 0; i < ig.keywords.length; i++) {
        if (ig.keywords[i].toUpperCase() === s.toUpperCase()) return ig.keywords[i];
      }
      fail('getkword: "' + s + '" is not one of ' + ig.keywords.join('/'), { code: 'args' });
    }, { min: 0, max: 1 });
    def('GETENV', function (eng, a) {
      var name = needStr(a[0], 'getenv');
      var h = eng.host;
      if (!h || typeof h.getenv !== 'function') return null;
      var v = h.getenv(name);
      return v === undefined ? null : v;
    }, { min: 1, max: 1 });
    def('MAPCAR', function* (eng, a, env) {
      var f = designator(a[0], env);
      if (!f) fail('mapcar: bad function: ' + print(a[0], true), { code: 'eval' });
      var lists = a.slice(1).map(function (l) { return listToArray(l, 'mapcar'); });
      var n = Math.min.apply(null, lists.map(function (l) { return l.length; }));
      if (lists.length === 1) n = lists[0].length;
      var out = [];
      for (var i = 0; i < n; i++) {
        var args = lists.map(function (l) { return l[i]; });
        out.push(yield* eng.applyFunction(f, args, env, null));
      }
      return mkList(out);
    }, { min: 2 });

    /* ------------------------------------------------------------ strings */

    def('STRCAT', function (eng, a) {
      var out = '';
      for (var i = 0; i < a.length; i++) out += needStr(a[i], 'strcat');
      return out;
    });
    def('STRLEN', function (eng, a) { return needStr(a[0], 'strlen').length; }, { min: 1, max: 1 });
    def('SUBSTR', function (eng, a) {
      var s = needStr(a[0], 'substr');
      var start = Math.trunc(num(a[1], 'substr'));
      var len = a.length > 2 ? Math.trunc(num(a[2], 'substr')) : undefined;
      if (start < 1 || start > s.length + 1) return '';
      if (len !== undefined && len < 0) fail('substr: negative length', { code: 'args' });
      return len === undefined ? s.slice(start - 1) : s.substr(start - 1, len);
    }, { min: 2, max: 3 });
    def('STRCASE', function (eng, a) {
      var s = needStr(a[0], 'strcase');
      var down = a.length > 1 && isTruthy(a[1]);
      return down ? s.toLowerCase() : s.toUpperCase();
    }, { min: 1, max: 2 });
    def('ITOA', function (eng, a) { return String(Math.trunc(num(a[0], 'itoa'))); }, { min: 1, max: 1 });
    def('ATOI', function (eng, a) {
      var s = needStr(a[0], 'atoi').trim();
      var m = /^[+-]?\d+/.exec(s);
      return m ? parseInt(m[0], 10) : 0;
    }, { min: 1, max: 1 });
    def('ATOF', function (eng, a) {
      var s = needStr(a[0], 'atof').trim();
      var m = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(s);
      return m ? new Real(parseFloat(m[0])) : 0.0;
    }, { min: 1, max: 1 });

    function fmtFixed(v, prec) {
      var p = Math.max(0, Math.min(15, prec === undefined ? 4 : Math.trunc(prec)));
      return v.toFixed(p);
    }
    def('RTOS', function (eng, a) {
      var v = num(a[0], 'rtos');
      var mode = a.length > 1 ? Math.trunc(num(a[1], 'rtos')) : 2;
      var prec = a.length > 2 ? Math.trunc(num(a[2], 'rtos')) : 4;
      if (mode === 2) return fmtFixed(v, prec);
      if (mode === 1) return v.toExponential(prec);
      fail('rtos: unit mode ' + mode + ' (engineering/architectural/fractional) is unsupported in OSACAD; modes 1 and 2 work', { code: 'unsupported', unsupported: true });
    }, { min: 1, max: 3 });
    def('ANGTOS', function (eng, a) {
      var ang = num(a[0], 'angtos');
      var mode = a.length > 1 ? Math.trunc(num(a[1], 'angtos')) : 0;
      var prec = a.length > 2 ? Math.trunc(num(a[2], 'angtos')) : 4;
      var deg = ang * 180 / Math.PI;
      if (mode === 0) return fmtFixed(deg, prec);
      if (mode === 1) {
        var d = Math.trunc(deg), mf = Math.abs(deg - d) * 60, m = Math.trunc(mf), s = (mf - m) * 60;
        return d + 'd' + m + "'" + fmtFixed(s, prec) + '"';
      }
      if (mode === 2) return fmtFixed(deg / 0.9, prec);
      if (mode === 3) return fmtFixed(ang, prec) + 'r';
      fail('angtos: angle mode ' + mode + ' (surveyor) is unsupported in OSACAD; modes 0-3 work', { code: 'unsupported', unsupported: true });
    }, { min: 1, max: 3 });
    def('DISTOF', function (eng, a) {
      var s = needStr(a[0], 'distof').trim();
      var mode = a.length > 1 ? Math.trunc(num(a[1], 'distof')) : 2;
      if (mode !== 1 && mode !== 2) {
        fail('distof: unit mode ' + mode + ' is unsupported in OSACAD; modes 1 and 2 work', { code: 'unsupported', unsupported: true });
      }
      var v = parseFloat(s);
      if (!isFinite(v)) fail('distof: cannot read "' + s + '" as a distance', { code: 'args' });
      return new Real(v);
    }, { min: 1, max: 2 });

    /* ------------------------------------------------------------ geometry */

    def('DISTANCE', function (eng, a) {
      var p = toPoint(a[0]), q = toPoint(a[1]);
      var dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2];
      return new Real(Math.sqrt(dx * dx + dy * dy + dz * dz));
    }, { min: 2, max: 2 });
    def('ANGLE', function (eng, a) {
      var p = toPoint(a[0]), q = toPoint(a[1]);
      var ang = Math.atan2(q[1] - p[1], q[0] - p[0]);
      if (ang < 0) ang += Math.PI * 2;
      return new Real(ang);
    }, { min: 2, max: 2 });
    def('POLAR', function (eng, a) {
      var p = toPoint(a[0]), ang = num(a[1], 'polar'), d = num(a[2], 'polar');
      return fromPoint([p[0] + d * Math.cos(ang), p[1] + d * Math.sin(ang), p[2]]);
    }, { min: 3, max: 3 });
    def('INTERS', function (eng, a) {
      var p1 = toPoint(a[0]), p2 = toPoint(a[1]), p3 = toPoint(a[2]), p4 = toPoint(a[3]);
      var seg = a.length > 4 && isTruthy(a[4]);
      var x1 = p1[0], y1 = p1[1], x2 = p2[0], y2 = p2[1], x3 = p3[0], y3 = p3[1], x4 = p4[0], y4 = p4[1];
      var d = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
      if (Math.abs(d) < 1e-12) return null;
      var t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / d;
      var u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / d;
      if (seg && (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9)) return null;
      return fromPoint([x1 + t * (x2 - x1), y1 + t * (y2 - y1), 0]);
    }, { min: 4, max: 5 });

    /* ------------------------------------------------------ entity access */

    var REAL_CODES = { 39: 1, 40: 1, 41: 1, 42: 1, 43: 1, 44: 1, 45: 1, 48: 1, 49: 1, 50: 1, 51: 1, 140: 1, 141: 1 };
    function hostValueToLisp(code, v) {
      if (Array.isArray(v)) return fromPoint(v);
      if (typeof v === 'number') return REAL_CODES[code] ? new Real(v) : (Number.isInteger(v) ? v : new Real(v));
      return v;
    }
    function dataToLisp(data) {
      var type = '';
      for (var t = 0; t < data.length; t++) if (data[t][0] === 0) { type = String(data[t][1]).toUpperCase(); break; }
      var pairs = [];
      for (var i = 0; i < data.length; i++) {
        var p = data[i];
        // AutoLISP entget returns LWPOLYLINE vertices as (10 x y), not (10 . (x y))
        if (p[0] === 10 && type === 'LWPOLYLINE' && Array.isArray(p[1])) {
          pairs.push(mkList([10, new Real(p[1][0]), new Real(p[1][1])]));
          continue;
        }
        pairs.push(new Dotted(p[0], hostValueToLisp(p[0], p[1])));
      }
      return mkList(pairs);
    }
    function lispValueToHost(v) {
      if (v instanceof Real) return v.v;
      if (typeof v === 'number' || typeof v === 'string') return v;
      if (Array.isArray(v)) {
        var nums = true;
        for (var i = 0; i < v.length; i++) if (!isNum(v[i])) { nums = false; break; }
        if (nums) return v.map(function (x) { return num(x); });
        return v.map(lispValueToHost);
      }
      if (v instanceof Ename) return { ename: v.id };
      if (isNil(v)) return null;
      return v;
    }
    function lispToData(list, fn) {
      var pairs = listToArray(list, fn + ' data list');
      var out = [];
      for (var i = 0; i < pairs.length; i++) {
        var p = pairs[i];
        var code, val;
        if (p instanceof Dotted) { code = p.a; val = p.d; }
        else if (Array.isArray(p) && p.length > 2) { code = p[0]; val = p.slice(1); } // (10 x y)
        else if (Array.isArray(p) && p.length === 2) { code = p[0]; val = p[1]; }
        else fail(fn + ': bad group pair ' + print(p, true), { code: 'args' });
        if (!isNum(code)) fail(fn + ': group code is not a number: ' + print(code, true), { code: 'args' });
        out.push([Math.trunc(num(code)), lispValueToHost(val)]);
      }
      return out;
    }
    function enameId(v, fn) {
      if (v instanceof Ename) return v.id;
      fail(fn + ': bad argument type: enamep ' + print(v, true), { code: 'type' });
    }

    def('ENTGET', function (eng, a) {
      var id = enameId(a[0], 'entget');
      var rec = eng.getEntity(id);
      var list = dataToLisp(rec.data);
      return mkList([new Dotted(-1, new Ename(id))].concat(listToArray(list, 'entget')));
    }, { min: 1, max: 2 });
    def('ENTMOD', function (eng, a) {
      var id = null;
      var pairs = listToArray(a[0], 'entmod');
      for (var i = 0; i < pairs.length; i++) {
        var p = pairs[i];
        var code = p instanceof Dotted ? p.a : (Array.isArray(p) ? p[0] : null);
        var val = p instanceof Dotted ? p.d : (Array.isArray(p) ? p[1] : null);
        if (code === -1) { id = val instanceof Ename ? val.id : String(val); break; }
      }
      if (!id) fail('entmod: the data list has no (-1 . <entity name>) entry', { code: 'args' });
      var data = lispToData(a[0], 'entmod').filter(function (p) { return p[0] !== -1; });
      eng.setEntity(id, data);
      return a[0];
    }, { min: 1, max: 1 });
    var SYMBOL_TABLES = { 'LAYER': 1, 'LTYPE': 1, 'STYLE': 1, 'DIMSTYLE': 1, 'VPORT': 1, 'VIEW': 1, 'UCS': 1, 'APPID': 1 };
    def('ENTMAKE', function (eng, a) {
      var data = lispToData(a[0], 'entmake');
      var type = null;
      for (var i = 0; i < data.length; i++) if (data[i][0] === 0) type = String(data[i][1]).toUpperCase();
      if (!type) fail('entmake: the data list has no (0 . "TYPE") entry', { code: 'args' });
      if (SYMBOL_TABLES[type]) {
        if (type !== 'LAYER') {
          fail('entmake: creating ' + type + ' table records is unsupported in OSACAD', { code: 'unsupported', unsupported: true });
        }
        var name = null, color = 7, flags = 0;
        for (var j = 0; j < data.length; j++) {
          if (data[j][0] === 2) name = String(data[j][1]);
          if (data[j][0] === 62) color = data[j][1];
          if (data[j][0] === 70) flags = data[j][1];
        }
        if (!name) fail('entmake: a LAYER record needs a (2 . "name") entry', { code: 'args' });
        if (eng.layerExists(name)) {
          // AutoCAD: entmake on an existing table record returns it unchanged
          eng.note('layer-exists-not-modified', { layer: name });
          return a[0];
        }
        eng.ensureLayer(name, { color: color, flags: flags });
        return a[0];
      }
      var id = eng.addEntity(data);
      return new Ename(id);
    }, { min: 1, max: 1 });
    def('ENTDEL', function (eng, a) {
      eng.eraseEntity(enameId(a[0], 'entdel'));
      return null;
    }, { min: 1, max: 1 });
    def('TBLSEARCH', function (eng, a) {
      var table = needStr(a[0], 'tblsearch').toUpperCase();
      if (table !== 'LAYER') {
        fail('tblsearch: only the LAYER table is supported in OSACAD (asked for ' + table + ')', { code: 'unsupported', unsupported: true });
      }
      var name = a[1];
      if (typeof name !== 'string') fail('tblsearch: layer name must be a string', { code: 'type' });
      var rows = eng.layerTable();
      for (var i = 0; i < rows.length; i++) {
        if (String(rows[i].name).toUpperCase() !== name.toUpperCase()) continue;
        var flags = 0;
        if (rows[i].frozen) flags |= 1;
        if (rows[i].locked) flags |= 4;
        return mkList([
          new Dotted(0, 'LAYER'),
          new Dotted(2, rows[i].name),
          new Dotted(70, flags),
          new Dotted(62, rows[i].color === undefined ? 7 : rows[i].color)
        ]);
      }
      return null;
    }, { min: 2, max: 2 });
    def('ENTNEXT', function (eng, a) {
      var doc = eng.doc();
      if (!doc.nextEntity) fail('entnext is unsupported in OSACAD (the host has no entity order)', { code: 'unsupported', unsupported: true });
      var id = isNil(a[0]) ? doc.nextEntity(null) : doc.nextEntity(enameId(a[0], 'entnext'));
      return id ? new Ename(id) : null;
    }, { min: 0, max: 1 });
    def('ENTLAST', function (eng, a) {
      var doc = eng.doc();
      if (!doc.lastEntity) fail('entlast is unsupported in OSACAD (the host has no entity order)', { code: 'unsupported', unsupported: true });
      var id = doc.lastEntity();
      return id ? new Ename(id) : null;
    }, { min: 0, max: 0 });
    def('HANDENT', function (eng, a) {
      var doc = eng.doc();
      if (!doc.entityByHandle) fail('handent is unsupported in OSACAD', { code: 'unsupported', unsupported: true });
      var id = doc.entityByHandle(needStr(a[0], 'handent'));
      return id ? new Ename(id) : null;
    }, { min: 1, max: 1 });

    /* --------------------------------------------------------- selection */

    function wcmatch(str, pattern) {
      // AutoLISP wildcards: * ? # @ . ~ [..] and comma lists
      var parts = String(pattern).split(',');
      for (var p = 0; p < parts.length; p++) {
        if (wildOne(String(str), parts[p])) return true;
      }
      return false;
    }
    function wildOne(s, pat) {
      var i = 0, re = '';
      var neg = false;
      if (pat[0] === '~') { neg = true; pat = pat.slice(1); }
      while (i < pat.length) {
        var c = pat[i];
        if (c === '*') { re += '.*'; i++; }
        else if (c === '?') { re += '.'; i++; }
        else if (c === '#') { re += '[0-9]'; i++; }
        else if (c === '@') { re += '[A-Za-z]'; i++; }
        else if (c === '[') {
          var j = i + 1, inner = '';
          if (pat[j] === '~') { inner += '^'; j++; }
          while (j < pat.length && pat[j] !== ']') { inner += pat[j] === '\\' ? '\\\\' : pat[j]; j++; }
          re += '[' + inner + ']'; i = j + 1;
        } else if (c === '.') { re += '\\.'; i++; }
        else if ('\\^$+{}()|'.indexOf(c) >= 0) { re += '\\' + c; i++; }
        else { re += c; i++; }
      }
      var ok = new RegExp('^' + re + '$', 'i').test(s);
      return neg ? !ok : ok;
    }
    E.wcmatch = wcmatch;

    function parseFilter(filter) {
      if (isNil(filter)) return null;
      var pairs = listToArray(filter, 'ssget filter');
      var out = [];
      for (var i = 0; i < pairs.length; i++) {
        var p = pairs[i];
        var code = p instanceof Dotted ? p.a : (Array.isArray(p) ? p[0] : null);
        var val = p instanceof Dotted ? p.d : (Array.isArray(p) ? p[1] : null);
        if (!isNum(code)) fail('ssget: bad filter pair ' + print(p, true), { code: 'args' });
        var c = Math.trunc(num(code));
        if ([0, 8, 410, 62, 6, 2].indexOf(c) < 0) {
          fail('ssget: filter group ' + c + ' is unsupported in OSACAD (supported: 0 type, 8 layer, 410 layout, 62 colour, 6 linetype, 2 name)', { code: 'unsupported', unsupported: true });
        }
        out.push([c, typeof val === 'string' ? val : print(val, false)]);
      }
      return out;
    }

    function filterMatches(rec, filter) {
      if (!filter) return true;
      var data = rec.data || [];
      for (var i = 0; i < filter.length; i++) {
        var code = filter[i][0], want = filter[i][1];
        var got = null;
        for (var j = 0; j < data.length; j++) if (data[j][0] === code) { got = data[j][1]; break; }
        if ((got === null || got === undefined) && code === 410) got = 'Model'; // no layout in the data: model space
        if (got === null || got === undefined) return false;
        var gs = Array.isArray(got) ? print(fromPoint(got), false) : String(got);
        if (!wcmatch(gs, want)) return false;
      }
      return true;
    }

    function makePickSet(eng, recs) {
      return new PickSet(recs.map(function (r) { return r.id; }));
    }

    def('SSGET', function* (eng, a, env) {
      var mode = null, arg1 = null, arg2 = null, filter = null;
      if (a.length >= 1 && typeof a[0] === 'string') {
        mode = a[0].toUpperCase();
        if (mode === 'X') { filter = a[1]; }
        else if (mode === 'W' || mode === 'C') { arg1 = a[1]; arg2 = a[2]; filter = a[3]; }
        else if (mode === 'P') { return eng.lastPickSet || null; }
        else if (mode === 'L') { return eng.lastPickSet || null; }
        else fail('ssget: unsupported selection mode "' + mode + '" (X, W, C, P are supported)', { code: 'unsupported', unsupported: true });
      } else if (a.length === 1 && a[0] instanceof Ename) {
        return new PickSet([a[0].id]);
      } else if (a.length === 1 && isNum(a[0])) {
        var pt = toPoint(a[0]);
        var sel = yield { type: 'input', kind: 'selection', prompt: 'Select objects', at: pt };
        var ps = fromHostInput(sel);
        eng.lastPickSet = ps;
        return ps;
      } else if (a.length === 0) {
        var sel2 = yield { type: 'input', kind: 'selection', prompt: 'Select objects' };
        var ps2 = fromHostInput(sel2);
        eng.lastPickSet = ps2;
        return ps2;
      } else {
        fail('ssget: unsupported argument list ' + a.map(function (x) { return print(x, true); }).join(' '), { code: 'unsupported', unsupported: true });
      }
      var parsed = parseFilter(filter);
      var recs = eng.selectEntities(null);
      if (arg1) {
        var w1 = toPoint(arg1), w2 = toPoint(arg2);
        var minx = Math.min(w1[0], w2[0]), maxx = Math.max(w1[0], w2[0]);
        var miny = Math.min(w1[1], w2[1]), maxy = Math.max(w1[1], w2[1]);
        var doc = eng.doc();
        if (doc.entitiesInBox) {
          recs = doc.entitiesInBox(minx, miny, maxx, maxy, mode === 'C');
          recs = recs.filter(function (r) {
            var st = eng.layerState(r.layer || layerOf(r.data));
            return !(st.exists && (!st.on || st.frozen));
          });
        }
      }
      recs = recs.filter(function (r) { return filterMatches(r, parsed); });
      var out = makePickSet(eng, recs);
      eng.lastPickSet = out;
      return out;
    });

    function layerOf(data) {
      if (!data) return null;
      for (var i = 0; i < data.length; i++) if (data[i][0] === 8) return data[i][1];
      return null;
    }
    function fromHostInput(v) {
      if (!v) return null;
      if (v.ids) return new PickSet(v.ids.slice());
      if (v.id) return new PickSet([v.id]);
      return null;
    }

    def('SSLENGTH', function (eng, a) {
      if (!(a[0] instanceof PickSet)) fail('sslength: bad argument type: picksetp ' + print(a[0], true), { code: 'type' });
      return a[0].ids.length;
    }, { min: 1, max: 1 });
    def('SSNAME', function (eng, a) {
      if (!(a[0] instanceof PickSet)) fail('ssname: bad argument type: picksetp ' + print(a[0], true), { code: 'type' });
      var i = Math.trunc(num(a[1], 'ssname'));
      if (i < 0 || i >= a[0].ids.length) return null;
      return new Ename(a[0].ids[i]);
    }, { min: 2, max: 2 });
    def('SSADD', function (eng, a) {
      var base = a.length > 1 && a[1] instanceof PickSet ? a[1].ids.slice() : [];
      if (a.length > 1 && a[1] instanceof Ename) base = [a[1].id];
      if (a.length > 0 && a[0] instanceof Ename) base.push(a[0].id);
      return new PickSet(base);
    }, { min: 0, max: 2 });
    def('SSDEL', function (eng, a) {
      if (!(a[0] instanceof Ename)) fail('ssdel: bad argument type: enamep ' + print(a[0], true), { code: 'type' });
      if (!(a[1] instanceof PickSet)) fail('ssdel: bad argument type: picksetp ' + print(a[1], true), { code: 'type' });
      a[1].ids = a[1].ids.filter(function (id) { return id !== a[0].id; });
      return a[1];
    }, { min: 2, max: 2 });
    def('SSMEMB', function (eng, a) {
      if (!(a[0] instanceof Ename) || !(a[1] instanceof PickSet)) return null;
      return a[1].ids.indexOf(a[0].id) >= 0 ? T : null;
    }, { min: 2, max: 2 });

    /* ----------------------------------------------------------- commands */

    def('COMMAND', function* (eng, a) {
      if (!a.length) return null;
      var name = a[0];
      if (name instanceof V.Sym) name = name.name;
      if (typeof name !== 'string') fail('command: first argument must be a command name string', { code: 'args' });
      return yield* eng.commandGenerator(name, a.slice(1));
    }, { min: 0 });
    def('VL-CMDF', function* (eng, a) {
      if (!a.length) return null;
      var name = a[0];
      if (name instanceof V.Sym) name = name.name;
      if (typeof name !== 'string') fail('vl-cmdf: first argument must be a command name string', { code: 'args' });
      return yield* eng.commandGenerator(name, a.slice(1));
    }, { min: 0 });

    /* ------------------------------------------------------------- input */

    function inputFn(name, kind) {
      def(name, function* (eng, a) {
        eng.initget = null; // initget applies to the next input call only
        var prompt = '', base = null;
        for (var i = 0; i < a.length; i++) {
          if (typeof a[i] === 'string') prompt = a[i];
          else if (Array.isArray(a[i]) || a[i] instanceof Dotted) base = toPoint(a[i]);
        }
        var req = { type: 'input', kind: kind, prompt: prompt };
        if (base) req.base = base;
        var ans = yield req;
        if (ans === null || ans === undefined) return null;
        if (kind === 'point' || kind === 'corner') return fromPoint(Array.isArray(ans) ? ans : toPoint(ans));
        if (kind === 'distance' || kind === 'angle') return new Real(num(ans, name));
        if (kind === 'integer') return Math.trunc(num(ans, name));
        if (kind === 'real') return new Real(num(ans, name));
        if (kind === 'string') return String(ans);
        return ans;
      }, { min: 0, max: 2 });
    }
    inputFn('GETPOINT', 'point');
    inputFn('GETCORNER', 'corner');
    inputFn('GETDIST', 'distance');
    inputFn('GETANGLE', 'angle');
    inputFn('GETREAL', 'real');
    inputFn('GETINT', 'integer');
    inputFn('GETSTRING', 'string');
    def('ENTSEL', function* (eng, a) {
      var prompt = typeof a[0] === 'string' ? a[0] : 'Select object';
      var ans = yield { type: 'input', kind: 'entity', prompt: prompt };
      if (!ans) return null;
      var id = ans.id || ans.ename || ans;
      var pt = ans.point || ans.pt || [0, 0, 0];
      if (id && !eng.entitySelectable(String(id))) {
        eng.note('pick-on-frozen-or-off-layer', { entity: String(id) });
        return null;
      }
      return mkList([new Ename(String(id)), fromPoint(Array.isArray(pt) ? pt : [0, 0, 0])]);
    }, { min: 0, max: 1 });

    /* ------------------------------------------------------------- system */

    def('GETVAR', function (eng, a) {
      var name = needStr(a[0], 'getvar').toUpperCase();
      if (name === 'OSALANG') return eng.globals.has('*OSALANG*') ? eng.globals.get('*OSALANG*') : 'en';
      var h = eng.requireHost('getvar');
      if (!h.vars || !h.vars.get) fail('getvar: the host provides no system variables', { code: 'host' });
      var v = h.vars.get(name);
      if (v === undefined || v === null) return null;
      if (typeof v === 'number') return Number.isInteger(v) ? v : new Real(v);
      return v;
    }, { min: 1, max: 1 });
    def('SETVAR', function (eng, a) {
      var name = needStr(a[0], 'setvar').toUpperCase();
      var h = eng.requireHost('setvar');
      if (!h.vars || !h.vars.set) fail('setvar: the host provides no system variables', { code: 'host' });
      var val = a[1] instanceof Real ? a[1].v : a[1];
      var ok = h.vars.set(name, val);
      if (ok === false) fail('setvar: "' + name + '" is not a writable system variable in OSACAD', { code: 'unsupported', unsupported: true });
      return a[1];
    }, { min: 2, max: 2 });

    /* ------------------------------------------------------------- output */

    function outFn(name, mode) {
      def(name, function (eng, a) {
        if (!a.length) return null;
        var s = print(a[0], mode === 'readable');
        eng.emit({ type: 'message', data: { kind: name.toLowerCase(), text: s } });
        var h = eng.host;
        if (h && typeof h.message === 'function') h.message(s);
        return a[0];
      }, { min: 0 });
    }
    /* 0.31.403 (the tester's SHSH run died on its last line): (exit) is how these routines finish, and the engine had no
       EXIT, so every script that ends with it ended with «unsupported function: EXIT» and nothing drawn. In AutoLISP exit
       quits the program; inside a routine it means "stop here, the work is done", so it ends the run normally, keeping
       what the routine already did. */
    def('EXIT', function () { var e = new Error('routine ended by (exit)'); e.lispExit = true; throw e; }, { min: 0, max: 1 });
    outFn('PRINC', 'princ');
    outFn('PRIN1', 'readable');
    outFn('PRINT', 'readable');
    def('PROMPT', function (eng, a) {
      var s = needStr(a[0], 'prompt');
      eng.emit({ type: 'message', data: { kind: 'prompt', text: s } });
      if (eng.host && eng.host.message) eng.host.message(s);
      return null;
    }, { min: 1, max: 1 });
    def('TERPRI', function (eng, a) {
      eng.emit({ type: 'message', data: { kind: 'terpri', text: '\n' } });
      if (eng.host && eng.host.message) eng.host.message('\n');
      return null;
    }, { min: 0, max: 0 });

    /* -------------------------------------------------------------- files */

    function confirmFile(eng, kind, path, message) {
      return (function* () {
        eng.emit({ type: 'warning', data: { kind: kind, path: path, message: message } });
        var ok = yield { type: 'confirm', kind: kind, path: path, message: message };
        return !!ok;
      })();
    }

    def('OPEN', function* (eng, a) {
      var path = needStr(a[0], 'open');
      var mode = needStr(a[1], 'open').toLowerCase();
      if (['r', 'w', 'a'].indexOf(mode) < 0) fail('open: mode must be "r", "w" or "a"', { code: 'args' });
      var h = eng.requireHost('open');
      if (!h.file) fail('open: the host provides no file access', { code: 'host' });
      if (mode === 'r') {
        if (h.file.exists && !h.file.exists(path)) return null; // AutoLISP: nil when the file is missing
        var text = h.file.read(path);
        var lines = String(text).split('\n');
        var fh = new V.FileHandle(path, 'r', lines, 0);
        eng.fileHandles.push(fh);
        eng.emit({ type: 'file', data: { op: 'read', path: path } });
        return fh;
      }
      var allowed = yield* confirmFile(eng, mode === 'w' ? 'file-write' : 'file-append', path,
        'This routine writes the file "' + path + '" (' + (mode === 'w' ? 'overwrite' : 'append') + '). Allow it?');
      if (!allowed) {
        eng.emit({ type: 'blocked', data: { reason: 'file-write-denied', path: path } });
        return null; // AutoLISP: open returns nil when it cannot open
      }
      var fh2 = new V.FileHandle(path, mode, [], 0);
      eng.fileHandles.push(fh2);
      eng.emit({ type: 'file', data: { op: 'write-open', path: path, mode: mode } });
      return fh2;
    }, { min: 2, max: 2 });

    function fileArg(v, fn) {
      if (v instanceof V.FileHandle) return v;
      fail(fn + ': bad argument type: filep ' + print(v, true), { code: 'type' });
    }
    def('CLOSE', function (eng, a) {
      var fh = fileArg(a[0], 'close');
      if (fh.open && fh.mode !== 'r') {
        var h = eng.requireHost('close');
        var text = fh.lines.join('\n');
        if (h.file.write) h.file.write(fh.path, text);
        eng.emit({ type: 'file', data: { op: 'write', path: fh.path, bytes: text.length } });
      }
      fh.open = false;
      return null;
    }, { min: 1, max: 1 });
    def('READ-LINE', function (eng, a) {
      var fh = fileArg(a[0], 'read-line');
      if (!fh.open) fail('read-line: the file is closed', { code: 'file' });
      if (fh.pos >= fh.lines.length) return null;
      var line = fh.lines[fh.pos++];
      return line;
    }, { min: 1, max: 1 });
    def('WRITE-LINE', function (eng, a) {
      var s = needStr(a[0], 'write-line');
      var fh = fileArg(a[1], 'write-line');
      if (!fh.open) fail('write-line: the file is closed', { code: 'file' });
      if (fh.mode === 'r') fail('write-line: the file was opened for reading', { code: 'file' });
      fh.lines.push(s);
      return s;
    }, { min: 2, max: 2 });
    def('VL-FILE-DELETE', function* (eng, a) {
      var path = needStr(a[0], 'vl-file-delete');
      var allowed = yield* confirmFile(eng, 'file-delete', path, 'This routine deletes the file "' + path + '". Allow it?');
      if (!allowed) {
        eng.emit({ type: 'blocked', data: { reason: 'file-delete-denied', path: path } });
        return null;
      }
      var h = eng.requireHost('vl-file-delete');
      if (!h.file || !h.file.delete) fail('vl-file-delete: the host provides no file delete', { code: 'host' });
      var ok = h.file.delete(path);
      eng.emit({ type: 'file', data: { op: 'delete', path: path, ok: !!ok } });
      return ok ? T : null;
    }, { min: 1, max: 1 });
    def('VL-FILE-RENAME', function* (eng, a) {
      var from = needStr(a[0], 'vl-file-rename'), to = needStr(a[1], 'vl-file-rename');
      var allowed = yield* confirmFile(eng, 'file-rename', to, 'This routine renames "' + from + '" to "' + to + '". Allow it?');
      if (!allowed) {
        eng.emit({ type: 'blocked', data: { reason: 'file-rename-denied', path: to } });
        return null;
      }
      var h = eng.requireHost('vl-file-rename');
      if (!h.file || !h.file.rename) fail('vl-file-rename: the host provides no file rename', { code: 'host' });
      var ok = h.file.rename(from, to);
      eng.emit({ type: 'file', data: { op: 'rename', from: from, to: to, ok: !!ok } });
      return ok ? T : null;
    }, { min: 2, max: 2 });
    def('VL-FILE-SIZE', function (eng, a) {
      var path = needStr(a[0], 'vl-file-size');
      var h = eng.requireHost('vl-file-size');
      if (!h.file || !h.file.size) fail('vl-file-size: the host provides no file size', { code: 'host' });
      var n = h.file.size(path);
      return n === null || n === undefined ? null : n;
    }, { min: 1, max: 1 });
    def('VL-FILE-EXISTS-P', function (eng, a) {
      var path = needStr(a[0], 'vl-file-exists-p');
      var h = eng.requireHost('vl-file-exists-p');
      if (!h.file || !h.file.exists) fail('vl-file-exists-p: the host provides no file check', { code: 'host' });
      return h.file.exists(path) ? T : null;
    }, { min: 1, max: 1 });

    def('LOAD', function* (eng, a, env) {
      var path = needStr(a[0], 'load');
      var h = eng.requireHost('load');
      if (!h.file || !h.file.read) fail('load: the host provides no file access', { code: 'host' });
      if (h.file.exists && !h.file.exists(path)) fail('load: cannot find "' + path + '"', { code: 'file' });
      var text = h.file.read(path);
      eng.emit({ type: 'file', data: { op: 'load', path: path } });
      var forms = E.read(text);
      var v = null;
      for (var i = 0; i < forms.length; i++) v = yield* eng.evalForm(forms[i], env);
      return v;
    }, { min: 1, max: 2 });

    /* ------------------------------------------- explicitly unsupported */

    var UNSUPPORTED = {
      'VLAX-LDATA-PUT': 1, 'GRREAD': 1, 'OSNAP': 1, 'TRANS': 1, 'TEXTSCR': 1, 'GRAPHSCR': 1,
      'REDRAW': 1, 'GRTEXT': 1, 'GRCLEAR': 1, 'GRVECS': 1, 'VPORTS': 1, 'XLOAD': 1,
      'ACAD_COLORDLG': 1, 'ACAD_HELPDLG': 1, 'ACAD_POPUPMENU': 1, 'INITDIA': 1,
      'REGEN': 1, 'REGENALL': 1, 'ZOOM': 1, 'VLR-REACTOR-ADD': 1, 'VL-LOAD-COM': 1
    };
    Object.keys(UNSUPPORTED).forEach(function (name) {
      def(name, function (eng) {
        fail(name.toLowerCase() + ' is unsupported in OSACAD', { code: 'unsupported', unsupported: true });
      }, { min: 0 });
    });

    E.coreFunctionList = Array.from(engine.builtins.keys()).sort();
  }

  E.installCore = install;
  if (typeof module !== 'undefined' && module.exports) module.exports = E;
})(typeof globalThis !== 'undefined' ? globalThis : this);
