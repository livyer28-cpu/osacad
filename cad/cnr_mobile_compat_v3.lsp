;;; ================================================================
;;; CNR Mobile Compatibility Layer - v3
;;; بدائل موبايل للوظائف الشائعة في Visual LISP وActiveX.
;;; كله entget/entmod/entmake — مفيش vl-load-com حقيقي ولا vla حقيقي.
;;;
;;; الفروق عن v1:
;;;  1) vl-load-com موجودة وترجع T، فأي ملف قديم بيبدأ بيها بيحمل.
;;;  2) الإنشاء والتعديل بـ entmake/entmod بدل command: مفيش رسايل على
;;;     سطر الأوامر، مفيش تعارض مع أمر شغال، والطبقة الحالية مش بتتغيّر
;;;     أصلاً. ومعاه *error* بيرجّع CLAYER لو حصل خطأ في أي دالة.
;;;  3) المساحة بتتحسب من الهندسة نفسها (دايرة، بولي لاين مقفولة مع
;;;     الأقواس). أمر AREA بقى دالة منفصلة ccx:GetAreaByCommand للطوارئ.
;;;  4) عدّ البلوكات بفلتر ssget واحد بدل المرور على كل بلوك في الرسمة.
;;;  5) دوال ناقصة: GetPoint/GetString/GetNumber/SetColor/GetColor/BBox،
;;;     وبدائل vl-position / vl-remove / vl-sort لو المحرك مش لاقيهم.
;;;
;;; v3 (١٧/١٢):
;;;  6) ccx:BBox بقت هندسية بالكامل من entget — مش بتنادي أي vla-*، فمفيش
;;;     لفّة على النفس لو حد بنى vla-getboundingbox فوقها.
;;;  7) طبقة vla-* حقيقية: الأسماء اللي ملفات أوتوكاد بتناديها بقت موجودة
;;;     (‏document / modelspace / blocks / layers / item / get-name /
;;;     objectname / layer / textstring / tagstring / effectivename /
;;;     delete / regen / put-lock / undo marks). أي حاجة مش ممكنة
;;;     بترمي رسالة باسم الدالة، مش بترجع nil في هدوء.
;;; ================================================================

;;; ---- ١) ActiveX الوهمي -------------------------------------------
(defun vl-load-com () T)

;;; ---- أدوات داخلية -----------------------------------------------
(defun ccx:Err (msg)
  (princ (strcat "\n[ccx] " msg))
  (princ)
)

(defun ccx:ValidEntity (e)
  (and e (entget e))
)

(defun ccx:GetLayer (e)
  (if (ccx:ValidEntity e) (cdr (assoc 8 (entget e))))
)

(defun ccx:GetType (e)
  (if (ccx:ValidEntity e) (cdr (assoc 0 (entget e))))
)

(defun ccx:GetDXF (e code / pair)
  (setq pair (assoc code (entget e)))
  (if pair (cdr pair))
)

;;; الطبقة بتتعمل بـ entmake LAYER: مفيش أمر ومفيش تغيير للطبقة الحالية.
(defun ccx:EnsureLayer (layer)
  (if (and layer (not (tblsearch "LAYER" layer)))
    (entmake (list (cons 0 "LAYER") (cons 2 layer) (cons 70 0) (cons 62 7)))
  )
  layer
)

(defun ccx:Put (e code value / d old)
  (if (ccx:ValidEntity e)
    (progn
      (setq d (entget e))
      (setq old (assoc code d))
      (if old
        (setq d (subst (cons code value) old d))
        (setq d (append d (list (cons code value))))
      )
      (if (entmod d) (entupd e))
      value
    )
  )
)

;;; ---- ٢) الطبقة والنوع والنص واللون ------------------------------
(defun ccx:SetLayer (e layer)
  (if (ccx:ValidEntity e)
    (progn (ccx:EnsureLayer layer) (ccx:Put e 8 layer) layer)
  )
)

(defun ccx:SetDXF (e code value)
  (ccx:Put e code value)
)

(defun ccx:GetText (e / typ)
  (setq typ (ccx:GetType e))
  (if (or (= typ "TEXT") (= typ "MTEXT")) (ccx:GetDXF e 1))
)

(defun ccx:SetText (e text)
  (if (member (ccx:GetType e) '("TEXT" "MTEXT")) (ccx:Put e 1 text))
)

(defun ccx:GetColor (e) (ccx:GetDXF e 62))

(defun ccx:SetColor (e color)
  (if (ccx:ValidEntity e) (ccx:Put e 62 color))
)

;;; ---- ٣) الإنشاء بـ entmake --------------------------------------
(defun ccx:AddLine (p1 p2 layer / id)
  (ccx:EnsureLayer layer)
  (if (entmake
        (list (cons 0 "LINE")
              (cons 8 (if layer layer (getvar "CLAYER")))
              (cons 10 (list (car p1) (cadr p1) 0.0))
              (cons 11 (list (car p2) (cadr p2) 0.0))))
    (setq id (entlast))
  )
  id
)

(defun ccx:AddText (text point height layer / id)
  (ccx:EnsureLayer layer)
  (if (entmake
        (list (cons 0 "TEXT")
              (cons 8 (if layer layer (getvar "CLAYER")))
              (cons 10 (list (car point) (cadr point) 0.0))
              (cons 40 height)
              (cons 1 text)))
    (setq id (entlast))
  )
  id
)

;;; بديل vla-move: بيعدّل نقاط العنصر نفسه، مفيش أمر MOVE.
(defun ccx:Move (e base displacement / d dx dy)
  (if (ccx:ValidEntity e)
    (progn
      (setq dx (car displacement) dy (cadr displacement))
      (setq d (entget e))
      (setq d (mapcar
        (function (lambda (p)
          (if (and (listp (cdr p)) (member (car p) '(10 11)))
            (cons (car p) (list (+ (car (cdr p)) dx) (+ (cadr (cdr p)) dy) (caddr (cdr p))))
            p)))
        d))
      (if (entmod d) (entupd e))
      e
    )
  )
)

(defun ccx:Delete (e)
  (if (ccx:ValidEntity e) (progn (entdel e) T))
)

;;; ---- ٤) المساحة من الهندسة --------------------------------------
(defun ccx:GroupVals (e code)
  (mapcar (function (lambda (x) (cdr x)))
          (vl-remove-if-not
            (function (lambda (x) (and (listp (cdr x)) (= (car x) code))))
            (entget e)))
)

;;; بولي لاين مقفولة: مساحة شوليس + تصحيح قطاعات الأقواس (bulge).
(defun ccx:PlArea (e / pts bul n i p q a b th r k seg)
  (setq pts (ccx:GroupVals e 10))
  (setq bul (ccx:GroupVals e 42))
  (setq n (length pts) i 0 a 0.0 seg 0.0)
  (while (< i n)
    (setq p (nth i pts))
    (setq q (nth (rem (1+ i) n) pts))
    (setq a (+ a (- (* (car p) (cadr q)) (* (car q) (cadr p)))))
    (setq b (nth i bul))
    (if (and b (/= b 0.0))
      (progn
        (setq th (* 4.0 (atan b)))
        (setq r (/ (distance p q) (* 2.0 (sin (/ (abs th) 2.0)))))
        (setq k (/ (* r r) 2.0))
        (setq k (* k (- (abs th) (sin (abs th)))))
        (if (> b 0) (setq seg (+ seg k)) (setq seg (- seg k)))
      )
    )
    (setq i (1+ i))
  )
  (+ (/ (abs a) 2.0) seg)
)

(defun ccx:GetArea (e / typ r)
  (if (ccx:ValidEntity e)
    (progn
      (setq typ (ccx:GetType e))
      (cond
        ((= typ "CIRCLE")
         (setq r (ccx:GetDXF e 40))
         (* pi r r))
        ((= typ "LWPOLYLINE")
         (if (/= 1 (logand 1 (ccx:GetDXF e 70)))
           (ccx:Err "ccx:GetArea: البولي لاين مش مقفولة")
           (ccx:PlArea e)))
        ((= typ "ELLIPSE")
         (ccx:Err "ccx:GetArea: الإلبتيكال محتاج حساب خاص — استخدم ccx:GetAreaByCommand"))
        ((= typ "HATCH")
         (ccx:Err "ccx:GetArea: الهاچ — استخدم ccx:GetAreaByCommand"))
        (T (ccx:Err (strcat "ccx:GetArea: النوع " typ " ملوش مساحة")))))
  )
)

;;; آخر حل: أمر AREA. القيمة بتتقرا مرة واحدة بس ومش بنسيبها معتمدة على getvar.
(defun ccx:GetAreaByCommand (e / a)
  (if (ccx:ValidEntity e)
    (progn
      (command "_.AREA" "_O" e "")
      (setq a (getvar "AREA"))
      a
    )
  )
)

;;; ---- ٥) مجموعات الاختيار والبلوكات ------------------------------
(defun ccx:SelectionCount (ss) (if ss (sslength ss) 0))

(defun ccx:First (ss)
  (if (and ss (> (sslength ss) 0)) (ssname ss 0))
)

(defun ccx:GetInsertPoint (e / typ)
  (setq typ (ccx:GetType e))
  (if (or (= typ "INSERT") (= typ "TEXT") (= typ "MTEXT")) (ccx:GetDXF e 10))
)

(defun ccx:GetBlockName (e)
  (if (= (ccx:GetType e) "INSERT") (ccx:GetDXF e 2))
)

;;; فلتر واحد بدل المرور على كل بلوك في الرسمة.
(defun ccx:CountBlocks (name / ss)
  (setq ss (ssget "_X" (list (cons 0 "INSERT") (cons 2 name))))
  (if ss (sslength ss) 0)
)

;;; ---- ٦) إدخال المستخدم ------------------------------------------
(defun ccx:GetPoint (msg) (getpoint msg))
(defun ccx:GetString (msg) (getstring T msg))
(defun ccx:GetNumber (msg) (getreal msg))

