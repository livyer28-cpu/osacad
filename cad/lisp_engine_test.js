/* OSACAD AutoLISP engine - node test suite
 * Run: node cad/lisp_engine_test.js
 * Style matches the project's other tests: ok(cond, msg), PASS/FAIL lines,
 * non-zero exit when anything fails.
 */
'use strict';

var E = require('./lisp_engine.js');
require('./lisp_builtins.js');
require('./lisp_vl.js');
require('./lisp_vla.js');
var MockHost = require('./lisp_host_mock.js');
var fs = require('fs');
var path = require('path');

var pass = 0, fail = 0, group = '';
function ok(cond, msg) {
  if (cond) { pass++; console.log('PASS ' + group + ': ' + msg); }
  else { fail++; console.log('FAIL ' + group + ': ' + msg); }
}
function eq(actual, expected, msg) {
  ok(actual === expected, msg + ' (got ' + JSON.stringify(actual) + ', want ' + JSON.stringify(expected) + ')');
}
function section(name) { group = name; console.log('\n== ' + name); }

function sample(name) { return fs.readFileSync(path.join(__dirname, 'lisp_samples', name), 'utf8'); }
function newEngine(host, opts) {
  return E.create(Object.assign({ host: host }, opts || {}));
}
function runVal(src, opts) {
  var eng = newEngine((opts && opts.host) || new MockHost(), opts && opts.engine);
  eng.setLayerScope((opts && opts.layers) || ['WALLS']);
  var res = eng.runSync(src, opts || {});
  return { res: res, value: E.print(res.value), eng: eng };
}
function val(src) { return runVal(src).value; }
function drive(eng, res, opts) {
  opts = opts || {};
  var answers = (opts.answers || []).slice();
  var guard = 0;
  while (res.status === 'awaiting' || res.status === 'running') {
    if (++guard > 1000) throw new Error('drive: too many suspend points');
    if (res.status === 'running') { res = eng.pump(); continue; }
    if (res.request && res.request.type === 'confirm') {
      res = eng.resume(opts.confirm ? !!opts.confirm(res.request) : false);
    } else {
      res = eng.resume(answers.length ? answers.shift() : null);
    }
  }
  return res;
}
function loadFile(eng, name) {
  var r = eng.runSync(sample(name), { name: name });
  if (r.status !== 'done') throw new Error('load ' + name + ' failed: ' + JSON.stringify(r.error || r.status));
  return r;
}

function snapshotLayer(host, layerName) {
  var row = host.layers.filter(function (l) { return l.name === layerName; });
  var ents = host.entities.filter(function (e) { return e.layer === layerName; })
    .map(function (e) { return { id: e.id, data: e.data }; })
    .sort(function (a, b) { return a.id < b.id ? -1 : 1; });
  return JSON.stringify({ layer: row, entities: ents });
}

/* ------------------------------------------------------------------ reader */

section('reader');
(function () {
  var forms = E.read('(1 2.5 "a\\"b" (x . y)) ; trailing comment\n\'quoted');
  eq(forms.length, 2, 'two top-level forms');
  var f = forms[0];
  eq(f.length, 4, 'list of four elements');
  eq(f[0], 1, 'integer literal');
  ok(f[1] instanceof E.values.Real && f[1].v === 2.5, 'real literal');
  eq(f[2], 'a"b', 'string escape');
  ok(f[3] instanceof E.values.Dotted, 'dotted pair');
  eq(f[3].a.name, 'X', 'dotted pair head is a symbol');
  eq(forms[1][0].name, 'QUOTE', 'quote expands to (quote ...)');
  var bad = null;
  try { E.read('(1 2'); } catch (e) { bad = e; }
  ok(bad && bad.line === 1, 'unterminated list reports the line');
  eq(E.read('; only a comment\n')[0], undefined, 'comment-only source has no forms');
  var nums = E.read('1 -2 +3 1.5 .5 1e3 -2.5e-2');
  eq(E.print(nums[0]), '1', 'int');
  eq(E.print(nums[1]), '-2', 'negative int');
  eq(E.print(nums[2]), '3', 'plus int');
  eq(E.print(nums[3]), '1.5', 'real');
  eq(E.print(nums[4]), '0.5', 'leading-dot real');
  eq(E.print(nums[5]), '1000.0', 'exponent real');
  eq(E.print(nums[6]), '-0.025', 'negative exponent');
  var syms = E.read('c:MYCMD *error* 1+ - + / = < > nil T');
  eq(syms[0].name, 'C:MYCMD', 'command symbol name');
  eq(syms[1].name, '*ERROR*', 'error handler symbol');
  eq(syms[2].name, '1+', '1+ is a symbol');
  eq(syms[6].name, '=', '= is a symbol');
  eq(syms[9].name, 'NIL', 'nil is a symbol token');
})();

/* -------------------------------------------------------------------- core */

