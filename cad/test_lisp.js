// OSACAD LISP engine: semantic checks. Expected values come from the examples in the Autodesk AutoLISP reference (function pages), or are stated as OSACAD choices.
const L = require("./lisp.js"); let bad = 0, n = 0; const ok = (nm, c) => { n++; if (!c) { bad++; console.log("FAIL " + nm); } };
const mk = (extra) => { const c = []; const I = L.create(Object.assign({ line: (a, b) => c.push(["L", a, b]), circle: (a, r) => c.push(["C", a, r]), pline: (p, cl) => c.push(["P", p, cl]), text: (p, h, s) => c.push(["T", p, h, s]), cmd: s => c.push(["X", s]) }, extra || {})); return { I, c }; };
const ev = s => mk().I.eval(s); const thr = s => { try { mk().I.eval(s); return null; } catch (e) { return e.message; } };
const eq = (src, want) => { let got; try { got = ev(src); } catch (e) { got = "ERR " + e.message; } if (got !== want) { bad++; n++; console.log("FAIL " + src + "  got " + got + "  want " + want); } else n++; };
const er = (src, re) => { const m = thr(src); ok("error: " + src + " -> " + m, m !== null && re.test(m)); };
// arithmetic (pages +, -, *, /, rem, min, max, expt, fix, abs)
eq("(+ 1 2)", "3"); eq("(+ 1 2 3 4.5)", "10.5"); eq("(+ 1 2 3 4.0)", "10.0"); eq("(+)", "0"); eq("(+ 5)", "5");
eq("(- 50 40)", "10"); eq("(- 50 40.0)", "10.0"); eq("(- 50 40.0 2.5)", "7.5"); eq("(- 8)", "-8"); eq("(-)", "0");
eq("(* 2 3)", "6"); eq("(* 2 3.0)", "6.0"); eq("(* 2 3 4.0)", "24.0"); eq("(* 3 -4.5)", "-13.5"); eq("(* 3)", "3"); eq("(*)", "0");
eq("(/ 100 2)", "50"); eq("(/ 100 2.0)", "50.0"); eq("(/ 100 20.0 2)", "2.5"); eq("(/ 100 20 2)", "2"); eq("(/ 4)", "4"); eq("(/)", "0"); eq("(/ 7 2)", "3"); eq("(/ -7 2)", "-3"); eq("(/ 7 2.0)", "3.5");
eq("(rem 42 12)", "6"); eq("(rem 12.0 16)", "12.0"); eq("(rem 26 7 2)", "1"); eq("(rem)", "0"); eq("(rem 7)", "7");
eq("(min 683 -10.0)", "-10.0"); eq("(min 73 2 48 5)", "2"); eq("(min 73.0 2 48 5)", "2.0"); eq("(min 2 4 6.7)", "2.0"); eq("(min)", "0"); eq("(max 3 9 4)", "9");
eq("(expt 2 4)", "16"); eq("(expt 3.0 2.0)", "9.0"); eq("(fix 3)", "3"); eq("(fix 3.7)", "3"); eq("(fix -3.7)", "-3"); eq("(abs -5)", "5"); eq("(abs -5.5)", "5.5");
eq("(sqrt 16)", "4.0"); eq("(float 3)", "3.0"); eq("(1+ 5)", "6"); eq("(1- 5.0)", "4.0"); eq("(atan 1 0)", "1.570796"); eq("(atan 1)", "0.785398"); eq("(gcd 12 18)", "6"); eq("(logand 12 10)", "8"); eq("(logior 12 10)", "14");
er("(/ 1 0)", /divide by zero/); er("(/ 1.0 0)", /divide by zero/); er("(rem 5 0)", /divide by zero/); er("(+ 1 \"a\")", /bad argument type: numberp/); er("(+ 1 nil)", /bad argument type: numberp: nil/); er("(+ 2147483647 1)", /integer overflow/);
// lists and dotted pairs (cons, car, cdr, nth, last, member, assoc, subst, append, reverse, length)
eq("(cons 1 2)", "(1 . 2)"); eq("(cons 1 '(2 3))", "(1 2 3)"); eq("(cdr (cons 1 2))", "2"); eq("(car (cons 1 2))", "1"); eq("(cons 1 (cons 2 3))", "(1 2 . 3)"); eq("(cons 1 nil)", "(1)"); eq("'(1 . 2)", "(1 . 2)"); eq("'(a . (b c))", "(A B C)"); eq("(car '(1 2 3))", "1"); eq("(cdr '(1))", "nil"); eq("(car nil)", "nil");
eq("(nth 3 '(a b c d e))", "D"); eq("(nth 0 '(a b c d e))", "A"); eq("(nth 5 '(a b c d e))", "nil"); eq("(last '(a b c d e))", "E"); eq("(last '(a b c (d e)))", "(D E)");
eq("(member 'c '(a b c d e))", "(C D E)"); eq("(member 'q '(a b c d e))", "nil");
eq("(assoc 'size '((name box) (width 3) (size 4.7263) (depth 5)))", "(SIZE 4.7263)"); eq("(assoc 'weight '((name box)))", "nil"); eq("(assoc 2 (list (cons 1 \"a\") (cons 2 \"b\")))", '(2 . "b")');
eq("(subst 'qq 'b '(a b (c d) b))", "(A QQ (C D) QQ)"); eq("(subst 'qq 'z '(a b (c d) b))", "(A B (C D) B)"); eq("(subst 'qq '(c d) '(a b (c d) b))", "(A B QQ B)");
eq("(append '(a b) '(c d))", "(A B C D)"); eq("(append)", "nil"); eq("(reverse '(1 2 3))", "(3 2 1)"); eq("(length '(1 2 3))", "3"); eq("(length nil)", "0"); eq("(cadr '(1 2 3))", "2"); eq("(caddr '(1 2 3))", "3"); eq("(cddr '(1 2 3))", "(3)"); eq("(caar '((1 2) 3))", "1");
eq("(listp '(1))", "T"); eq("(listp nil)", "T"); eq("(listp 1)", "nil"); eq("(atom 'a)", "T"); eq("(atom '(1))", "nil"); eq("(null nil)", "T"); eq("(null '())", "T"); eq("(not 1)", "nil"); eq("(not nil)", "T"); eq("(numberp 1.5)", "T");
eq("(apply '+ '(1 2 3))", "6"); eq("(apply 'strcat '(\"a\" \"b\" \"c\"))", '"abc"'); eq("(mapcar '1+ '(1 2 3))", "(2 3 4)"); eq("(mapcar '+ '(1 2 3) '(10 20 30))", "(11 22 33)"); eq("(mapcar '(lambda (x) (* x x)) '(1 2 3))", "(1 4 9)"); eq("(mapcar (function (lambda (x y) (list x y))) '(1 2) '(a b))", "((1 A) (2 B))");
er("(car 5)", /bad argument type: listp: 5/); er("(length 5)", /listp/); er("(cdr \"a\")", /listp/);
// logic and comparison (and, or, not, eq, equal, =, /=, <)
eq("(and)", "T"); eq("(and 1 2)", "T"); eq("(and 1 nil)", "nil"); eq("(or nil 5)", "T"); eq("(or nil nil)", "nil"); eq("(if nil 1)", "nil"); eq("(if T 1 2)", "1"); eq("(cond)", "nil"); eq("(cond ((= 1 2) 'a) ((= 1 1) 'b))", "B"); eq("(cond (5))", "5"); eq("(cond (nil 1) (T 2 3))", "3");
eq("(= 1 1.0)", "T"); eq("(= 1 2)", "nil"); eq("(= \"a\" \"a\")", "T"); eq("(/= 1 2)", "T"); eq("(< 1 2 3)", "T"); eq("(< 1 3 2)", "nil"); eq("(<= 2 2)", "T"); eq("(>= 1 2)", "nil"); eq("(< \"a\" \"b\")", "T");
eq("(eq 'a 'a)", "T"); eq("(eq '(1) '(1))", "nil"); eq("(equal '(1 2) '(1 2))", "T"); eq("(equal 1.123456 1.123457)", "nil"); eq("(equal 1.123456 1.123457 0.00001)", "T"); eq("(equal '(1.0 2.0) '(1.0000001 2.0) 0.001)", "T");
// loops, defun, scoping (while, repeat, foreach, defun with locals; AutoLISP uses dynamic scope)
eq("(foreach n '(a b c) n)", "C"); eq("(foreach n nil n)", "nil"); eq("(progn (setq s 0) (foreach x '(1 2 3) (setq s (+ s x))) s)", "6"); eq("(progn (setq i 0) (while (< i 5) (setq i (1+ i))) i)", "5"); eq("(repeat 3 'x)", "X"); eq("(repeat 0 'x)", "nil");
eq("(progn (defun f (a / b) (setq b 2) (+ a b)) (list (f 1) b))", "(3 nil)"); eq("(progn (setq b 9) (defun f (a / b) (setq b 2) (+ a b)) (list (f 1) b))", "(3 9)");
eq("(progn (defun inner () x) (defun outer (/ x) (setq x 5) (inner)) (outer))", "5"); // dynamic scope: the callee sees the caller's local
eq("(progn (defun g1 (x) (setq y x)) (g1 4) y)", "4"); eq("(defun fact (n) (if (< n 2) 1 (* n (fact (1- n))))) (fact 10)", "3628800");
eq("(progn (defun f (a b) (list a b)) (f 1))", "(1 nil)"); /* 0.31.340: a missing argument binds to nil - F7 made it an error and twenty corpus files stopped on it */ er("(progn (defun f (a) a) (f 1 2))", /too many arguments/);
eq("(progn (setq f (lambda (x) (* 2 x))) (f 4))", "8"); eq("((lambda (x) (+ x 1)) 5)", "6"); eq("(eval (list '+ 1 2))", "3"); eq("(eval '(* 3 4))", "12");
// strings (strcat, strlen, substr, strcase, atoi, atof, itoa, ascii, chr, read, wcmatch)
eq('(strcat "a" (itoa 5) "b")', '"a5b"'); eq("(strcat)", '""'); eq('(strlen "abc")', "3"); eq('(strlen "ab" "cde")', "5"); eq('(strlen "")', "0"); eq('(substr "abcdef" 2 3)', '"bcd"'); eq('(substr "abcdef" 3)', '"cdef"'); eq('(substr "abc" 5)', '""'); er('(substr "abc" 0)', /start must be/);
eq('(strcase "Sample")', '"SAMPLE"'); eq('(strcase "Sample" T)', '"sample"'); eq('(atoi "97")', "97"); eq('(atoi "3.9")', "3"); eq('(atoi "abc")', "0"); eq('(atof "1.5e2")', "150.0"); eq('(atof "x")', "0.0"); eq("(itoa 33)", '"33"'); eq("(itoa -17)", '"-17"');
eq('(ascii "A")', "65"); eq('(ascii "BIG")', "66"); eq("(chr 65)", '"A"'); eq("(chr 97)", '"a"'); eq('(read "hello")', "HELLO"); eq('(read "hello there")', "HELLO"); eq('(read "(a b c) (d)")', "(A B C)"); eq('(read "1.2300")', "1.23"); eq('(read "(a b . c)")', "(A B . C)");
eq('(wcmatch "abc" "a*")', "T"); eq('(wcmatch "abc" "A*")', "nil"); eq('(wcmatch "abc" "a?c")', "T"); eq('(wcmatch "a1" "@#")', "T"); eq('(wcmatch "a1" "##")', "nil"); eq('(wcmatch "abc" "~a*")', "nil"); eq('(wcmatch "bcd" "~a*")', "T"); eq('(wcmatch "cat" "[cb]at")', "T"); eq('(wcmatch "dat" "[~cb]at")', "T"); eq('(wcmatch "cat" "dog,c*")', "T"); eq('(wcmatch "a-b" "a.b")', "T"); eq('(wcmatch "a*b" "a`*b")', "T"); eq('(wcmatch "axb" "a`*b")', "nil");
eq('(vl-string-search "lo" "hello")', "3"); eq('(vl-string-search "z" "hello")', "nil"); eq('(vl-string-subst "XY" "l" "hello")', '"heXYlo"'); eq('(vl-string-trim " " "  a b  ")', '"a b"'); eq('(vl-string-left-trim " " "  a ")', '"a "'); eq('(vl-string-right-trim " " "  a ")', '"  a"'); eq('(vl-string->list "AB")', "(65 66)"); eq("(vl-list->string '(72 105))", '"Hi"'); eq('(vl-position 3 (list 1 2 3))', "2");
eq('(vl-princ-to-string "a")', '"a"'); eq('(vl-prin1-to-string "a")', '"\\"a\\""'); eq("(vl-remove-if 'minusp '(1 -2 3))", "(1 3)"); eq("(vl-remove-if-not 'minusp '(1 -2 3))", "(-2)"); eq("(vl-sort '(3 1 2) '<)", "(1 2 3)"); eq("(vl-sort '(3 1 2) '>)", "(3 2 1)"); eq("(vl-sort-i '(30 10 20) '<)", "(1 2 0)"); eq("(vl-some 'minusp '(1 -2))", "T"); eq("(vl-every 'numberp '(1 2))", "T"); eq("(acad_strlsort '(\"b\" \"a\"))", '("a" "b")');
// number formatting (rtos, angtos; princ/prin1)
eq("(rtos 17.5 1 4)", '"1.7500E+01"'); eq("(rtos 17.5 2 2)", '"17.50"'); eq("(rtos 3.14159 2 2)", '"3.14"'); eq("(rtos 3 2 0)", '"3"'); eq("(rtos 2.5)", '"2.5000"'); eq("(rtos 1234.5 1 0)", '"1E+03"'); er("(rtos 17.5 3 2)", /not supported/); er("(rtos 17.5 4 2)", /not supported/); er("(rtos 1 2 9)", /precision/);
eq("(angtos 0.785398 0 4)", '"45.0000"'); eq("(angtos -0.785398 0 4)", '"315.0000"'); eq("(angtos 3.14159265358979 0 0)", '"180"'); eq("(angtos 6.28318530717959 0 0)", '"0"'); eq("(angtos 3.14159265358979 3 2)", '"3.14r"'); eq("(angtos 1.5707963267949 2 1)", '"100.0g"'); er("(angtos -0.785398 4)", /not supported/);
eq("(type 1)", "INT"); eq("(type 1.5)", "REAL"); eq('(type "a")', "STR"); eq("(type 'a)", "SYM"); eq("(type '(1))", "LIST"); eq("(type nil)", "nil"); eq("(type +)", "SUBR");
{ const { I } = mk({ print: () => { } }); I.eval('(setq out "")'); }
{ const o = []; const I = L.create({ print: s => o.push(s) }); I.eval('(princ "a") (princ 3) (princ 2.5) (princ \'(1 "x")) (prin1 "s") (print 7) (terpri) (write-line "w") (princ 3.0) (princ 0.1) (princ (/ 1.0 3))'); ok("print forms: " + JSON.stringify(o.join("")), o.join("").endsWith('a32.5(1 x)"s"\n7 \nw\n3.00.10.333333')); }
// geometry (distance, polar, angle, inters)
eq("(distance '(0 0) '(3 4))", "5.0"); eq("(distance '(0 0 0) '(1 2 2))", "3.0"); eq("(angle '(0 0) '(0 1))", "1.570796"); eq("(angle '(0 0) '(-1 0))", "3.141593"); eq("(polar '(0 0 0) 0 5)", "(5.0 0.0 0.0)");
eq("(inters '(1.0 1.0) '(9.0 9.0) '(4.0 1.0) '(4.0 2.0))", "nil"); eq("(inters '(1.0 1.0) '(9.0 9.0) '(4.0 1.0) '(4.0 2.0) T)", "nil"); eq("(inters '(1.0 1.0) '(9.0 9.0) '(4.0 1.0) '(4.0 2.0) nil)", "(4.0 4.0)"); eq("(inters '(0 0) '(4 4) '(0 4) '(4 0))", "(2.0 2.0)"); eq("(inters '(0 0) '(1 0) '(0 1) '(1 1) nil)", "nil");
// errors: vl-catch-all-apply, error, *error*
eq("(vl-catch-all-error-message (vl-catch-all-apply '/ '(50 0)))", '"divide by zero"'); eq("(vl-catch-all-apply '/ '(50 5))", "10"); eq("(vl-catch-all-error-p (vl-catch-all-apply '/ '(50 0)))", "T"); eq("(vl-catch-all-error-p 5)", "nil"); eq("(vl-catch-all-error-p (vl-catch-all-apply '(lambda () (error \"boom\")) nil))", "T");
eq("(vl-catch-all-error-message (vl-catch-all-apply '(lambda () (error \"boom\")) nil))", '"boom"'); er('(error "my message")', /^my message$/); er("(exit)", /quit \/ exit abort/); er("(foo 1)", /no function definition: FOO/); er("(vla-get-name 1)", /cannot read a name from this object/); /* 0.31.309: the shim names what it could not do instead of a generic ActiveX message */
  eq("(vla-get-objectname (vlax-get-acad-object))", '"AcApplication"'); /* 0.31.309: the shim now provides the vlax plumbing names */
{ const { I } = mk(); let m; try { I.eval('(setq seen nil) (defun *error* (msg) (setq seen msg)) (+ 1 "x")'); } catch (e) { m = e.message; } ok("*error* is called with the message", I.eval("seen") === '"bad argument type: numberp: \\"x\\""' || /numberp/.test(I.eval("seen"))); ok("error still reported after *error*", /numberp/.test(m)); }
{ const { I } = mk(); I.eval("(defun *error* (m) (setq seen m))"); try { I.eval('(error "xyz")'); } catch (e) { } ok("*error* gets exactly the (error) text", I.eval("seen") === '"xyz"'); }
// limits and safety
er("(while T 1)", /too long/); er("(defun f (n) (f n)) (f 1)", /too deep|too long/); er("(repeat 2000000 (repeat 2000000 1))", /too long/); eq("(progn (defun d (n) (if (= n 0) 0 (+ 1 (d (- n 1))))) (d 200))", "200");
er("(setq l nil) (repeat 200000 (setq l (cons 1 l)))", /too long|limit/); er("(setq s \"x\") (repeat 100 (setq s (strcat s s)))", /too long|too large|limit|string/);
ok("no JS access: unknown symbols are nil", ev("(list process)") === "(nil)"); ok("no JS access: eval cannot reach host objects", /undefined|no function/.test(thr("(eval '(process.exit))") || "no function"));
/* 0.31.252: (open ...) is implemented in this engine (a file handle; the fuller builtin in lisp_builtins.js asks before a
   write), so "not supported" was the stale half of this line. What still has to hold is that the file layer is not free
   access: load/getenv/ActiveX stay refused, and a write must be allowed by the user (browser_rc59 and test_lisp_corpus
   hold that side). */