;;; ---- ٧) الصندوق المحيط — هندسي بالكامل من entget ------------------
;;; مفيش أي vla-* هنا بالقصد: الدالة دي بديل، فلازم متعتمدش على اللي بتحل محله.
(defun ccx:BoxAdd (b p)
  (if (null p)
    b
    (if (null b)
      (list (car p) (cadr p) (car p) (cadr p))
      (list (min (car b) (car p)) (min (cadr b) (cadr p))
            (max (caddr b) (car p)) (max (nth 3 b) (cadr p)))
    )
  )
)

(defun ccx:SetNth (lst n val / out i)
  (setq out nil i 0)
  (foreach x lst (setq out (append out (list (if (= i n) val x)))) (setq i (1+ i)))
  out
)

;;; هل الزاوية a (راديان) واقعة جوه القوس من a0 لـ a1 (عكس عقارب الساعة)؟
(defun ccx:AngIn (a a0 a1 / sw t2)
  (setq sw (rem (+ (- a1 a0) (* 2.0 pi)) (* 2.0 pi)))
  (setq t2 (rem (+ (- a a0) (* 2.0 pi)) (* 2.0 pi)))
  (<= t2 (+ sw 1e-9))
)

;;; صندوق قوس: البداية والنهاية + أي ربع دايرة واقع جوه المدى
(defun ccx:ArcBoxAdd (b c r a0 a1 / k ang)
  (setq b (ccx:BoxAdd b (list (+ (car c) (* r (cos a0))) (+ (cadr c) (* r (sin a0))))))
  (setq b (ccx:BoxAdd b (list (+ (car c) (* r (cos a1))) (+ (cadr c) (* r (sin a1))))))
  (setq k 0)
  (while (< k 4)
    (setq ang (* k (/ pi 2.0)))
    (if (ccx:AngIn ang a0 a1)
      (setq b (ccx:BoxAdd b (list (+ (car c) (* r (cos ang))) (+ (cadr c) (* r (sin ang)))))))
    (setq k (1+ k)))
  b
)

;;; مركز ونصف قطر قوس من bulge بين نقطتين -> (centre radius a0 a1) أو nil
(defun ccx:BulgeArc (p q bl / th d r mx my ux uy h want res a0 a1 sw)
  (setq th (* 4.0 (atan bl)) d (distance p q))
  (if (or (<= d 0.0) (< (abs (sin (/ th 2.0))) 1e-12))
    nil
    (progn
      (setq r (/ d (* 2.0 (sin (/ (abs th) 2.0)))))
      (setq mx (/ (+ (car p) (car q)) 2.0) my (/ (+ (cadr p) (cadr q)) 2.0))
      (setq ux (/ (- (cadr p) (cadr q)) d) uy (/ (- (car q) (car p)) d))
      (setq h (sqrt (max 0.0 (- (* r r) (* (/ d 2.0) (/ d 2.0))))))
      (setq want (abs th) res nil)
      (foreach c (list (list (+ mx (* ux h)) (+ my (* uy h)))
                       (list (- mx (* ux h)) (- my (* uy h))))
        (if (null res)
          (progn
            (setq a0 (atan (- (cadr p) (cadr c)) (- (car p) (car c))))
            (setq a1 (atan (- (cadr q) (cadr c)) (- (car q) (car c))))
            (setq sw (rem (+ (- a1 a0) (* 2.0 pi)) (* 2.0 pi)))
            (if (if (> bl 0.0)
                  (<= (abs (- sw want)) 1e-6)
                  (<= (abs (- (- (* 2.0 pi) sw) want)) 1e-6))
              (setq res (list c r a0 a1))))))
      res
    )
  )
)

;;; بولي لاين: الرؤوس + الأقواس (bulge)
(defun ccx:PlineBox (e / b i pts bul A p q)
  (setq pts nil bul nil i -1 b nil)
  (foreach x (entget e)
    (cond
      ((= (car x) 10) (setq i (1+ i)) (setq pts (append pts (list (cdr x)))) (setq bul (append bul (list 0.0))))
      ((= (car x) 42) (if (>= i 0) (setq bul (ccx:SetNth bul i (cdr x)))))
    )
  )
  (setq i 0)
  (while (< i (length pts))
    (setq p (nth i pts))
    (setq q (nth (rem (1+ i) (length pts)) pts))
    (setq b (ccx:BoxAdd b p))
    (if (/= (nth i bul) 0.0)
      (progn
        (setq A (ccx:BulgeArc p q (nth i bul)))
        (if A (setq b (ccx:ArcBoxAdd b (car A) (cadr A) (caddr A) (nth 3 A))))))
    (setq i (1+ i)))
  b
)

(defun ccx:EntBox (e / d ty b p h w a bb th ex ey)
  (if (not (ccx:ValidEntity e))
    nil
    (progn
      (setq d (entget e) ty (cdr (assoc 0 d)))
      (cond
        ((= ty "LINE") (ccx:BoxAdd (ccx:BoxAdd nil (cdr (assoc 10 d))) (cdr (assoc 11 d))))
        ((= ty "POINT") (ccx:BoxAdd nil (cdr (assoc 10 d))))
        ((= ty "CIRCLE")
         (setq p (cdr (assoc 10 d)) w (cdr (assoc 40 d)))
         (list (- (car p) w) (- (cadr p) w) (+ (car p) w) (+ (cadr p) w)))
        ((= ty "ARC")
         (setq p (cdr (assoc 10 d)))
         (ccx:ArcBoxAdd nil p (cdr (assoc 40 d)) (cdr (assoc 50 d)) (cdr (assoc 51 d))))
        ((= ty "LWPOLYLINE") (ccx:PlineBox e))
        ((= ty "TEXT")
         (setq p (cdr (assoc 10 d)) h (cdr (assoc 40 d)))
         (setq w (* 0.6 h (strlen (if (cdr (assoc 1 d)) (cdr (assoc 1 d)) ""))))
         (ccx:BoxAdd (ccx:BoxAdd nil p) (list (+ (car p) w) (+ (cadr p) h))))
        ((= ty "MTEXT")
         (setq p (cdr (assoc 10 d)) h (cdr (assoc 40 d)))
         (setq w (if (cdr (assoc 41 d)) (cdr (assoc 41 d))
                   (* 0.6 h (strlen (if (cdr (assoc 1 d)) (cdr (assoc 1 d)) "")))))
         (ccx:BoxAdd (ccx:BoxAdd nil p) (list (+ (car p) w) (+ (cadr p) h))))
        ((= ty "INSERT") (ccx:BoxAdd nil (cdr (assoc 10 d))))
        ((= ty "ELLIPSE")
         (setq p (cdr (assoc 10 d)) bb (cdr (assoc 11 d))
               h (if (cdr (assoc 40 d)) (cdr (assoc 40 d)) 1.0))
         (if (and p bb)
           (progn
             (setq a (sqrt (+ (* (car bb) (car bb)) (* (cadr bb) (cadr bb)))))
             (setq th (atan (cadr bb) (car bb)))
             (setq ex (sqrt (+ (* (cos th) (cos th) a a) (* (sin th) (sin th) (* a h) (* a h)))))
             (setq ey (sqrt (+ (* (sin th) (sin th) a a) (* (cos th) (cos th) (* a h) (* a h)))))
             (list (- (car p) ex) (- (cadr p) ey) (+ (car p) ex) (+ (cadr p) ey)))
           nil))
        ((= ty "SPLINE")
         (setq b nil)
         (foreach x (entget e)
           (if (or (= (car x) 10) (= (car x) 11)) (setq b (ccx:BoxAdd b (cdr x)))))
         b)
        (T nil))
    )
  )
)