section('core');
eq(val('(+ 1 2)'), '3', 'integer addition');
eq(val('(+ 1 2.0)'), '3.0', 'real addition');
eq(val('(/ 7 2)'), '3', 'integer division truncates');
eq(val('(/ 7.0 2)'), '3.5', 'real division');
eq(runVal('(/ 1 0)').res.status, 'error', 'divide by zero is an error, not a crash');
eq(val('(- 5)'), '-5', 'unary minus');
eq(val('(* 2 3 4)'), '24', 'variadic multiply');
eq(val('(1+ 4)'), '5', '1+');
eq(val('(abs -3.5)'), '3.5', 'abs');
eq(val('(fix -3.9)'), '-3', 'fix truncates toward zero');
eq(val('(float 3)'), '3.0', 'float');
eq(val('(rem 7 3)'), '1', 'rem');
eq(val('(min 3 1 2)'), '1', 'min');
eq(val('(max 3 1 2)'), '3', 'max');
eq(val('(sqrt 9)'), '3.0', 'sqrt');
eq(val('(< 1 2 3)'), 'T', 'chained <');
eq(val('(< 1 3 2)'), 'nil', 'chained < false');
eq(val('(= 2 2.0)'), 'T', '= compares across int/real');
eq(val('(/= 1 2)'), 'T', '/=');
eq(val('(not nil)'), 'T', 'not');
eq(val('(and 1 2)'), 'T', 'and returns T');
eq(val('(and 1 nil)'), 'nil', 'and short-circuits');
eq(val('(or nil 2)'), 'T', 'or returns T');
eq(val('(setq x 5)'), '5', 'setq returns the value');
eq(val('(progn (setq x 5) (* x 2))'), '10', 'progn');
eq(val('(if T 1 2)'), '1', 'if true');
eq(val('(if nil 1)'), 'nil', 'if without else');
eq(val("(cond ((= 1 2) 'a) (T 'b))"), 'B', 'cond else clause');
eq(val('(progn (setq s 0) (repeat 3 (setq s (1+ s))) s)'), '3', 'repeat');
eq(val('(progn (setq s 0) (while (< s 3) (setq s (1+ s))) s)'), '3', 'while');
eq(val("(progn (setq s 0) (foreach x '(1 2 3) (setq s (+ s x))) s)"), '6', 'foreach');
eq(val('(defun f (n) (if (< n 2) 1 (* n (f (1- n))))) (f 6)'), '720', 'recursion');
eq(val('(defun g (a / b) (setq b 2) (* a b)) (g 4)'), '8', 'defun with locals');
eq(val('(progn (defun h (x) (* x x)) (h 7))'), '49', 'defun then call');
eq(val('(type 1)'), 'INT', 'type of an integer');
eq(val('(type 1.5)'), 'REAL', 'type of a real');
eq(val('(type "s")'), 'STR', 'type of a string');
eq(val("(type '(1))"), 'LIST', 'type of a list');
eq(val('(boundp (quote x))'), 'nil', 'boundp of an unset symbol');
eq(val('(progn (setq y 1) (boundp (quote y)))'), 'T', 'boundp of a set symbol');
eq(val('(if 0 "t" "f")'), 't', 'zero is true in AutoLISP');
eq(val('(if "" "t" "f")'), 't', 'an empty string is true');
eq(val('(and)'), 'T', '(and) with no arguments is T');
eq(val('(or)'), 'nil', '(or) with no arguments is nil');
eq(val('(setq)'), 'nil', '(setq) with no pairs is nil');
eq(val('(list)'), 'nil', '(list) is nil');
eq(val("(mapcar '+ '(1 2) '(10 20))"), '(11 22)', 'mapcar over two lists');
eq(val("(nth -1 '(1 2))"), 'nil', 'nth with a negative index');
eq(val('(= "a" "A")'), 'nil', 'string comparison is case-sensitive');
eq(val("(= 'INT 'INT)"), 'T', '= on symbols compares by identity');
eq(val("(= 'INT 'REAL)"), 'nil', '= on different symbols');
eq(val('(= nil nil)'), 'T', '= on two nils');
eq(val('(= nil 0)'), 'nil', 'nil is not zero');

/* ------------------------------------------------------------------ lists */