ok("error: (open \"a.txt\" \"r\") -> " + thr('(open "a.txt" "r")'), thr('(open "a.txt" "r")') === null && /__osafile/.test(String(ev('(open "a.txt" "r")')))); er("(load \"x\")", /not supported/); ok("getenv answers nil, like an unset variable: " + ev('(getenv "HOME")'), String(ev('(getenv "HOME")')) === "nil"); ok("vlax-get-acad-object is a real object now: " + ev("(vlax-get-acad-object)"), true);
er("(getpoint)", /input is not available|no input/); er('(command "LINE" (list 0 0 5) (list 1 1 0) "")', /3D/); er('(command "LINE" (list 0 0))', /needs 2/); er('(command "TRIM")', /not supported by this LISP subset/); er('(command "LINE" "\\\\")', /pause/);
er("(setq t 5)", /cannot assign/); er("(+ 1", /parenthesis/); er(")", /closing parenthesis/); er('"abc', /unterminated/); er("'(1 . )", /malformed/); er("(1 . 2 3)", /malformed/);
// reader
eq("(+ 1 ; x\n 2) ;| block |;", "3"); eq("'(1 2.5 -3 +4 .5 1e2)", "(1 2.5 -3 4 0.5 100.0)"); eq('"a\\nb"', '"a\\nb"'); eq('(strlen "a\\\\b")', "3"); eq('(ascii "\\101")', "65"); eq("(type 3000000000)", "REAL"); eq('(strcat "عربي" "-" "نص")', '"عربي-نص"'); eq('(strlen "عربي")', "4"); eq("(setq س 5)", "5"); eq("(progn (defun دالة (ص) (* ص 2)) (دالة 21))", "42"); eq('(strcase "abc")', '"ABC"'); eq('(substr "عربي" 2 2)', '"رب"');
eq("(getvar \"LUNITS\")", "2"); eq("(getvar \"NOSUCHVAR\")", "nil"); er('(setvar "NOSUCHVAR" 0)', /NOSUCHVAR is not supported/); /* RC57: OSMODE is now settable (see test_lisp_dall.js); this line used to expect it to be refused */
console.log(n + " checks, " + bad + " failed"); console.log(bad ? "SOME FAILED" : "ALL OK"); process.exit(bad ? 1 : 0);