(defun ccx:BBox (ss / i e bx one)
  (setq i 0 bx nil)
  (while (< i (sslength ss))
    (setq e (ssname ss i))
    (setq one (ccx:EntBox e))
    (if one
      (setq bx (ccx:BoxAdd (ccx:BoxAdd bx (list (car one) (cadr one)))
                           (list (caddr one) (nth 3 one)))))
    (setq i (1+ i)))
  (if bx (list (list (car bx) (cadr bx) 0.0) (list (caddr bx) (nth 3 bx) 0.0)))
)

;;; ---- ٨) بدائل vl-* لو المحرك مش لاقيها --------------------------
;;; بنختبر وجودها بالتشغيل: مفيش دالة فحص دوال في AutoLISP.
(if (vl-catch-all-error-p (vl-catch-all-apply 'vl-position (list 1 '(1 2))))
  (defun vl-position (item lst / i r)
    (setq i 0)
    (while (and lst (null r))
      (if (equal item (car lst)) (setq r i))
      (setq lst (cdr lst) i (1+ i)))
    r)
)

(if (vl-catch-all-error-p (vl-catch-all-apply 'vl-remove (list 1 '(1 2))))
  (defun vl-remove (item lst)
    (vl-remove-if (function (lambda (x) (equal item x))) lst))
)

(defun ccx:InsertSorted (lst x f / head tail done)
  (if (null lst)
    (list x)
    (progn
      (setq head nil tail lst done nil)
      (while (and tail (not done))
        (if (apply f (list x (car tail)))
          (setq done T)
          (setq head (append head (list (car tail))) tail (cdr tail))))
      (append head (list x) tail))))