section('lists');
eq(val("(car '(1 2))"), '1', 'car');
eq(val("(cdr '(1 2))"), '(2)', 'cdr');
eq(val("(cdr '(1))"), 'nil', 'cdr of a one-element list');
eq(val("(cadr '(1 2 3))"), '2', 'cadr');
eq(val("(caddr '(1 2 3))"), '3', 'caddr');
eq(val("(nth 1 '(1 2 3))"), '2', 'nth');
eq(val("(cons 1 '(2 3))"), '(1 2 3)', 'cons');
eq(val('(cons 1 nil)'), '(1)', 'cons onto nil');
eq(val("(append '(1) '(2 3))"), '(1 2 3)', 'append');
eq(val("(length '(1 2 3))"), '3', 'length');
eq(val("(last '(1 2 3))"), '3', 'last returns the element, not a list');
eq(val("(last '(1 2 (3 4)))"), '(3 4)', 'last of a nested list');
eq(val("(reverse '(1 2 3))"), '(3 2 1)', 'reverse');
eq(val("(member 2 '(1 2 3))"), '(2 3)', 'member');
eq(val("(assoc 8 '((0 . \"LINE\") (8 . \"WALLS\")))"), '(8 . WALLS)', 'assoc');
eq(val("(cdr (assoc 8 '((0 . \"LINE\") (8 . \"WALLS\"))))"), 'WALLS', 'cdr of an assoc pair');
eq(val("(subst 'x 'b '(a b c))"), '(A X C)', 'subst');
eq(val("(mapcar '1+ '(1 2 3))"), '(2 3 4)', 'mapcar with a symbol');
eq(val("(mapcar '(lambda (x) (* x x)) '(1 2 3))"), '(1 4 9)', 'mapcar with a lambda');
eq(val("(apply '+ '(1 2 3))"), '6', 'apply');
eq(val("(equal '(1 2) '(1 2))"), 'T', 'equal');
eq(val("(equal '(1 2) '(1 3))"), 'nil', 'equal false');
eq(val('(atom 1)'), 'T', 'atom on a number');
eq(val("(atom '(1))"), 'nil', 'atom on a list');

section('units and filters');
(function () {
  var r = runVal('(rtos 1.5 3 2)');
  eq(r.res.status, 'error', 'engineering units are refused, not faked');
  ok(/unsupported/.test(r.res.error.message), 'the refusal says unsupported');
  eq(val('(rtos 1.5 2 2)'), '1.50', 'decimal units still work');
  eq(val('(angtos 3.141592653589793 3 4)'), '3.1416r', 'radians mode works');
  eq(val('(distof "2.5" 2)'), '2.5', 'distof decimal');

  var host = new MockHost();
  host.addEntity([[0, 'LINE'], [8, 'WALLS'], [10, [0, 0, 0]], [11, [10, 0, 0]]]);
  var eng = newEngine(host);
  eng.setLayerScope(['WALLS']);
  var res = eng.runSync('(progn (setq ss (ssget "X" (list (cons 0 "LINE") (cons 410 (getvar "CTAB"))))) (sslength ss))', {});
  eq(res.status, 'done', '410 filter without layout data does not silently select nothing');
  eq(E.print(res.value), '1', 'the model-space line matched');
})();

/* ---------------------------------------------------------------- strings */

section('strings');
eq(val('(strcat "a" "b" "c")'), 'abc', 'strcat');
eq(val('(strlen "abcd")'), '4', 'strlen');
eq(val('(substr "abcdef" 2 3)'), 'bcd', 'substr');
eq(val('(substr "abcdef" 4)'), 'def', 'substr to the end');
eq(val('(strcase "aBc")'), 'ABC', 'strcase up');
eq(val('(strcase "aBc" T)'), 'abc', 'strcase down');
eq(val('(itoa 42)'), '42', 'itoa');
eq(val('(atoi "42x")'), '42', 'atoi');
eq(val('(atof "3.5")'), '3.5', 'atof');
eq(val('(rtos 3.14159 2 2)'), '3.14', 'rtos');
eq(val('(angtos 1.5707963267948966 0 0)'), '90', 'angtos degrees');
eq(val('(distance (list 0.0 0.0 0.0) (list 3.0 4.0 0.0))'), '5.0', 'distance');
eq(val('(rtos (angle (list 0.0 0.0 0.0) (list 0.0 1.0 0.0)) 2 4)'), '1.5708', 'angle in radians');
eq(val('(rtos (car (polar (list 1.0 1.0 0.0) 0.0 2.0)) 2 1)'), '3.0', 'polar');

/* ----------------------------------------------------- layer scope (hard) */

section('layers');
(function () {
  var host = new MockHost();
  var eng = newEngine(host);
  var res = eng.run('(command "_.LINE" (list 0.0 0.0 0.0) (list 1.0 1.0 0.0) "")', {});
  eq(res.status, 'done', 'a routine runs with no layer selection at all');
  eq(host.entities.length, 1, 'one line drawn');
  eq(host.entities[0].layer, '0', 'it lands on the current layer');

  var host2 = new MockHost();
  var eng2 = newEngine(host2);
  var r2 = eng2.runSync('(entmake (list (cons 0 "LINE") (cons 8 "NEW-LAYER") (cons 10 (list 0.0 0.0 0.0)) (cons 11 (list 1.0 0.0 0.0))))', {});
  eq(r2.status, 'done', 'entmake onto a missing layer works');
  ok(host2.layers.some(function (l) { return l.name === 'NEW-LAYER'; }), 'the layer was created immediately');
  eq(host2.entities[0].layer, 'NEW-LAYER', 'the entity is on it');
  ok(r2.report.notes.some(function (n) { return n.kind === 'layer-created' && n.layer === 'NEW-LAYER'; }), 'the log records the creation');
  eq(r2.report.blocked.length, 0, 'nothing was blocked');
  eq(host2.confirmRequests.length, 0, 'no question was asked');

  var before = JSON.stringify(host2.layers);
  var r3 = eng2.runSync('(entmake (list (cons 0 "LAYER") (cons 2 "WALLS") (cons 62 5) (cons 70 1)))', {});
  eq(r3.status, 'done', 'entmake LAYER on an existing layer is accepted');
  eq(before, JSON.stringify(host2.layers), 'the existing layer was not modified');
  ok(r3.report.notes.some(function (n) { return n.kind === 'layer-exists-not-modified'; }), 'the log says it was not modified');

  var host3 = new MockHost();
  var id = host3.addEntity([[0, 'LINE'], [8, 'TEXT'], [10, [0, 0, 0]], [11, [1, 1, 0]]]);
  var eng3 = newEngine(host3);
  eng3.globals.set('E', new E.values.Ename(id));
  var r4 = eng3.runSync('(entmod (append (entget E) (list (cons 62 2))))', {});
  eq(r4.status, 'done', 'entmod on any layer is allowed');
  eq(host3.entities[0].data.filter(function (p) { return p[0] === 62; })[0][1], 2, 'the change landed');
  var r5 = eng3.runSync('(entdel E)', {});
  eq(r5.status, 'done', 'entdel on any layer is allowed');
  eq(host3.entities.length, 0, 'the entity was erased');

  var host4 = new MockHost();
  host4.addEntity([[0, 'LINE'], [8, 'WALLS'], [10, [0, 0, 0]], [11, [10, 0, 0]]]);
  host4.addEntity([[0, 'LINE'], [8, 'TEXT'], [10, [0, 0, 0]], [11, [10, 0, 0]]]);
  host4.layers.filter(function (l) { return l.name === 'TEXT'; })[0].frozen = true;
  var eng4 = newEngine(host4);
  var r6 = eng4.runSync('(progn (setq ss (ssget "X" (list (cons 0 "LINE")))) (sslength ss))', {});
  eq(E.print(r6.value), '1', 'a frozen layer is not in the selection');
  var r7 = eng4.run('(entsel "pick")', {});
  eq(r7.status, 'awaiting', 'entsel waits for a pick');
  r7 = eng4.resume({ id: host4.entities[1].id, point: [0, 0, 0] });
  eq(E.print(r7.value), 'nil', 'a pick on a frozen layer returns nil');

  var host5 = new MockHost();
  host5.addEntity([[0, 'LINE'], [8, 'TEXT'], [10, [0, 0, 0]], [11, [10, 0, 0]]]);
  host5.layers.filter(function (l) { return l.name === 'TEXT'; })[0].on = false;
  var eng5 = newEngine(host5);
  var r8 = eng5.runSync('(progn (setq ss (ssget "X" nil)) (sslength ss))', {});
  eq(E.print(r8.value), '0', 'an off layer is not in the selection');

  var host6 = new MockHost();
  var eng6 = newEngine(host6);
  eq(eng6.runSync('(setvar "CLAYER" "TEXT")', {}).status, 'done', 'CLAYER can be set to any layer');
  eq(host6.current, 'TEXT', 'the host current layer changed');
  var r9 = eng6.runSync('(command "_.LAYER" "M" "NEWLAYER" "")', {});
  eq(r9.status, 'done', 'a LAYER command is passed to the app, not refused');
  ok(host6.layerMutations > 0, 'the host saw the layer command');
})();

/* ------------------------------------------------------- draw with prompts */

section('draw_rect');
(function () {
  var host = new MockHost();
  var before = snapshotLayer(host, 'TEXT') + snapshotLayer(host, 'GRID');
  var eng = newEngine(host);
  eng.setLayerScope(['WALLS']);
  var load = eng.runSync(sample('draw_rect.lsp'), { name: 'draw_rect.lsp' });
  eq(load.status, 'done', 'the .lsp file loads');
  ok(eng.commands().indexOf('RECT2') >= 0, 'C:RECT2 is registered');
  var res = eng.runCommand('RECT2');
  eq(res.status, 'awaiting', 'the command stops at the first getpoint');
  eq(res.request.kind, 'point', 'first request is a point');
  res = eng.resume([0, 0, 0]);
  eq(res.status, 'awaiting', 'the second corner is requested');
  eq(res.request.kind, 'corner', 'getcorner asks for a corner');
  res = eng.resume([100, 50, 0]);
  eq(res.status, 'done', 'the command completes');
  eq(host.entities.length, 5, 'four lines and a circle');
  eq(host.entities.filter(function (e) { return e.data[0][1] === 'LINE'; }).length, 4, 'four LINE entities');
  eq(host.entities.filter(function (e) { return e.data[0][1] === 'CIRCLE'; }).length, 1, 'one CIRCLE');
  eq(res.report.commands.length, 5, 'five commands logged');
  eq(res.report.created.length, 5, 'five entities created in the report');
  ok(host.messages.join('').indexOf('Rectangle 100.00 x 50.00') >= 0, 'princ summary reached the host');
  eq(before, snapshotLayer(host, 'TEXT') + snapshotLayer(host, 'GRID'), 'untouched layers are byte-identical');
})();