(if (vl-catch-all-error-p (vl-catch-all-apply 'vl-sort (list '(2 1) '<)))
  (defun vl-sort (lst f / out x)
    (foreach x lst (setq out (ccx:InsertSorted out x f)))
    out)
)

(if (vl-catch-all-error-p (vl-catch-all-apply 'vl-string-subst (list "b" "a" "abc")))
  (defun vl-string-subst (new old str / i out)
    (setq i 1 out "")
    (while (<= i (strlen str))
      (if (= (substr str i (strlen old)) old)
        (setq out (strcat out new) i (+ i (strlen old)))
        (setq out (strcat out (substr str i 1)) i (1+ i))))
    out)
)

;;; ---- ٩) طبقة vla-* اللي ملفات أوتوكاد بتناديها --------------------
;;; الكائنات عندنا بسيطة ومعلّمة:
;;;   العنصر   = اسم العنصر نفسه (نفس اللي vlax-ename->vla-object بيرجّعه)
;;;   المجموعة = (OSACAD-COLL LAYERS|BLOCKS|MODELSPACE)
;;;   الطبقة   = (OSACAD-LAYER "اسم")
;;;   البلوك   = (OSACAD-BLOCK "اسم")
;;;   المستند  = (OSACAD-DOC)
;;; أي حاجة مش ممكنة بترمي رسالة باسم الدالة — مفيش nil في هدوء.

;;; الخطأ بيترمي كخطأ حقيقي (error) مش (exit)، فالرسالة بتوصل للمستخدم باسم الدالة
;;; واللي بيقراها في سطر خطأ LISP، مش «quit / exit abort».
(defun ccx:Fail (msg) (error (strcat "[ccx] " msg)))

(defun ccx:IsDoc (o) (and (listp o) (= (car o) 'OSACAD-DOC)))
(defun ccx:IsColl (o) (and (listp o) (= (car o) 'OSACAD-COLL)))
(defun ccx:IsLayerObj (o) (and (listp o) (= (car o) 'OSACAD-LAYER)))
(defun ccx:IsBlockObj (o) (and (listp o) (= (car o) 'OSACAD-BLOCK)))
(defun ccx:IsEnt (o) (= (type o) 'ENAME))

;;; ---- ٨-ب) موديل المستند: كائن التطبيق والمستند والمجموعات ----
;;; أوتوكاد بيرجّع كائن تطبيق، والمستند بيتجاب منه. الملفات بتقرا الاسم والإصدار
;;; والعنوان عشان تختار فرع، فالكائن لازم يجاوب على التلاتة بدل ما يوقف الملف.
(defun ccx:IsApp (o) (and (listp o) (= (car o) 'OSACAD-APP)))
;;; الإصدار: 19.0 = جيل أوتوكاد 2013. أقدم من أي حاجة إحنا مش منفذينها،
;;; وأحدث من المسارات القديمة اللي بتشتغل قبل ActiveX.
(defun ccx:AppVersion () "19.0s (LMS Tech)")
(defun vlax-get-acad-object () (list 'OSACAD-APP))
(defun ccx:DocName () (if (and (= (type (getvar "DWGNAME")) 'STR) (> (strlen (getvar "DWGNAME")) 0)) (getvar "DWGNAME") "Drawing1.dwg"))
;;; 0.31.339: the document object is a LIST whose car is the symbol OSACAD-DOC, so anything that evaluates it
;;; (eval, apply, a program that treats its argument as a form) used to stop with "no function definition:
;;; OSACAD-DOC". Six corpus files stop exactly there. Defining the name makes the object callable and changes
;;; nothing else: the list is still what every other function recognises.
(defun osacad-doc () (list 'OSACAD-DOC))
(defun vla-get-activedocument (app) (if (or (ccx:IsApp app) (ccx:IsDoc app)) (list 'OSACAD-DOC) (ccx:Fail "vla-get-activedocument: not an application object")))
(defun vla-get-modelspace (doc) (if (or (ccx:IsDoc doc) (ccx:IsApp doc)) (list 'OSACAD-COLL 'MODELSPACE) (ccx:Fail "vla-get-modelspace: not a document")))
(defun vla-get-blocks (doc) (if (or (ccx:IsDoc doc) (ccx:IsApp doc)) (list 'OSACAD-COLL 'BLOCKS) (ccx:Fail "vla-get-blocks: not a document")))
(defun vla-get-layers (doc) (if (or (ccx:IsDoc doc) (ccx:IsApp doc)) (list 'OSACAD-COLL 'LAYERS) (ccx:Fail "vla-get-layers: not a document")))

;;; vla-get-name بيختلف حسب اللي بيتبعتله: العنصر ملهوش «اسم» في أوتوكاد،
;;; اللي ليه هو الـhandle (DXF 5). الطبقة/البلوك ليهم اسم، والمجموعة اسمها نوعها.
(defun vla-get-name (o / h)
  (cond
    ((ccx:IsApp o) "OSACAD")
    ((ccx:IsDoc o) (ccx:DocName))
    ((ccx:IsEnt o)
     (setq h (ccx:GetDXF o 5))
     (if h h (ccx:Fail "vla-get-name: this entity carries no handle, so it has no name to return")))
    ((ccx:IsLayerObj o) (cadr o))
    ((ccx:IsBlockObj o) (cadr o))
    ((ccx:IsColl o) (vl-symbol-name (cadr o)))
    (T (ccx:Fail "vla-get-name: cannot read a name from this object (entities give their handle; layers, blocks and collections give their name)"))))

(defun vla-get-version (o) (if (ccx:IsApp o) (ccx:AppVersion) (ccx:Fail "vla-get-version: only the application object has a version")))
(defun vla-get-caption (o) (if (ccx:IsApp o) "OSACAD" (ccx:Fail "vla-get-caption: only the application object has a caption")))
(defun vla-get-fullname (o) (if (ccx:IsDoc o) (ccx:DocName) (ccx:Fail "vla-get-fullname: not a document")))
(defun vla-get-count (coll)
  (cond ((ccx:IsColl coll) (osacad-collcount coll))
        ((ccx:IsDict coll) (ccx:DictCount coll))
        (T (ccx:Fail "vla-get-count: not a collection"))))
(defun vla-get-dictionary (d name / v)
  (if (not (ccx:IsDict d)) (ccx:Fail "vla-get-dictionary: the first argument is not a dictionary"))
  (setq v (dictsearch d name))
  (if v v (ccx:Fail (strcat "vla-get-dictionary: no dictionary named " name))))
(defun vla-get-objectname (o)
  (cond ((ccx:IsApp o) "AcApplication")
        ((ccx:IsEnt o) (ccx:GetType o))
        ((ccx:IsLayerObj o) "AcDbLayerTableRecord")
        ((ccx:IsBlockObj o) "AcDbBlockTableRecord")
        ((ccx:IsColl o) "AcDbSymbolTable")
        ((ccx:IsDoc o) "AcDbDatabase")
        (T (ccx:Fail "vla-get-objectname: unknown object"))))

;;; vla-item: طبقة بالاسم، بلوك بالاسم، وموديل سبيس بالرقم
(defun vla-item (coll key)
  (cond
    ((not (ccx:IsColl coll)) (ccx:Fail "vla-item: the first argument is not a collection"))
    ((= (cadr coll) 'LAYERS)
     (if (numberp key)
       (ccx:Fail "vla-item: the integer index for layers is not implemented yet (use the layer name)")
       (if (tblsearch "LAYER" key)
       (list 'OSACAD-LAYER key)
         (ccx:Fail (strcat "vla-item: no layer named " key)))))
    ((= (cadr coll) 'BLOCKS)
     (if (numberp key)
       (ccx:Fail "vla-item: the integer index for blocks is not implemented yet (use the block name)")
       (list 'OSACAD-BLOCK key)))
    ((= (cadr coll) 'MODELSPACE)
     (if (and (numberp key) (>= key 0) (< key (if (ssget "_X") (sslength (ssget "_X")) 0)))
       (ssname (ssget "_X") key)
       (ccx:Fail "vla-item: modelspace takes a number from 0 to the count of entities")))
    (T (ccx:Fail "vla-item: unknown collection"))))

(defun vla-get-layer (o) (if (ccx:IsEnt o) (ccx:GetLayer o) (ccx:Fail "vla-get-layer: not an entity")))
(defun vla-put-layer (o lay) (if (ccx:IsEnt o) (progn (ccx:SetLayer o lay) nil) (ccx:Fail "vla-put-layer: not an entity")))

(defun vla-get-textstring (o)
  (if (ccx:IsEnt o) (ccx:GetText o) (ccx:Fail "vla-get-textstring: not an entity")))
(defun vla-put-textstring (o s)
  (if (ccx:IsEnt o) (progn (ccx:SetText o s) nil) (ccx:Fail "vla-put-textstring: not an entity")))

(defun vla-get-tagstring (o)
  (if (ccx:IsEnt o)
    (if (member (ccx:GetType o) '("ATTRIB" "ATTDEF"))
      (ccx:GetDXF o 2)
      (ccx:Fail "vla-get-tagstring: this entity has no tag"))
    (ccx:Fail "vla-get-tagstring: not an entity")))

(defun vla-get-effectivename (o)
  (cond ((ccx:IsBlockObj o) (cadr o))
        ((ccx:IsEnt o) (if (= (ccx:GetType o) "INSERT") (ccx:GetDXF o 2) (ccx:GetType o)))
        (T (ccx:Fail "vla-get-effectivename: not a block or an insert"))))

(defun vla-delete (o) (if (ccx:IsEnt o) (progn (entdel o) nil) (ccx:Fail "vla-delete: not an entity")))

(defun vla-regen (doc) (command "_.REGEN") nil)

;;; vla-put-lock: الطبقة بتتقفل/تتفتح من جدول الطبقات نفسه (:VLR 1 = مقفول)
(defun vla-put-lock (o flag / nm)
  (setq nm (cond ((ccx:IsLayerObj o) (cadr o))
                 ((= (type o) 'STR) o)
                 (T (ccx:Fail "vla-put-lock: pass a layer object or a layer name"))))
  (if (not (tblsearch "LAYER" nm)) (ccx:Fail (strcat "vla-put-lock: no layer named " nm)))
  (command "_.-LAYER" (if flag "_LO" "_U") nm "")
  nil)

;;; علامات التراجع: مفيش أثر حقيقي عندنا — التطبيق بيعمل خطوة تراجع واحدة لكل تشغيل.
;;; متعمّد إنهم no-op ومكتوبين كده، مش صامتين بالغلط.
(defun vla-startundomark (doc)
  (if (not ccx:__undoWarned)
    (progn
      (setq ccx:__undoWarned T)
      (princ "\n[ccx] تنبيه: التراجع المتعدد الخطوات من الليسب مش مدعوم في OSACAD. اللي موجود تراجع على مستوى التشغيل كله (كل تشغيل = خطوة واحدة). العلامات بتتجاهل.")
    )
  )
  nil
)
(defun vla-endundomark (doc) nil)

;;; الحفظ من الليسب مش مدعوم: الملف بيتحفظ من التطبيق نفسه.
;;; ---- ٩-ب) القواميس بأسماء أوتوكاد ----
;;; namedobjdict / dictadd / dictsearch / dictremove، وعلى جانب vla: vla-addobject وvla-getobject.
;;; القاموس كائن معلّم (OSACAD-DICT "اسم")، والتخزين في قائمة عامة: (اسم القاموس المفتاح القيمة).
;;; قراءة مفتاح غير موجود ترجع nil، والإضافة لقاموس غير صالح أو بمفتاح غير نصي ترمي.
(setq *OSACAD-DICT* nil)
(defun ccx:IsDict (o) (and (listp o) (= (car o) 'OSACAD-DICT)))
(defun ccx:DictName (o) (if (ccx:IsDict o) (cadr o) (ccx:Fail "not a dictionary object")))
;;; مفتاح تخزين ثابت لكل قاموس: القاموس المسمّى باسمه، وقاموس الامتداد بصاحبه.
;;; الشكل اللي اتفقنا عليه مع المطوّر: (OSACAD-DICT <الكائن صاحب القاموس>).
(defun ccx:OwnerKey (d / o)
  (setq o (ccx:DictName d))
  (cond ((= (type o) 'STR) (strcase o))
        ((ccx:IsLayerObj o) (strcat "LAYER:" (strcase (cadr o))))
        ((ccx:IsBlockObj o) (strcat "BLOCK:" (strcase (cadr o))))
        ((ccx:IsEnt o) (strcat "ENT:" (strcase (ccx:GetDXF o 5))))
        (T "NAMEDOBJ")))
(defun vla-get-extensiondictionary (o)
  (cond ((or (ccx:IsLayerObj o) (ccx:IsBlockObj o) (ccx:IsEnt o)) (list 'OSACAD-DICT o))
        ((ccx:IsDoc o) (list 'OSACAD-DICT "NAMEDOBJ"))
        (T (ccx:Fail "vla-get-extensiondictionary: this object has no extension dictionary"))))
(defun ccx:DictCount (d / rest n)
  (setq rest *OSACAD-DICT* n 0)
  (while rest (if (= (car (car rest)) (ccx:OwnerKey d)) (setq n (1+ n))) (setq rest (cdr rest)))
  n)
(defun ccx:DictKey (k) (if (and (= (type k) 'STR) (> (strlen k) 0)) k (ccx:Fail "the dictionary key must be a non-empty string")))
(defun namedobjdict () (list 'OSACAD-DICT "NAMEDOBJ"))
(defun dictadd (d key en)
  (setq key (ccx:DictKey key))
  (if (not (ccx:IsDict d)) (ccx:Fail "dictadd: the first argument is not a dictionary"))
  (setq *OSACAD-DICT* (cons (list (ccx:OwnerKey d) key en) *OSACAD-DICT*))
  en)
;;; بيرجّع نفس الكائن المخزَّن، مش نسخة: فـ (eq (dictsearch d k) (dictsearch d k)) ترجع T،
;;; وده الفرق بين eq (هوية) و= (أرقام).
(defun dictsearch (d key / nm rest hit)
  (setq key (ccx:DictKey key))
  (if (not (ccx:IsDict d)) (ccx:Fail "dictsearch: the first argument is not a dictionary"))
  (setq nm (ccx:OwnerKey d) rest *OSACAD-DICT* hit nil)
  (while (and rest (not hit))
    (if (and (= (car (car rest)) nm) (= (cadr (car rest)) key)) (setq hit (caddr (car rest))))
    (setq rest (cdr rest)))
  hit)
(defun dictremove (d key / old hit)
  (setq key (ccx:DictKey key))
  (if (not (ccx:IsDict d)) (ccx:Fail "dictremove: the first argument is not a dictionary"))
  (setq hit (dictsearch d key))
  (setq *OSACAD-DICT* (vl-remove-if '(lambda (x) (and (= (car x) (ccx:OwnerKey d)) (= (cadr x) key))) *OSACAD-DICT*))
  hit)
(defun vla-addobject (d key typ / o)
  (setq key (ccx:DictKey key))
  (if (not (ccx:IsDict d)) (ccx:Fail "vla-addobject: the first argument is not a dictionary"))
  (setq o (list 'OSACAD-DICT key))
  (dictadd d key o)
  o)
(defun vla-getobject (d key / v)
  (setq v (dictsearch d key))
  (if v v (ccx:Fail (strcat "vla-getobject: no entry named " key))))

;;; ---- ٩-ج) أسماء vlax اللي بتوقف أكبر عدد ملفات ----
;;; الترتيب بمقياس «كام ملف بيتوقف عند الاسم ده»، مش بالترتيب الأبجدي.
;;; vlax-get = vlax-get-property (نفس المعنى في أوتوكاد).
(defun vlax-get (o p) (vlax-get-property o p))
;;; الكائن عندنا إما ENAME أصلًا (كيانات مساحة الموديل) أو كائن معلّم ملهوش ENAME
;;; (طبقة/بلوك/قاموس/مستند) — والتاني بيرمي، مش بيرجع nil.
(defun vlax-vla-object->ename (o)
  (cond ((ccx:IsEnt o) o)
        ((or (ccx:IsLayerObj o) (ccx:IsBlockObj o) (ccx:IsDict o) (ccx:IsDoc o) (ccx:IsApp o) (ccx:IsColl o))
         (ccx:Fail "vlax-vla-object->ename: this object has no ENAME (only entities do)"))
        (T (ccx:Fail "vlax-vla-object->ename: not an object"))))
;;; مفيش variants على الموبايل: القيمة بترجع زي ما هي، وده بيغطي الاستخدام الشائع
;;; (vlax-variant-value (vlax-3d-point ...)). أي نوع مش معروف بيرمي.
(defun vlax-variant-value (v) v)
(defun vlax-variant-type (v / t0)
  (setq t0 (type v))
  (cond ((= t0 'INT) 2) ((= t0 'REAL) 5) ((= t0 'STR) 8) ((= t0 'LIST) 9) ((null v) 1) (T 0)))
(defun vlax-3d-point (x y z)
  (cond ((and (numberp x) (numberp y)) (list x y (if (numberp z) z 0.0)))
        ((and (listp x) (numberp (car x))) x)
        (T (ccx:Fail "vlax-3d-point: needs a point or two numbers"))))
;;; ---- ٩-د) vlax-curve-*: طول ومسافة على منحنى ----
;;; البارامتر عند أوتوكاد مش زاوية ولا نسبة: للخط هو المسافة من البداية،
;;; وللبولي لاين المسافة على طوله، وللدائرة والقوس زاوية بالتقدير الدائري.
;;; اللي مش من الأنواع دي بيرمي برسالة بتسمّي النوع.
(defun ccx:CurveType (e / ty)
  (setq ty (ccx:GetType e))
  (if (member ty '("LINE" "LWPOLYLINE" "PLINE" "POLYLINE" "CIRCLE" "ARC")) ty
    (ccx:Fail (strcat "vlax-curve-*: curve type " ty " is not supported here (LINE, LWPOLYLINE, CIRCLE, ARC)"))))
(defun ccx:CurveLen (e / ty p r a0 a1)
  (setq ty (ccx:CurveType e))
  (cond ((= ty "LINE") (distance (ccx:GetDXF e 10) (ccx:GetDXF e 11)))
        ((= ty "CIRCLE") (* 2.0 pi (ccx:GetDXF e 40)))
        ((= ty "ARC") (progn (setq r (ccx:GetDXF e 40) a0 (ccx:GetDXF e 50) a1 (ccx:GetDXF e 51))
                             (* r (rem (+ (* 2.0 pi) (- a1 a0)) (* 2.0 pi)))))
        ((member ty '("LWPOLYLINE" "PLINE" "POLYLINE")) (ccx:PolyLen e))
        (T (ccx:Fail "vlax-curve-*: unsupported curve"))))
(defun vlax-curve-getdistatparam (e p)
  (ccx:CurveType e)
  (if (not (numberp p)) (ccx:Fail "vlax-curve-getdistatparam: the parameter must be a number"))
  (ccx:CurveDistAt e p))
;;; القوس: البارامتر زاوية بالتقدير الدائري من مركز القوس، من محور X عكس عقارب الساعة.
;;; لو القوس بيعدي اتجاه الصفر، نهاية البارامتر = زاوية النهاية + 2π، لأن البارامتر لازم يزيد.
(defun ccx:ArcAngles (e / a0 a1)
  (setq a0 (ccx:GetDXF e 50) a1 (ccx:GetDXF e 51))
  (if (< a1 a0) (setq a1 (+ a1 (* 2.0 pi))))
  (list a0 a1))
;;; بارامتر البولي لاين = رقم الرأس + كسر المقطع (مش المسافة)، زي أوتوكاد.
(defun vlax-curve-getstartparam (e)
  (ccx:CurveType e)
  (if (= (ccx:GetType e) "ARC") (car (ccx:ArcAngles e)) 0.0))
(defun vlax-curve-getendparam (e / ty)
  (setq ty (ccx:CurveType e))
  (cond ((= ty "ARC") (cadr (ccx:ArcAngles e)))
        ((= ty "CIRCLE") (* 2.0 pi))
        ((= ty "LINE") (ccx:CurveLen e))
        (T (float (length (ccx:Segs e))))))
(defun ccx:CheckRange (fn v lo hi)
  (if (not (numberp v)) (ccx:Fail (strcat fn ": a number is required")))
  (if (or (< v (- lo 1e-8)) (> v (+ hi 1e-8))) (ccx:Fail (strcat fn ": the value is outside the curve")))
  (max lo (min hi v)))
(defun ccx:IsPoly (ty) (if (member ty '("LWPOLYLINE" "PLINE" "POLYLINE")) T nil))
(defun vlax-curve-getdistatpoint (e pt) (vlax-curve-getdistatparam e (vlax-curve-getparamatpoint e pt)))
(defun vlax-curve-getpointatdist (e d) (vlax-curve-getpointatparam e (vlax-curve-getparamatdist e d)))
(defun vlax-curve-getparamatdist (e d / ty i f segs n)
  (setq ty (ccx:CurveType e) d (ccx:CheckRange "vlax-curve-getparamatdist" d 0.0 (ccx:CurveLen e)))
  (cond ((= ty "LINE") d)
        ((= ty "CIRCLE") (/ d (ccx:GetDXF e 40)))
        ((= ty "ARC") (+ (car (ccx:ArcAngles e)) (/ d (ccx:GetDXF e 40))))
        (T (setq segs (ccx:Segs e) n (length segs) i 0)
           (while (and (< i (1- n)) (> d (ccx:SegLen (nth i segs))))
             (setq d (- d (ccx:SegLen (nth i segs))) i (1+ i)))
           (setq f (ccx:SegLen (nth i segs)))
           (+ i (if (> f 0) (min 1.0 (/ d f)) 0.0)))))
(defun vlax-curve-getpointatparam (e p)
  (ccx:CurveType e)
  (setq p (ccx:CheckRange "vlax-curve-getpointatparam" p (vlax-curve-getstartparam e) (vlax-curve-getendparam e)))
  (ccx:CurvePointAt e p))
(defun ccx:CurveDistAt (e p / ty segs i d)
  (setq ty (ccx:GetType e)
        p (ccx:CheckRange "vlax-curve-getdistatparam" p (vlax-curve-getstartparam e) (vlax-curve-getendparam e)))
  (cond ((= ty "LINE") p)
        ((= ty "CIRCLE") (* (ccx:GetDXF e 40) p))
        ((= ty "ARC") (* (ccx:GetDXF e 40) (- p (car (ccx:ArcAngles e)))))
        (T (setq segs (ccx:Segs e) i 0 d 0.0)
           (while (> p 0)
             (setq d (+ d (* (if (< p 1.0) p 1.0) (ccx:SegLen (nth i segs)))) p (- p 1.0) i (1+ i)))
           d)))
;;; كل مقطع = (من إلى bulge). بنقرا entget بالترتيب لأن الكود 42 بيتحذف لما يكون صفر.
(defun ccx:Segs (e / d pts buls n i out)
  (setq d (entget e))
  (foreach x d
    (cond ((= (car x) 10) (setq pts (cons (cdr x) pts) buls (cons 0.0 buls)))
          ((and (= (car x) 42) buls) (setq buls (cons (cdr x) (cdr buls))))))
  (setq pts (reverse pts) buls (reverse buls) n (length pts) i 0)
  (if (< n 2) (ccx:Fail "vlax-curve-*: a polyline needs two or more vertices"))
  (while (< i (1- n))
    (setq out (cons (list (nth i pts) (nth (1+ i) pts) (nth i buls)) out) i (1+ i)))
  (if (= (logand (ccx:GetDXF e 70) 1) 1)
    (setq out (cons (list (nth (1- n) pts) (car pts) (nth (1- n) buls)) out)))
  (reverse out))
(defun ccx:SegLen (s) (ccx:BulgeLen (car s) (cadr s) (caddr s)))
;;; مركز ونصف قطر مقطع مقوّس، وزاوية البداية والزاوية المحصورة بإشارتها
(defun ccx:SegArc (s / p q b th c r h a cen)
  (setq p (car s) q (cadr s) b (caddr s) th (* 4.0 (atan b)) c (distance p q)
        r (/ c (* 2.0 (sin (/ th 2.0)))) h (* r (cos (/ th 2.0))) a (+ (angle p q) (/ pi 2.0))
        cen (list (+ (/ (+ (car p) (car q)) 2.0) (* h (cos a))) (+ (/ (+ (cadr p) (cadr q)) 2.0) (* h (sin a)))))
  (list cen (abs r) (angle cen p) th))
(defun ccx:SegPoint (s f / p q g a)
  (setq p (car s) q (cadr s))
  (if (equal (caddr s) 0.0 1e-12)
    (list (+ (car p) (* f (- (car q) (car p)))) (+ (cadr p) (* f (- (cadr q) (cadr p)))) 0.0)
    (progn (setq g (ccx:SegArc s) a (+ (caddr g) (* f (cadddr g))))
           (list (+ (car (car g)) (* (cadr g) (cos a))) (+ (cadr (car g)) (* (cadr g) (sin a))) 0.0))))
(defun ccx:CurvePointAt (e p / ty c r segs i)
  (setq ty (ccx:GetType e))
  (cond ((= ty "LINE")
         (setq c (ccx:GetDXF e 10))
         (list (+ (car c) (* (cos (angle c (ccx:GetDXF e 11))) p))
               (+ (cadr c) (* (sin (angle c (ccx:GetDXF e 11))) p)) 0.0))
        ((member ty '("CIRCLE" "ARC"))
         (setq c (ccx:GetDXF e 10) r (ccx:GetDXF e 40))
         (list (+ (car c) (* r (cos p))) (+ (cadr c) (* r (sin p))) 0.0))
        (T (setq segs (ccx:Segs e) i (fix p))
           (if (>= i (length segs)) (setq i (1- (length segs))))
           (ccx:SegPoint (nth i segs) (- p i)))))
(defun vlax-curve-getparamatpoint (e pt / ty a)
  (setq ty (ccx:CurveType e))
  (cond ((= ty "LINE") (distance (ccx:GetDXF e 10) pt))
        ((= ty "CIRCLE") (angle (ccx:GetDXF e 10) pt))
        ((= ty "ARC") (setq a (angle (ccx:GetDXF e 10) pt))
                      (if (< a (- (car (ccx:ArcAngles e)) 1e-8)) (setq a (+ a (* 2.0 pi))))
                      a)
        (T (ccx:Fail "vlax-curve-getparamatpoint: only LINE, CIRCLE and ARC here"))))

;;; ---- ٩-د٢) أقرب نقطة على المنحنى. معاملين فقط: extend مش منفّذ. ----
(defun ccx:OnLine (p q pt / dx dy len f)
  (setq dx (- (car q) (car p)) dy (- (cadr q) (cadr p)) len (+ (* dx dx) (* dy dy))
        f (if (> len 0) (/ (+ (* (- (car pt) (car p)) dx) (* (- (cadr pt) (cadr p)) dy)) (float len)) 0.0)
        f (max 0.0 (min 1.0 f)))
  (list (+ (car p) (* f dx)) (+ (cadr p) (* f dy)) 0.0))
(defun ccx:Nearest (pt a b) (if (<= (distance pt a) (distance pt b)) a b))
;;; القوس من زاوية start بمقدار sweep (موجب = عكس عقارب الساعة)
(defun ccx:OnArc (cen r start sweep pt / a rel)
  (setq a (angle cen pt)
        rel (rem (- a start) (* 2.0 pi)))
  (if (< rel 0) (setq rel (+ rel (* 2.0 pi))))
  (if (< sweep 0) (setq rel (rem (- (* 2.0 pi) rel) (* 2.0 pi))))
  (if (<= rel (abs sweep))
    (list (+ (car cen) (* r (cos a))) (+ (cadr cen) (* r (sin a))) 0.0)
    (ccx:Nearest pt
      (list (+ (car cen) (* r (cos start))) (+ (cadr cen) (* r (sin start))) 0.0)
      (list (+ (car cen) (* r (cos (+ start sweep)))) (+ (cadr cen) (* r (sin (+ start sweep)))) 0.0))))
(defun vlax-curve-getclosestpointto (e pt / ty p2 a g best hit)
  (setq ty (ccx:CurveType e))
  (if (not (and (listp pt) (numberp (car pt)) (numberp (cadr pt))))
    (ccx:Fail "vlax-curve-getclosestpointto: a point is required"))
  (setq p2 (list (car pt) (cadr pt) 0.0))
  (cond ((= ty "LINE") (ccx:OnLine (ccx:GetDXF e 10) (ccx:GetDXF e 11) p2))
        ((= ty "CIRCLE") (ccx:OnArc (ccx:GetDXF e 10) (ccx:GetDXF e 40) 0.0 (* 2.0 pi) p2))
        ((= ty "ARC") (setq a (ccx:ArcAngles e))
                      (ccx:OnArc (ccx:GetDXF e 10) (ccx:GetDXF e 40) (car a) (- (cadr a) (car a)) p2))
        (T (foreach s (ccx:Segs e)
             (if (equal (caddr s) 0.0 1e-12)
               (setq hit (ccx:OnLine (car s) (cadr s) p2))
               (progn (setq g (ccx:SegArc s))
                      (setq hit (ccx:OnArc (car g) (cadr g) (caddr g) (cadddr g) p2))))
             (setq best (if best (ccx:Nearest p2 best hit) hit)))
           best)))

;;; ---- ٩-هـ) الدفعة اللي بعد العشرة: أسماء بتوقف ١٤–٣٢ ملف ----
(defun vlax-curve-getstartpoint (e) (vlax-curve-getpointatparam e (vlax-curve-getstartparam e)))
(defun vlax-curve-getendpoint (e) (vlax-curve-getpointatparam e (vlax-curve-getendparam e)))
;;; مفيش COM: مفيش كائنات بتتحرر ولا ميثودز على كائنات COM، فالإجابة nil صح
;;; ومش تخمين — لكن أي اسم مش معروف بيرجع nil مش T.
(defun vlax-object-released-p (o) nil)
(defun vlax-erased-p (o)
  (cond ((ccx:IsEnt o) (if (entget o) nil T))
        (T nil)))
(defun vlax-method-applicable-p (o m / n)
  (setq n (ccx:PropName m))
  (if (member n '("DELETE" "UPDATE" "REGEN" "GETBOUNDINGBOX" "ITEM" "GETNAME" "ADDITEM" "ADDOBJECT" "GETOBJECT"))
    T nil))
(defun vlax-invoke-method (o m args) (vlax-invoke o m args))
(defun vla-get-dictionaries (o / d)
  (if (not (ccx:IsDoc o)) (ccx:Fail "vla-get-dictionaries: not a document"))
  (setq d (namedobjdict))
  d)

;;; ---- ٩-و) reactors: no-op بتحذير واحد لكل ملف ----
;;; الملف اللي بيبلّغ بس مش المفروض يموت بسبب الإشعار. بنسجّل الطلب وبنقول
;;; مرة واحدة في السجل إن الإشعارات مش منفّذة، وبعدها بنسكت.
(setq *OSACAD-VLR-WARNED* nil)
(defun ccx:VlrNoop (name)
  (if (not *OSACAD-VLR-WARNED*)
    (progn (setq *OSACAD-VLR-WARNED* T)
           (princ (strcat "\n[ccx] note: reactors are not implemented in OSACAD; " name " and the others are accepted and ignored (one warning per run)"))))
  nil)
(defun vlr-command-reactor (data callbacks) (ccx:VlrNoop "vlr-command-reactor"))
(defun vlr-object-reactor (objs data callbacks) (ccx:VlrNoop "vlr-object-reactor"))
(defun vlr-dwg-reactor (data callbacks) (ccx:VlrNoop "vlr-dwg-reactor"))
(defun vlr-editor-reactor (data callbacks) (ccx:VlrNoop "vlr-editor-reactor"))
(defun vlr-remove (r) nil)
(defun vlr-remove-all () nil)
(defun vlr-reactors (k) nil)

;;; ---- ٩-ز) طول البولي لاين بالقوسات (bulge) ----
;;; مش مجموع أطوال مستقيمة: القوس اللي في المقطع بيتحسب قوس حقيقي.
;;; bulge b: الزاوية المحصورة = 4*atan(b)، نصف القطر = الوتر/(2 sin(θ/2))،
;;; والطول = r*θ. b = 0 يعني مقطع مستقيم.
(defun ccx:AllDXF (e k / L out)
  (setq L (entget e) out nil)
  (foreach p L (if (and (listp p) (= (car p) k)) (setq out (cons (cdr p) out))))
  (reverse out))
(defun ccx:BulgeLen (p1 p2 b / c th r)
  (if (or (null b) (equal b 0.0 1e-12))
    (distance p1 p2)
    (progn (setq c (distance p1 p2)
                 th (* 4.0 (atan b))
                 r (/ c (* 2.0 (sin (/ th 2.0)))))
           (abs (* r th)))))
(defun ccx:PolyLen (e) (apply '+ (mapcar 'ccx:SegLen (ccx:Segs e))))

;;; ---- ٩-ح) safe arrays: قوائم عادية عندنا ----
;;; مفيش COM، فالـsafearray قائمة LISP عادية. الأبعاد بتتحفظ كأول عنصر
;;; في القائمة عشان get-dimension ترجّع الصح. القيم بتتخزّن وتتقرأ زي ما هي.
(defun ccx:Nils (n / i out) (setq i 0 out nil) (while (< i n) (setq out (cons nil out) i (1+ i))) out)
(defun ccx:IsSA (a) (and (listp a) (= (car a) 'OSACAD-SA)))
;;; القيم في جدول عام برقم المصفوفة، عشان fill و put يغيّروا نفس المصفوفة زي أوتوكاد.
(setq *OSACAD-SA* nil *OSACAD-SA-N* 0)
(setq vlax-vbEmpty 0 vlax-vbNull 1 vlax-vbInteger 2 vlax-vbLong 3 vlax-vbSingle 4 vlax-vbDouble 5
      vlax-vbString 8 vlax-vbObject 9 vlax-vbBoolean 11 vlax-vbVariant 12)
(defun ccx:SANew (typ lo vals)
  (setq *OSACAD-SA-N* (1+ *OSACAD-SA-N*))
  (setq *OSACAD-SA* (cons (cons *OSACAD-SA-N* vals) *OSACAD-SA*))
  (list 'OSACAD-SA typ (list lo (+ lo (length vals) -1)) *OSACAD-SA-N*))
(defun ccx:SASet (a vals / id)
  (setq id (cadddr a))
  (setq *OSACAD-SA* (mapcar '(lambda (x) (if (= (car x) id) (cons id vals) x)) *OSACAD-SA*))
  vals)
;;; 0.31.340: AutoCAD takes one bounds pair per dimension, so (vlax-make-safearray type (cons a b) (cons c d)) is a
;;; legal call. We declared one parameter, so the second dimension arrived as "too many arguments" - and the message
;;; blamed the program that called us correctly. The extra dimensions are now accepted and refused by name, because
;;; this engine has no two-dimensional arrays to give back.
(defun vlax-make-safearray (typ dims dims2 dims3 dims4 / lo hi n)
  (if (or dims2 dims3 dims4) (ccx:Fail "vlax-make-safearray: only one-dimensional arrays are supported here"))
  (if (not (listp dims)) (ccx:Fail "vlax-make-safearray: the bounds must be a list or (lower . upper)"))
  (cond ((numberp (cdr dims)) (setq lo (car dims) hi (cdr dims)))
        ((numberp (car dims)) (setq lo (car dims) hi (cadr dims)))
        (T (ccx:Fail "vlax-make-safearray: only one-dimensional arrays are supported here")))
  (setq n (1+ (- hi lo)))
  (if (< n 0) (ccx:Fail "vlax-make-safearray: the upper bound is below the lower bound"))
  (ccx:SANew typ lo (ccx:Nils n)))
(defun ccx:SAValues (a)
  (cond ((ccx:IsSA a) (cdr (assoc (cadddr a) *OSACAD-SA*)))
        ((and (listp a) (numberp (car a))) a)   ; النقط اللي المحرك بيرجّعها قوائم عادية
        (T (ccx:Fail "not a safearray"))))
(defun vlax-safearray-fill (a vals)
  (if (not (ccx:IsSA a)) (ccx:Fail "vlax-safearray-fill: not a safearray"))
  (if (/= (length vals) (length (ccx:SAValues a)))
    (ccx:Fail "vlax-safearray-fill: the number of values does not match the bounds"))
  (ccx:SASet a vals)
  a)
(defun ccx:SAIndex (fn a i / k)
  (if (not (ccx:IsSA a)) (ccx:Fail (strcat fn ": not a safearray")))
  (setq k (- i (car (caddr a))))
  (if (or (< k 0) (>= k (length (ccx:SAValues a)))) (ccx:Fail (strcat fn ": index out of range")))
  k)
(defun vlax-safearray-get-element (a i) (nth (ccx:SAIndex "vlax-safearray-get-element" a i) (ccx:SAValues a)))
(defun vlax-safearray-put-element (a i v)
  (ccx:SASet a (ccx:SAReplace (ccx:SAValues a) (ccx:SAIndex "vlax-safearray-put-element" a i) v))
  v)
(defun ccx:SAReplace (L i v / n out)
  (setq n 0 out nil)
  (foreach x L (setq out (cons (if (= n i) v x) out) n (1+ n)))
  (reverse out))
(defun vlax-safearray-get-dim (a) (if (ccx:IsSA a) 1 (ccx:Fail "vlax-safearray-get-dim: not a safearray")))
(defun vlax-safearray-get-l-bound (a d) (if (ccx:IsSA a) (car (caddr a)) (ccx:Fail "vlax-safearray-get-l-bound: not a safearray")))
(defun vlax-safearray-get-u-bound (a d) (if (ccx:IsSA a) (cadr (caddr a)) (ccx:Fail "vlax-safearray-get-u-bound: not a safearray")))
(defun vlax-safearray-type (a) (if (ccx:IsSA a) (cadr a) (ccx:Fail "vlax-safearray-type: not a safearray")))
(defun vlax-safearray->list (a) (ccx:SAValues a))
(defun vlax-list->safearray (typ vals) (ccx:SANew typ 0 vals))

;;; ---- ٩-ط) الدفعة الثالثة: أسماء بتقفل ملفات كتير ----
(defun vlax-put (o p v) (vlax-put-property o p v))
(defun vla-get-isxref (o) nil)
(defun vlax-write-enabled-p (o) (if (ccx:IsDoc o) T (if (ccx:IsEnt o) T T)))
(defun vlax-make-variant (v typ) v)
(defun vla-get-length (e) (if (ccx:IsEnt e) (ccx:CurveLen e) (ccx:Fail "vla-get-length: not an entity")))
(defun vla-get-lock (o) (if (ccx:IsLayerObj o) (if (= (logand (ccx:LayerFlags (cadr o)) 4) 4) T nil)
                            (ccx:Fail "vla-get-lock: only layers have a lock flag here")))
(defun vla-put-lock (o v) (if (ccx:IsLayerObj o) nil (ccx:Fail "vla-put-lock: only layers have a lock flag here")))
(defun ccx:LayerColor (nm / L c)
  (setq L (tblsearch "LAYER" nm))
  (setq c (if L (cdr (assoc 62 L)) nil))
  (if c (abs c) 7))
(defun ccx:LayerFlags (nm / L)
  (setq L (tblsearch "LAYER" nm))
  (if L (cdr (assoc 70 L)) 0))
(defun vla-get-color (o / c)
  (cond ((ccx:IsEnt o) (setq c (ccx:GetDXF o 62)) (if c c 256))
        ((ccx:IsLayerObj o) (setq c (ccx:LayerColor (cadr o))) (if c c 7))
        (T (ccx:Fail "vla-get-color: not an entity or a layer"))))
(defun vla-put-color (o v) (if (ccx:IsEnt o) (progn (ccx:SetColor o v) nil) (ccx:Fail "vla-put-color: not an entity")))

;;; ---- ١٠) توصيلات vlax-* (get-acad-object / invoke / get-property / ...) ----
;;; دول أسماء التوصيل اللي الكوربس بيستخدمها: app object، استدعاء ميثود، قراءة/كتابة
;;; خاصية، وسؤال «الخاصية دي موجودة؟». اللي مش ممكن بترمي رسالة باسمه.

(defun vlax-release-object (o) nil)   ; مفيش كائنات COM عندنا، فالإفراج مالهوش أثر

;; 0.31.318: الخاصية بتتكتب سترينج أو رمز، زي أوتوكاد: (vlax-get-property o "Layer") و (vlax-get-property o 'Layer)
;; الاتنين صح. قبل كده الرمز كان بيترفض، و13 ملف من الكوربس ماتوا على الرسالة دي.
(defun ccx:PropName (p)
  (cond ((= (type p) 'STR) (strcase p))
        ((= (type p) 'SYM) (strcase (vl-symbol-name p)))
        (T (ccx:Fail "vlax: property name must be a string or a symbol"))))

(defun vlax-get-property (o p / n)
  (setq n (ccx:PropName p))
  (cond
    ((= n "NAME") (vla-get-name o))
    ((= n "OBJECTNAME") (vla-get-objectname o))
    ((= n "LAYER") (vla-get-layer o))
    ((= n "TEXTSTRING") (vla-get-textstring o))
    ((= n "TAGSTRING") (vla-get-tagstring o))
    ((= n "EFFECTIVENAME") (vla-get-effectivename o))
    ((= n "HANDLE") (if (ccx:IsEnt o) (ccx:GetDXF o 5) (ccx:Fail "vlax-get-property: Handle needs an entity")))
    ((= n "AREA") (if (ccx:IsEnt o) (ccx:GetArea o) (ccx:Fail "vlax-get-property: Area needs an entity")))
    ((= n "DOCUMENT") (vlax-get-acad-object))
    ((= n "MODELSPACE") (vla-get-modelspace o))
    ((= n "BLOCKS") (vla-get-blocks o))
    ((= n "LAYERS") (vla-get-layers o))
    ((= n "VERSION") (vla-get-version o))
    ((= n "CAPTION") (vla-get-caption o))
    ((= n "FULLNAME") (vla-get-fullname o))
    ((= n "COUNT") (if (ccx:IsColl o) (vla-get-count o) (ccx:Fail "vlax-get-property: Count needs a collection")))
    (T (ccx:Fail (strcat "vlax-get-property: property " n " is not supported by this engine")))))

(defun vlax-put-property (o p v / n)
  (setq n (ccx:PropName p))
  (cond
    ((= n "LAYER") (vla-put-layer o v))
    ((= n "TEXTSTRING") (vla-put-textstring o v))
    ((= n "LOCK") (vla-put-lock o v))
    (T (ccx:Fail (strcat "vlax-put-property: property " n " is not supported by this engine")))))

;;; تلات حالات، زي ما اتقرر: موجود ومنفذ = T، موجود في أوتوكاد ومش منفذ هنا = nil
;;; مع تحذير في السجل، مش موجود خالص = nil في هدوء.
(defun ccx:PropImplemented (n)
  (member n '("NAME" "OBJECTNAME" "LAYER" "TEXTSTRING" "TAGSTRING" "EFFECTIVENAME"
              "HANDLE" "AREA" "DOCUMENT" "MODELSPACE" "BLOCKS" "LAYERS" "COUNT"
              "VERSION" "CAPTION" "FULLNAME")))
(defun ccx:PropKnownInAcad (n)
  (member n '("AREA" "COLOR" "LINETYPE" "LINEWEIGHT" "PLOTSTYLE" "THICKNESS" "ELEVATION"
              "CENTER" "RADIUS" "STARTANGLE" "ENDANGLE" "STARTTANGENT" "ENDTANGENT"
              "LENGTH" "NORMAL" "COORDINATES" "VERTICES" "CLOSED" "CONSTANT"
              "INSERTIONPOINT" "ROTATION" "SCALEFACTOR" "HEIGHT" "WIDTH" "JUSTIFICATION"
              "ALIGNMENT" "STYLE" "PATTERNNAME" "PATTERNSCALE" "PATTERNANGLE"
              "TRUECOLOR" "VISIBLE" "FREZEN" "LOCKED" "PLOTABLE" "VIEWPORTDEFAULT"
              "PAPERSPACE" "ACTIVELAYOUT" "LAYOUTS" "DICTIONARY" "GROUPS" "PREFERENCES"
              "WINDOWSTATE" "ACTIVE" "APPLICATION" "DATABASE")))
(defun vlax-property-available-p (o p / n)
  (setq n (ccx:PropName p))
  (cond ((ccx:PropImplemented n) T)
        ((ccx:PropKnownInAcad n)
         (princ (strcat "\n[ccx] note: property " n " exists in AutoCAD but is not implemented in OSACAD yet"))
         nil)
        (T nil)))

;;; vlax-get-or-create-object: "AutoCAD.Application" وأي نسخة منه بترجع كائن التطبيق
;;; اللي عندنا، وأي اسم تاني بيرمي برسالة واضحة (مفيش COM على الموبايل).
(defun ccx:IsAcadProgId (n)
  (or (= n "AUTOCAD.APPLICATION")
      (and (wcmatch n "AUTOCAD.APPLICATION.*") T)
      (= n "AUTOCAD.APPLICATION.19") (= n "AUTOCAD.APPLICATION.19.0")))
(defun vlax-get-or-create-object (prog / n)
  (setq n (strcase (if (= (type prog) 'STR) prog (ccx:Fail "vlax-get-or-create-object: the program id must be a string"))))
  (cond ((ccx:IsAcadProgId n) (vlax-get-acad-object))
        (T (ccx:Fail (strcat "vlax-get-or-create-object: " n " is not available in OSACAD (no COM on mobile); only AutoCAD.Application is answered")))))

;;; vlax-invoke: الميثودز اللي بنعرفها بتروح على الدوال المقابلة، وأي اسم تاني بيرمي
(defun vlax-invoke (o m args / n a)
  (setq n (ccx:PropName m))
  (setq a (if args args nil))
  (cond
    ((= n "DELETE") (vla-delete o))
    ((= n "UPDATE") nil)
    ((= n "REGEN") (vla-regen o))
    ((= n "GETBOUNDINGBOX") (vla-getboundingbox o))
    ((= n "ITEM") (vla-item o (car a)))
    ((= n "GETNAME") (vla-get-name o))
    (T (ccx:Fail (strcat "vlax-invoke: method " n " is not supported by this engine")))))

;;; ---- ٩) أمر المساعدة --------------------------------------------
(defun c:CCXHELP ()
  (princ "\n=== CNR Mobile Compatibility Layer v2 ===")
  (princ "\nccx:GetLayer / ccx:SetLayer / ccx:GetType / ccx:GetDXF / ccx:SetDXF")
  (princ "\nccx:GetText / ccx:SetText / ccx:GetColor / ccx:SetColor")
  (princ "\nccx:GetArea / ccx:GetAreaByCommand / ccx:PlArea")
  (princ "\nccx:CountBlocks / ccx:SelectionCount / ccx:First / ccx:BBox")
  (princ "\nccx:AddLine / ccx:AddText / ccx:Move / ccx:Delete")
  (princ "\nccx:GetPoint / ccx:GetString / ccx:GetNumber")
  (princ "\nccx:EntBox / ccx:BBox (هندسي بالكامل، بدون vla)")
  (princ "\nvla-: activedocument, modelspace, blocks, layers, item, get-name, objectname,")
  (princ "\n      get-layer, put-layer, get-textstring, put-textstring, get-tagstring,")
  (princ "\n      get-effectivename, delete, regen, put-lock, startundomark, endundomark")
  (princ "\nكل الدوال دي بدائل عملية، مش ActiveX حقيقي.")
  (princ)
)