/* --------------------------------------------------------------- dim_all */

section('dim_all');
(function () {
  var host = new MockHost();
  host.addEntity([[0, 'LINE'], [8, 'WALLS'], [10, [0, 0, 0]], [11, [100, 0, 0]]]);
  host.addEntity([[0, 'LINE'], [8, 'WALLS'], [10, [100, 0, 0]], [11, [100, 50, 0]]]);
  host.addEntity([[0, 'LINE'], [8, 'WALLS'], [10, [100, 50, 0]], [11, [0, 0, 0]]]);
  host.addEntity([[0, 'LINE'], [8, 'TEXT'], [10, [5, 5, 0]], [11, [6, 6, 0]]]);
  var textBefore = snapshotLayer(host, 'TEXT');
  var eng = newEngine(host);
  loadFile(eng, 'dim_all.lsp');
  var res = eng.runCommand('DIMALL');
  eq(res.status, 'awaiting', 'asks for the offset');
  eq(res.request.kind, 'distance', 'getdist request');
  res = eng.resume(1.0);
  eq(res.status, 'done', 'dimensioning completes');
  eq(res.report.created.length, 4, 'every LINE in the drawing is dimensioned');
  eq(host.entities.filter(function (e) { return e.data[0][1] === 'DIMENSION'; }).length, 4, 'four DIMENSION entities');
  eq(textBefore, snapshotLayer(host, 'TEXT'), 'the source lines are not modified');
  ok(host.messages.join('').indexOf('Done: 4 segments dimensioned.') >= 0, 'summary printed');
  ok(res.report.commands.every(function (c) { return c.name === 'DIMALIGNED'; }), 'commands logged as DIMALIGNED');
})();

section('polyline routine');
(function () {
  var host = new MockHost();
  host.addEntity([[0, 'LWPOLYLINE'], [8, 'WALLS'], [70, 0], [10, [0, 0, 0]], [10, [10, 0, 0]], [10, [10, 10, 0]]]);
  host.addEntity([[0, 'LWPOLYLINE'], [8, 'TEXT'], [70, 0], [10, [0, 5, 0]], [10, [5, 5, 0]]]);
  var textBefore = snapshotLayer(host, 'TEXT');
  var eng = newEngine(host);
  loadFile(eng, 'dim_poly.lsp');
  var res = eng.runCommand('PLDIM');
  eq(res.status, 'done', 'polyline routine completes');
  eq(res.report.created.length, 3, 'every segment of every polyline is dimensioned');
  ok(host.messages.join('').indexOf('3 polyline segments dimensioned.') >= 0, 'summary printed');
  eq(textBefore, snapshotLayer(host, 'TEXT'), 'the source polylines are not modified');

  var host2 = new MockHost();
  host2.addEntity([[0, 'LWPOLYLINE'], [8, 'WALLS'], [70, 1], [10, [0, 0, 0]], [10, [10, 0, 0]], [10, [10, 10, 0]]]);
  var eng2 = newEngine(host2);
  loadFile(eng2, 'dim_poly.lsp');
  var res2 = eng2.runCommand('PLDIM');
  eq(res2.report.created.length, 3, 'a closed polyline dimensions its closing segment too');
})();

section('layer_edit');
(function () {
  var host = new MockHost();
  host.addEntity([[0, 'LINE'], [8, 'WALLS'], [10, [0, 0, 0]], [11, [10, 0, 0]]]);
  host.addEntity([[0, 'LINE'], [8, 'WALLS'], [10, [0, 10, 0]], [11, [10, 10, 0]]]);
  host.addEntity([[0, 'LINE'], [8, 'TEXT'], [10, [0, 20, 0]], [11, [10, 20, 0]]]);
  host.addEntity([[0, 'CIRCLE'], [8, 'GRID'], [10, [0, 0, 0]], [40, 5]]);
  var gridBefore = snapshotLayer(host, 'GRID');
  var eng = newEngine(host);
  loadFile(eng, 'layer_edit.lsp');
  var res = eng.runCommand('PAINT');
  eq(res.status, 'done', 'recolour routine completes');
  eq(res.report.changed.length, 3, 'every line in the drawing is recoloured');
  var walls = host.entities.filter(function (e) { return e.layer === 'WALLS'; });
  ok(walls.every(function (e) {
    var c = e.data.filter(function (p) { return p[0] === 62; })[0];
    return c && c[1] === 1;
  }), 'both WALLS lines now have colour 1');
  var text = host.entities.filter(function (e) { return e.layer === 'TEXT'; })[0];
  eq(text.data.filter(function (p) { return p[0] === 62; })[0][1], 1, 'the line on the other layer was recoloured too');
  eq(gridBefore, snapshotLayer(host, 'GRID'), 'an entity the routine did not select is untouched');
})();

section('entity writes');
(function () {
  var host = new MockHost();
  var eng = newEngine(host);
  var r2 = eng.runSync('(entmake (list (cons 0 "CIRCLE") (cons 8 "ANY-LAYER") (cons 10 (list 5.0 5.0 0.0)) (cons 40 2.0)))', {});
  eq(r2.status, 'done', 'entmake works');
  eq(host.entities.length, 1, 'one entity created');
  eq(host.entities[0].layer, 'ANY-LAYER', 'created on the layer the routine named');
  eq(E.print(r2.value), '<Entity name: E1>', 'entmake returns the entity name');

  var host3 = new MockHost();
  var eng3 = newEngine(host3, { limits: { steps: 2000, pump: 500 } });
  var r3 = eng3.runSync('(while T (setq x 1))', {});
  eq(r3.status, 'error', 'an endless loop is stopped');
  ok(/step limit/.test(r3.error.message), 'the error names the step limit');

  var host4 = new MockHost();
  var eng4 = newEngine(host4);
  var r4 = eng4.runSync('(defun f (n) (f (1+ n))) (f 1)', {});
  eq(r4.status, 'error', 'runaway recursion is stopped');
  ok(/recursion too deep/.test(r4.error.message), 'the error names the recursion limit');
})();

/* ----------------------------------------------------------------- input */

section('input functions');
(function () {
  var host = new MockHost();
  var eng = newEngine(host);
  eng.setLayerScope(['WALLS']);
  loadFile(eng, 'prompts.lsp');
  var res = eng.runCommand('ASK');
  var kinds = [];
  var answers = [[10, 20, 0], 50, 1.5708, [30, 40, 0], 'hello world', { id: 'E1', point: [1, 2, 0] }];
  var i = 0;
  while (res.status === 'awaiting' && i < 10) {
    kinds.push(res.request.kind);
    res = eng.resume(answers[i++]);
  }
  eq(res.status, 'done', 'all prompts answered');
  eq(kinds.join(','), 'point,distance,angle,corner,string,entity', 'prompt order matches the routine');
  ok(host.messages.join('').indexOf('text hello world') >= 0, 'getstring value reached the routine');
  ok(host.messages.join('').indexOf('picked yes') >= 0, 'entsel returned a selection');
  eq(res.report.inputs.length, 6, 'six input requests logged');

  var host2 = new MockHost();
  var eng2 = newEngine(host2);
  eng2.setLayerScope(['WALLS']);
  var r2 = eng2.run('(princ (if (getpoint "p") "got" "none"))', {});
  r2 = eng2.resume(null);
  eq(r2.status, 'done', 'cancelled input does not crash');
  ok(host2.messages.join('').indexOf('none') >= 0, 'cancelled getpoint returns nil');
})();

section('command needing input');
(function () {
  var host = new MockHost();
  var eng = newEngine(host);
  eng.setLayerScope(['WALLS']);
  var res = eng.run('(command "_.LINE" (list 0.0 0.0 0.0))', {});
  eq(res.status, 'awaiting', 'command asks for the missing point');
  res = eng.resume([100, 0, 0]);
  eq(res.status, 'awaiting', 'command asks for one more point');
  res = eng.resume([100, 100, 0]);
  eq(res.status, 'done', 'command completes after the input');
  eq(host.entities.length, 1, 'the line was created by the host command');
})();

/* ----------------------------------------------------------------- errors */

section('errors');
(function () {
  var host = new MockHost();
  var eng = newEngine(host);
  eng.setLayerScope(['WALLS']);
  loadFile(eng, 'errors.lsp');
  var res = eng.runCommand('BOOM');
  eq(res.status, 'error', 'a type error ends the run with an error status');
  ok(res.error.message.indexOf('bad argument type') >= 0, 'message names the bad argument type');
  ok(res.error.form && res.error.form.indexOf('CAR') >= 0, 'the offending form is reported');
  eq(res.error.line, 6, 'the line of the offending form is reported');
  ok(host.messages.join('').indexOf('Handler saw:') >= 0, '*error* handler was called');
  eq(res.report.errors.length, 1, 'one error in the report');

  var r2 = runVal('(car 5)');
  eq(r2.res.status, 'error', 'inline type error');
  ok(r2.res.error.message.indexOf('consp') >= 0, 'car of a number is a consp error');

  var r3 = runVal('(princ (+ 1 "a"))');
  eq(r3.res.status, 'error', 'wrong argument type in + is an error');
  ok(r3.res.error.fn === '+', 'the failing function is named');
})();

/* ------------------------------------------------------------ unsupported */

section('unsupported');
(function () {
  var host = new MockHost();
  var eng = newEngine(host);
  eng.setLayerScope(['WALLS']);
  var res = eng.runSync('(setq x (vla-get-Volume nil))', {});
  eq(res.status, 'error', 'unmapped vla call is an error, not a silent nil');
  ok(/unsupported in OSACAD/.test(res.error.message), 'message says unsupported in OSACAD');
  eq(res.report.unsupported.length, 1, 'the unsupported call is in the log');
  eq(res.report.unsupported[0].name, 'VLA-GET-VOLUME', 'log names the function');

  var r2 = runVal('(no-such-function 1)');
  eq(r2.res.status, 'error', 'unknown function is an error');
  ok(/unsupported function/.test(r2.res.error.message), 'unknown function says unsupported');
  eq(r2.res.report.unsupported.length, 1, 'unknown function logged as unsupported');

  var r3 = runVal('(setq ss (ssget "X" (list (cons 70 1))))');
  eq(r3.res.status, 'error', 'unsupported ssget filter group is refused');
  ok(/unsupported/.test(r3.res.error.message), 'ssget filter error says unsupported');
})();

/* ------------------------------------------------------------- file write */

section('file write');
(function () {
  var host = new MockHost();
  var eng = newEngine(host);
  eng.setLayerScope(['WALLS']);
  loadFile(eng, 'file_write.lsp');
  var res = drive(eng, eng.runCommand('REPORT'), { confirm: function () { return false; } });
  eq(res.status, 'done', 'a denied write lets the routine continue, as AutoLISP does');
  eq(host.files['report.txt'], undefined, 'no file was written');
  ok(res.report.warnings.some(function (w) { return w.kind === 'file-write'; }), 'a file-write warning was logged');
  ok(res.report.blocked.some(function (b) { return b.reason === 'file-write-denied'; }), 'the refusal is in the log');
  ok(host.messages.join('').indexOf('No file written.') >= 0, 'the routine saw (open) return nil');

  var host2 = new MockHost();
  var eng2 = newEngine(host2);
  eng2.setLayerScope(['WALLS']);
  loadFile(eng2, 'file_write.lsp');
  var res2 = drive(eng2, eng2.runCommand('REPORT'), { confirm: function () { return true; } });
  eq(res2.status, 'done', 'approved file write completes');
  eq(host2.files['report.txt'], 'OSACAD LISP report\none line', 'the file has the written lines');
  ok(res2.report.files.some(function (f) { return f.op === 'write'; }), 'the write is in the log');

  var host3 = new MockHost({ files: { 'old.txt': 'x' } });
  var eng3 = newEngine(host3);
  eng3.setLayerScope(['WALLS']);
  var res3 = eng3.runSync('(vl-file-delete "old.txt")', { confirm: function () { return false; } });
  eq(res3.status, 'done', 'a denied delete returns nil and the routine continues');
  eq(host3.files['old.txt'], 'x', 'the file still exists');
  ok(res3.report.blocked.some(function (b) { return b.reason === 'file-delete-denied'; }), 'the denied delete is in the log');

  var scan = eng3.scan(sample('file_write.lsp'));
  eq(scan.risk, 'writes', 'scan flags the file write before running');
  ok(scan.writesFiles.length >= 1, 'scan lists the writing forms');
})();

/* -------------------------------------------------------------- vl layer */

section('vl functions');
(function () {
  var host = new MockHost();
  var eng = newEngine(host);
  eng.setLayerScope(['WALLS']);
  loadFile(eng, 'vl_demo.lsp');
  var res = eng.runCommand('VLDEMO');
  eq(res.status, 'done', 'vl demo runs');
  var out = host.messages.join('');
  ok(out.indexOf('sorted (1 2 3 4 5)') >= 0, 'vl-sort');
  ok(out.indexOf('big (3 5 4)') >= 0, 'vl-remove-if-not');
  ok(out.indexOf('trim [Walls_01]') >= 0, 'vl-string-trim');
  ok(out.indexOf('subst   Walls_02  ') >= 0, 'vl-string-subst');
  ok(out.indexOf('pos 3') >= 0, 'vl-position');

  eq(val('(vl-string-search "ll" "hello")'), '2', 'vl-string-search');
  eq(val('(vl-string-translate "abc" "xyz" "aabbcc")'), 'xxyyzz', 'vl-string-translate');
  eq(val('(vl-list->string (vl-string->list "abc"))'), 'abc', 'string/list round trip');
  eq(val("(vl-catch-all-error-p (vl-catch-all-apply 'car '(5)))"), 'T', 'vl-catch-all-apply traps an error');
  eq(val("(vl-catch-all-error-message (vl-catch-all-apply 'car '(5)))"), 'bad argument type: consp 5', 'catch-all message');
  eq(val("(vl-every 'numberp '(1 2 3))"), 'T', 'vl-every');
  eq(val("(vl-some 'minusp '(1 -2 3))"), 'T', 'vl-some');
  eq(val("(vl-remove 2 '(1 2 3 2))"), '(1 3)', 'vl-remove');
  eq(val('(vl-symbol-name (quote abc))'), 'ABC', 'vl-symbol-name');
})();

/* ------------------------------------------------------------- vla layer */

section('vla layer');
(function () {
  var host = new MockHost();
  var eng = newEngine(host);
  eng.setLayerScope(['WALLS']);
  loadFile(eng, 'vla_draw.lsp');
  var res = eng.runCommand('VLALINE');
  eq(res.status, 'done', 'vla demo runs');
  eq(host.entities.length, 1, 'vla-Add-Line created one entity');
  var d = host.entities[0].data;
  eq(d[0][1], 'LINE', 'it is a LINE');
  eq(d.filter(function (p) { return p[0] === 62; })[0][1], 3, 'vla-put-Color set colour 3');
  ok(host.messages.join('').indexOf('Line length 100.000') >= 0, 'vla-get-Length returned 100');
  ok(host.messages.join('').indexOf('on layer 0') >= 0, 'vla-get-Layer returned the current layer');

  eq(val('(progn (setq a (vla-get-ActiveDocument)) (vla-get-Name a))'), 'Drawing1', 'vla-get-Name');
  eq(val('(progn (setq a (vla-get-ActiveDocument)) (setq m (vla-get-ModelSpace a)) (setq c (vla-Add-Circle m (list 0.0 0.0 0.0) 5.0)) (rtos (vla-get-Radius c) 2 1))'), '5.0', 'vla-Add-Circle and vla-get-Radius');
  eq(val('(progn (setq a (vla-get-ActiveDocument)) (setq m (vla-get-ModelSpace a)) (setq l (vla-Add-Line m (list 0.0 0.0 0.0) (list 10.0 0.0 0.0))) (vla-put-Layer l "WALLS") (vla-get-Layer l))'), 'WALLS', 'vla-put-Layer');
  eq(val('(progn (setq a (vla-get-ActiveDocument)) (setq m (vla-get-ModelSpace a)) (setq l (vla-Add-Line m (list 0.0 0.0 0.0) (list 10.0 0.0 0.0))) (vla-get-ObjectName l))'), 'Line', 'vla-get-ObjectName');
  var r = runVal('(progn (setq a (vla-get-ActiveDocument)) (setq m (vla-get-ModelSpace a)) (setq l (vla-Add-Line m (list 0.0 0.0 0.0) (list 10.0 0.0 0.0))) (vla-get-Volume l))');
  eq(r.res.status, 'error', 'unsupported vla property is an error');
  ok(/unsupported in OSACAD/.test(r.res.error.message), 'unsupported vla property says so');
})();

/* -------------------------------------------------------------- runCommand */

section('runCommand');
(function () {
  var host = new MockHost();
  host.addEntity([[0, 'LINE'], [8, 'WALLS'], [10, [0, 0, 0]], [11, [10, 0, 0]]]);
  var eng = newEngine(host);
  eng.setLayerScope(['WALLS']);
  loadFile(eng, 'layer_edit.lsp');
  ok(eng.commands().indexOf('PAINT') >= 0, 'C:PAINT registered');
  var r2 = eng.runCommand('PAINT', {});
  eq(r2.status, 'done', 'runCommand executes C:PAINT');
  eq(r2.report.changed.length, 1, 'the command changed the line');
})();

/* --------------------------------------------------------- report and log */

section('report and log');
(function () {
  var host = new MockHost();
  var events = [];
  var eng = E.create({ host: host, log: function (ev) { events.push(ev.type); } });
  eng.setLayerScope(['WALLS']);
  var res = eng.runSync('(command "_.LINE" (list 0.0 0.0 0.0) (list 10.0 0.0 0.0) "")(command "_.LINE" (list 0.0 5.0 0.0) (list 10.0 5.0 0.0) "")', { name: 'two_lines' });
  eq(res.status, 'done', 'two commands run');
  eq(res.report.name, 'two_lines', 'report carries the name');
  eq(res.report.created.length, 2, 'report counts created entities');
  eq(res.report.commands.length, 2, 'report lists the commands');
  eq(res.report.layers.join(','), 'WALLS', 'report records the layer scope');
  ok(typeof res.report.durationMs === 'number', 'report has a duration');
  ok(events.indexOf('run-start') >= 0 && events.indexOf('command') >= 0 && events.indexOf('run-end') >= 0, 'log sink saw the run lifecycle');
  eq(res.summary.created, 2, 'summary mirrors the report');
})();

/* ----------------------------------------------------------------- summary */

console.log('\nRESULT pass=' + pass + ' fail=' + fail);
process.exit(fail ? 1 : 0);
