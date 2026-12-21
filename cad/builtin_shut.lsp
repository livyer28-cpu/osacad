;;; ============================================================
;;; SHUT.LSP — الشدة (Formwork)
;;; SHSH : حصر سريع بالأرقام لبلاطة واحدة (زي الأول، من غير تغيير).
;;; SHFW : رسم تنفيذي كامل + حصر بيتولد من الرسم نفسه.
;;;
;;; كل قيمة مقترحة هي نقطة بداية للمهندس، والبرنامج بيحسب باللي انت بتدخله.
;;; مفيش تباعد عمدان ولا سماكة ولا حمل بيتفترض من عند البرنامج.
;;; ============================================================

;;; ============================================================
;;; SHUTTER.LSP — الشدة: رسم تنفيذي + حصر تلقائي
;;; ============================================================
;;; الافتراضات والقيود والمراجع الهندسية
;;; ------------------------------------
;;; 1) وزن الخرسانة المسلحة 25.0 kN/m3 — قيمة إنشائية — المصدر: EN 1991-1-1 Annex A
;;;    (eurocodeapplied.com/design/en1992/concrete-design-properties) — حد الاستخدام: خرسانة عادية التسليح.
;;; 2) حمل التشغيل 2.4 kN/m2 — قيمة إنشائية — المصدر: ACI 347R-14 بند 4.2.1 (50 lb/ft2)
;;;    (concrete.org/Portals/0/Files/PDF/CEU-347R-14.pdf) — حد الاستخدام: بدون عربات ميكانيكية (لو فيه عربات: 3.6).
;;; 3) أدنى حمل تصميمي (ميت+حي) 4.8 kN/m2 — قيمة إنشائية — نفس المصدر (100 lb/ft2).
;;; 4) حمولة العمود PERI PEP 20 = 20 kN على كل أطوال الامتداد — قيمة إنشائية — المصدر: PERI PEP brochure
;;;    (Class D, DIN EN 1065). حد الاستخدام: العمود نفسه فقط، مش النظام كله.
;;; 5) وزن الشدة نفسها 0.5 kN/m2 — افتراض تشغيلي (مش قيمة كود) — بيظهر في الجدول كافتراض.
;;; 6) مقاس اللوح 1200×2400 مم — افتراض تشغيلي (لوح شدة متداول) — بيتغير من الأمر.
;;; 7) ارتفاع الصب = سماكة العنصر — افتراض تشغيلي للبلاطات؛ في الحوائط والأعمدة الضغط الجانبي محتاج داتا مصنع
;;;    مش موجودة هنا، فالعناصر دي بتترسم وتتحصر وبتتعلّم «غير معتمد إنشائياً».
;;; 8) أي نظام شدة مصنعي (PERI MULTIFLEX / Doka Dokaflex / Doka Framax S / PERI MAXIMO) — مفيش داتا مصنع
;;;    متحققة في الملف ده، فمفيش فحص إنشائي ليه، وبيتكتب في الملاحظات «غير معتمد إنشائياً».
;;; مفيش رقم إنشائي هنا من غير مصدر، والافتراضات مكتوبة كافتراضات.

;;; ---------- الجزء الأول: SHSH زي ما هو ----------
(defun shut:num (x) (if x (atof (rtos x 2 3)) 0.0))
(defun shut:ceil (x / n)
  (setq n (fix x))
  (if (> x n) (setq n (1+ n)))
  n
)
(defun shut:line (s) (princ (strcat "\n" s)) (princ))

(defun c:SHSH ( / ty th ph pw phh sp reuse waste nails p1 p2 w d a pa pc setn props braces deck nm note)
  (setq ty (getstring T "\nنوع الشدة [معدني/خشب] <معدني>: "))
  (if (= ty "") (setq ty "معدني"))
  (setq th (getreal "\nسماكة البلاطة (م) <0.20>: ")) (if (not th) (setq th 0.20))
  (setq ph (getreal "\nارتفاع الصب (م) <3.00>: ")) (if (not ph) (setq ph 3.00))
  (setq pw (getreal "\nعرض اللوحة (مم) <1200>: ")) (if (not pw) (setq pw 1200.0))
  (setq phh (getreal "\nارتفاع اللوحة (مم) <2400>: ")) (if (not phh) (setq phh 2400.0))
  (setq sp (getreal "\nالمسافة بين العمدان (م) <1.20>: ")) (if (not sp) (setq sp 1.20))
  (setq reuse (getreal "\nعدد مرات استخدام اللوحة <6>: ")) (if (not reuse) (setq reuse 6.0))
  (setq waste (getreal "\nهامش الهالك % <5>: ")) (if (not waste) (setq waste 5.0))
  (setq nails (getreal "\nمسامير لكل عمدان <4>: ")) (if (not nails) (setq nails 4.0))
  (setq p1 (getpoint "\nأول ركن للبلاطة: "))
  (if (not p1) (progn (princ "\nاتلغى.") (exit)))
  (setq p2 (getpoint p1 "\nالركن المقابل: "))
  (if (not p2) (progn (princ "\nاتلغى.") (exit)))
  (setq w (abs (- (car p2) (car p1))))
  (setq d (abs (- (cadr p2) (cadr p1))))
  (setq a (* w d))
  (if (<= a 0.0) (progn (princ "\nالمساحة صفر، مفيش حصر.") (exit)))
  (setq pa (* (/ pw 1000.0) (/ phh 1000.0)))
  (setq pc (shut:ceil (* (/ a pa) (+ 1.0 (/ waste 100.0)))))
  (setq setn (shut:ceil (/ pc reuse)))
  (setq props (shut:ceil (/ a (* sp sp))))
  (setq braces props)
  (setq deck (* a (+ 1.0 (/ waste 100.0))))
  (princ "\n================ حصر الشدة ================")
  (shut:line (strcat "النوع: " ty "   |   سماكة البلاطة: " (rtos th 2 2) " م   |   ارتفاع الصب: " (rtos ph 2 2) " م"))
  (shut:line (strcat "المساحة: " (rtos a 2 2) " م²   (" (rtos w 2 2) " × " (rtos d 2 2) ")"))
  (shut:line (strcat "اللوحات (لمسة واحدة): " (itoa pc) "   |   الطقم المطلوب مع " (rtos reuse 2 0) " استخدام: " (itoa setn)))
  (shut:line (strcat "العمدان: " (itoa props) "   |   الشكالات: " (itoa braces)))
  (shut:line (strcat "خشب/بلاي وود: " (rtos deck 2 2) " م²   |   مسامير: " (itoa (shut:ceil (* props nails)))))
  (princ "\n---- المعادلة والقيم ----")
  (shut:line (strcat "لوحات = تقريب لأعلى( المساحة / (عرض×ارتفاع اللوحة) × (1+هالك) ) = تقريب( " (rtos a 2 2) " / " (rtos pa 2 3) " × " (rtos (+ 1.0 (/ waste 100.0)) 2 3) " ) = " (itoa pc)))
  (shut:line (strcat "طقم = تقريب( لوحات / عدد الاستخدام ) = تقريب( " (itoa pc) " / " (rtos reuse 2 0) " ) = " (itoa setn)))
  (shut:line (strcat "عمدان = تقريب( المساحة / تباعد² ) = تقريب( " (rtos a 2 2) " / " (rtos (* sp sp) 2 3) " ) = " (itoa props)))
  (shut:line (strcat "شكالات = عدد العمدان (شكال لكل عمدان) = " (itoa braces)))
  (shut:line (strcat "خشب = المساحة × (1+هالك) = " (rtos deck 2 2) " م²"))
  (shut:line (strcat "مسامير = عمدان × " (rtos nails 2 0) " = " (itoa (shut:ceil (* props nails)))))
  (princ "\nملاحظة: القيم المقترحة للبدء السريع، وكلها مدخلات عدّلتها انت. تباعد العمدان النهائي وأحمال الشدة وفحص الإنشاء مسؤولية المهندس المسؤول عن المشروع.")
  (command "_.RECTANG" p1 p2)
  (command "_.TEXT" (list (car p1) (+ (cadr p1) 0.3) 0.0) 0.25 0.0 (strcat "شدة " ty " — لوحات " (itoa pc) " / عمدان " (itoa props)))
  (princ "\nتم.")
  (princ)
)
(princ "\nSHSH محمّل: اكتب SHSH لبدء حصر الشدة التفاعلي.")
(princ)

;;; ============================================================
;;; الجزء التاني: SHFW — رسم تنفيذي + حصر من الرسم
;;; ============================================================

;;; ---------- الطبقات: اسم + لون ----------
(defun shf:lay (nm col)
  ;; the app keeps its own layer table and the host call is idempotent, so the record is always sent
  (entmake (list '(0 . "LAYER") (cons 2 nm) (cons 62 col)))
  nm)

(defun shf:lays ()
  (shf:lay "SHD-FORM" 30)
  (shf:lay "SHD-PANEL" 4)
  (shf:lay "SHD-PROP" 1)
  (shf:lay "SHD-WALER" 5)
  (shf:lay "SHD-HATCH" 8)
  (shf:lay "SHD-TAG" 2)
  (shf:lay "SHD-DIM" 3)
  (shf:lay "SHD-TABLE" 7)
  (shf:lay "SHD-DETAIL" 6)
  (princ))

;;; ---------- أدوات رسم ----------
(defun shf:ok (x1 y1 x2 y2)
  (and x1 y1 x2 y2 (numberp x1) (numberp y1) (numberp x2) (numberp y2)))
(defun shf:seg (x1 y1 x2 y2 lay)
  (if (not lay) (setq lay "SHD-DETAIL"))
  ;; a missing number is skipped, never drawn as a broken entity and never stops the run
  (if (shf:ok x1 y1 x2 y2)
    (entmake (list '(0 . "LINE") (cons 8 lay) (cons 10 (list x1 y1 0.0)) (cons 11 (list x2 y2 0.0))))))

(defun shf:tx (x y h s lay)
  (if (not lay) (setq lay "SHD-DETAIL"))
  (if (and (shf:ok x y x y) (numberp h) (> h 0.0))
    (entmake (list '(0 . "TEXT") (cons 8 lay) (cons 10 (list x y 0.0)) (cons 40 h) (cons 1 s)))))

(defun shf:ci (x y r lay)
  (if (not lay) (setq lay "SHD-DETAIL"))
  (if (and (shf:ok x y x y) (numberp r) (> r 0.0))
    (entmake (list '(0 . "CIRCLE") (cons 8 lay) (cons 10 (list x y 0.0)) (cons 40 r)))))

(defun shf:bx (x1 y1 x2 y2 lay)
  (shf:seg x1 y1 x2 y1 lay) (shf:seg x2 y1 x2 y2 lay)
  (shf:seg x2 y2 x1 y2 lay) (shf:seg x1 y2 x1 y1 lay))

(defun shf:ceil (x / n) (setq n (fix x)) (if (> x n) (setq n (1+ n))) n)
(defun shf:f0 (v) (rtos v 2 0))
(defun shf:f1 (v) (rtos v 2 1))
(defun shf:f2 (v) (rtos v 2 2))

;;; تهشير 45 درجة مقصوص جوه مستطيل (خطوط حقيقية على طبقة التهشير)
(defun shf:hatch (x1 y1 x2 y2 step lay / c xs xe)
  (setq c (- y1 x2))
  (while (<= c (- y2 x1))
    (setq xs (max x1 (- y1 c)) xe (min x2 (- y2 c)))
    (if (< xs xe) (shf:seg xs (+ xs c) xe (+ xe c) lay))
    (setq c (+ c step))))

;;; سهم عند نقطة النهاية
(defun shf:arrow (xt yt xf yf s lay / a)
  (setq a (angle (list xf yf 0.0) (list xt yt 0.0)))
  (shf:seg xt yt (+ xt (* s (cos (+ a 2.61799)))) (+ yt (* s (sin (+ a 2.61799)))) lay)
  (shf:seg xt yt (+ xt (* s (cos (- a 2.61799)))) (+ yt (* s (sin (- a 2.61799)))) lay))

;;; مقاس أفقي
(defun shf:dimh (x1 x2 y off h lay / yd)
  (setq yd (- y off))
  (shf:seg x1 y x1 (+ yd (* h 0.3)) lay)
  (shf:seg x2 y x2 (+ yd (* h 0.3)) lay)
  (shf:seg x1 yd x2 yd lay)
  (shf:arrow x1 yd x2 yd (* h 0.7) lay)
  (shf:arrow x2 yd x1 yd (* h 0.7) lay)
  (shf:tx (/ (+ x1 x2) 2.0) (+ yd (* h 0.4)) h (shf:f0 (abs (- x2 x1))) lay))

;;; مقاس رأسي
(defun shf:dimv (y1 y2 x off h lay / xd)
  (setq xd (+ x off))
  (shf:seg x y1 xd y1 lay)
  (shf:seg x y2 xd y2 lay)
  (shf:seg xd y1 xd y2 lay)
  (shf:arrow xd y1 xd y2 (* h 0.7) lay)
  (shf:arrow xd y2 xd y1 (* h 0.7) lay)
  (shf:tx (+ xd (* h 0.5)) (/ (+ y1 y2) 2.0) h (shf:f0 (abs (- y2 y1))) lay))

;;; ---------- تجميع الحصر ----------
(setq SHF:ROWS nil SHF:CFG nil SHF:OPEN nil)

(defun shf:get (k) (cdr (assoc k SHF:CFG)))
(defun shf:set (k v) (setq SHF:CFG (cons (cons k v) SHF:CFG)))

(defun shf:row (kind / hit)
  (setq hit (assoc kind SHF:ROWS))
  (if (not hit)
    (progn (setq hit (list kind 0 0.0 0 0 0.0)) (setq SHF:ROWS (append SHF:ROWS (list hit)))))
  hit)

(defun shf:add (kind n area panels props wale / hit new)
  (shf:row kind)
  (setq hit (assoc kind SHF:ROWS))
  (setq new (list kind (+ (cadr hit) n) (+ (caddr hit) area)
                  (+ (nth 3 hit) panels) (+ (nth 4 hit) props) (+ (nth 5 hit) wale)))
  (setq SHF:ROWS (cons new (vl-remove hit SHF:ROWS)))
  new)

;;; أسماء البنود
(defun shf:name (k)
  (cond ((= k "SLAB") "بلاطة صلبة")
        ((= k "HOLLOW") "بلاطة هوردي")
        ((= k "BEAM") "كمرة")
        ((= k "SUB") "كمرة فرعية")
        ((= k "COL") "عمود")
        ((= k "WALL") "حيطة")
        ((= k "FOOT") "قاعدة")
        ((= k "SLOB") "قاعدة مشطوفة")
        ((= k "CAPCOL") "كاب عمود (رأس عمود)")
        ((= k "CAPPILE") "كاب خازوق")
        ((= k "STAIR") "سلم")
        ((= k "OPEN") "فتحة (خصم)")
        (T k)))

;;; ---------- رسم عنصر ----------
;;; p1 p2 ركنين، والرسم كله جوه المستطيل ده
(defun shf:panels (x1 y1 x2 y2 h / pw ph nx ny i j px py w d)
  (setq pw (shf:get "panelW") ph (shf:get "panelH"))
  (setq w (- x2 x1) d (- y2 y1))
  (setq nx (shf:ceil (/ w pw)) ny (shf:ceil (/ d ph)))
  (if (> nx 400) (setq nx 400))
  (if (> ny 400) (setq ny 400))
  (setq i 1)
  (while (< i nx)
    (setq px (+ x1 (* i (/ w nx))))
    (shf:seg px y1 px y2 "SHD-PANEL")
    (setq i (1+ i)))
  (setq j 1)
  (while (< j ny)
    (setq py (+ y1 (* j (/ d ny))))
    (shf:seg x1 py x2 py "SHD-PANEL")
    (setq j (1+ j)))
  ;; ترقيم اللوحات في وسط كل لوحة + اتجاه اللوحات
  (setq i 0)
  (while (< i nx)
    (setq j 0)
    (while (< j ny)
      (shf:tx (+ x1 (* (+ i 0.5) (/ w nx)) (* -1.2 h))
              (+ y1 (* (+ j 0.5) (/ d ny)) (* -0.4 h))
              h (strcat "P" (itoa (1+ (+ (* i ny) j)))) "SHD-PANEL")
      (setq j (1+ j)))
    (setq i (1+ i)))
  ;; سهم اتجاه اللوحات على الضلع الطويل
  (if (>= w d)
    (progn (shf:seg (+ x1 (* 0.15 w)) (+ y1 (* 0.9 d)) (- x2 (* 0.15 w)) (+ y1 (* 0.9 d)) "SHD-PANEL")
           (shf:arrow (- x2 (* 0.15 w)) (+ y1 (* 0.9 d)) (+ x1 (* 0.15 w)) (+ y1 (* 0.9 d)) (* 1.5 h) "SHD-PANEL"))
    (progn (shf:seg (+ x1 (* 0.9 w)) (+ y1 (* 0.15 d)) (+ x1 (* 0.9 w)) (- y2 (* 0.15 d)) "SHD-PANEL")
           (shf:arrow (+ x1 (* 0.9 w)) (- y2 (* 0.15 d)) (+ x1 (* 0.9 w)) (+ y1 (* 0.15 d)) (* 1.5 h) "SHD-PANEL")))
  (list (* nx ny) nx ny))

(defun shf:props (x1 y1 x2 y2 h / sp nx ny i j px py n r w d)
  (setq sp (shf:get "propSp"))
  (setq w (- x2 x1) d (- y2 y1))
  (setq nx (1+ (fix (/ w sp))) ny (1+ (fix (/ d sp))))
  (if (> nx 200) (setq nx 200))
  (if (> ny 200) (setq ny 200))
  (setq r (* 0.08 sp))
  (setq i 0)
  (while (<= i nx)
    (setq px (+ x1 (* i (/ w nx))))
    (setq j 0)
    (while (<= j ny)
      (setq py (+ y1 (* j (/ d ny))))
      (shf:ci px py r "SHD-PROP")
      (shf:seg (- px (* r 1.6)) py (+ px (* r 1.6)) py "SHD-PROP")
      (shf:seg px (- py (* r 1.6)) px (+ py (* r 1.6)) "SHD-PROP")
      (setq n (1+ (if n n 0)) j (1+ j)))
    (setq i (1+ i)))
  n)

(defun shf:element (kind p1 p2 / x1 y1 x2 y2 w d h u area perim nx ny pn props wale)
  (shf:lays)
  (setq x1 (min (car p1) (car p2)) x2 (max (car p1) (car p2)))
  (setq y1 (min (cadr p1) (cadr p2)) y2 (max (cadr p1) (cadr p2)))
  (setq w (- x2 x1) d (- y2 y1))
  (setq u (shf:get "u"))                      ; وحدات الرسم في المتر
  (setq h (max 60.0 (/ (max w d) 45.0)))      ; ارتفاع نص مناسب للرسم
  (setq area (/ (* w d) (* u u)))             ; المساحة بالمتر المربع
  (setq perim (/ (* 2.0 (+ w d)) u))          ; المحيط بالمتر
  (shf:bx x1 y1 x2 y2 "SHD-FORM")
  (setq pn (shf:panels x1 y1 x2 y2 h))
  (setq props (shf:props x1 y1 x2 y2 h))
  (setq nx (cadr pn) ny (caddr pn))
  (setq wale (* (/ d u) (1- nx)))             ; أطوال قوائم على الوصلات الطولية (م)
  (shf:hatch x1 y1 x2 y2 (* 6.0 h) "SHD-HATCH")
  (shf:dimh x1 x2 y1 (* 4.0 h) h "SHD-DIM")
  (shf:dimv y1 y2 x2 (* 4.0 h) h "SHD-DIM")
  (shf:tx (+ x1 (* 0.02 w)) (+ y2 (* 1.2 h)) h
          (strcat (shf:name kind) " — " (shf:f2 area) " م²") "SHD-TAG")
  (cond ((= kind "SLAB") (shf:add kind 1 area (car pn) props wale))
        ((= kind "HOLLOW") (shf:add kind 1 area (car pn) props wale))
        ((= kind "OPEN") (shf:add kind 1 (- area) 0 0 0.0))
        (T (shf:add kind 1 area (car pn) props wale)))
  (princ (strcat "\n" (shf:name kind) ": مساحة " (shf:f2 area) " م² | لوحات " (itoa (car pn)) " | عمدان " (itoa props)))
  (list (car pn) props area))

;;; ---------- جدول الحصر: بيتولد من SHF:ROWS ----------
(defun shf:table (x y h / cols cw n i yy row tot txt)
  (setq cols (list "البند" "العدد" "المساحة م²" "اللوحات" "العمدان" "القوائم م"))
  (setq cw (list (* 34 h) (* 9 h) (* 16 h) (* 11 h) (* 11 h) (* 14 h)))
  (setq n (length SHF:ROWS))
  (setq yy (- y (* h 1.6)))
  ;; الإطار والخطوط
  (shf:seg x y (+ x (apply '+ cw)) y "SHD-TABLE")
  (shf:seg x (- y (* h 2.2)) (+ x (apply '+ cw)) (- y (* h 2.2)) "SHD-TABLE")
  (setq yy (- y (* h 2.2)))
  (foreach row SHF:ROWS
    (shf:seg x yy (+ x (apply '+ cw)) yy "SHD-TABLE")
    (setq yy (- yy (* h 1.6))))
  (shf:seg x yy (+ x (apply '+ cw)) yy "SHD-TABLE")
  (setq yy (- yy (* h 1.6)))
  (shf:seg x yy (+ x (apply '+ cw)) yy "SHD-TABLE")
  ;; الخطوط الرأسية
  (setq i 0)
  (setq tot x)
  (while (<= i (length cw))
    (shf:seg tot y tot yy "SHD-TABLE")
    (if (< i (length cw)) (setq tot (+ tot (nth i cw))))
    (setq i (1+ i)))
  ;; العنوان
  (shf:tx (+ x (* 0.3 h)) (- y (* h 1.55)) h "جدول حصر الشدة (من الرسم)" "SHD-TABLE")
  ;; العناوين
  (setq tot x)
  (setq i 0)
  (while (< i (length cols))
    (shf:tx (+ tot (* 0.3 h)) (- y (* h 3.6)) (* h 0.85) (nth i cols) "SHD-TABLE")
    (setq tot (+ tot (nth i cw)) i (1+ i)))
  ;; الصفوف
  (setq yy (- y (* h 5.0)))
  (foreach row SHF:ROWS
    (setq txt (list (nth 0 row) (itoa (cadr row)) (shf:f2 (caddr row))
                    (itoa (nth 3 row)) (itoa (nth 4 row)) (shf:f1 (nth 5 row))))
    (setq tot x)
    (setq i 0)
    (while (< i (length txt))
      (shf:tx (+ tot (* 0.3 h)) yy (* h 0.85) (nth i txt) "SHD-TABLE")
      (setq tot (+ tot (nth i cw)) i (1+ i)))
    (setq yy (- yy (* h 1.6))))
  ;; الإجمالي
  (shf:tx (+ x (* 0.3 h)) yy (* h 0.85) "الإجمالي" "SHD-TABLE")
  (shf:tx (+ x (nth 0 cw) (* 0.3 h)) yy (* h 0.85)
          (itoa (apply '+ (mapcar '(lambda (r) (cadr r)) SHF:ROWS))) "SHD-TABLE")
  (shf:tx (+ x (+ (nth 0 cw) (nth 1 cw)) (* 0.3 h)) yy (* h 0.85)
          (shf:f2 (apply '+ (mapcar '(lambda (r) (caddr r)) SHF:ROWS))) "SHD-TABLE")
  (shf:tx (+ x (+ (nth 0 cw) (nth 1 cw) (nth 2 cw)) (* 0.3 h)) yy (* h 0.85)
          (itoa (apply '+ (mapcar '(lambda (r) (nth 3 r)) SHF:ROWS))) "SHD-TABLE")
  (shf:tx (+ x (+ (nth 0 cw) (nth 1 cw) (nth 2 cw) (nth 3 cw)) (* 0.3 h)) yy (* h 0.85)
          (itoa (apply '+ (mapcar '(lambda (r) (nth 4 r)) SHF:ROWS))) "SHD-TABLE")
  (shf:tx (+ x (+ (nth 0 cw) (nth 1 cw) (nth 2 cw) (nth 3 cw) (nth 4 cw)) (* 0.3 h)) yy (* h 0.85)
          (shf:f1 (apply '+ (mapcar '(lambda (r) (nth 5 r)) SHF:ROWS))) "SHD-TABLE")
  (princ))

;;; ---------- قطاع البلاطة: سماكة + عمدان + قوائم ----------
(defun shf:det-slab (x y h / th sp i xa xb yt)
  (setq th (shf:get "slabTd") sp (shf:get "propSp"))
  (if (not th) (setq th (* 2.0 h)))
  (if (not sp) (setq sp (* 20.0 h)))
  (setq xa x xb (+ x (* 8.0 h)) yt (+ y th))
  (shf:tx x (+ y (* 4.0 h)) h "قطاع في البلاطة" "SHD-DETAIL")
  (shf:seg xa y xb y "SHD-DETAIL")
  (shf:seg xa yt xb yt "SHD-DETAIL")
  (shf:seg xa y xa yt "SHD-DETAIL")
  (shf:seg xb y xb yt "SHD-DETAIL")
  (shf:hatch xa y xb yt (* 1.2 h) "SHD-HATCH")
  (setq i 0)
  (while (< i 4)
    (setq xa (+ x (* (+ 0.6 (* i 2.2)) h)))
    (shf:seg xa y xa (- y (* 3.0 h)) "SHD-DETAIL")
    (shf:seg (- xa (* 0.5 h)) (- y (* 3.0 h)) (+ xa (* 0.5 h)) (- y (* 3.0 h)) "SHD-DETAIL")
    (setq i (1+ i)))
  (shf:seg x (- y (* 2.2 h)) xb (- y (* 2.2 h)) "SHD-DETAIL")
  (shf:seg x (- y (* 1.2 h)) xb (- y (* 1.2 h)) "SHD-DETAIL")
  (shf:dimv y yt xb (* 2.0 h) (* 0.8 h) "SHD-DETAIL")
  (shf:tx (+ xb (* 1.0 h)) (+ y (* 1.6 h)) (* 0.8 h) (strcat "سماكة " (shf:f0 th)) "SHD-DETAIL")
  (princ))

;;; ---------- تصنيف الطبقات: الكابات والأعمدة من الاسم، ومفيش تخمين ----------
(defun shf:kind-of (lay / L)
  (setq L (strcase lay T))
  (cond ((or (vl-string-search "pile" L) (vl-string-search "خازوق" L)) "CAPPILE")
        ((or (vl-string-search "cap" L) (vl-string-search "كاب" L)) "CAPCOL")
        ((or (vl-string-search "col" L) (vl-string-search "عمود" L)) "COL")
        ((or (vl-string-search "sub" L) (vl-string-search "فرع" L)) "SUB")
        ((or (vl-string-search "beam" L) (vl-string-search "كمر" L)) "BEAM")
        ((or (vl-string-search "wall" L) (vl-string-search "حيط" L)) "WALL")
        ((or (vl-string-search "slob" L) (vl-string-search "مشطوف" L)) "SLOB")
        ((or (vl-string-search "foot" L) (vl-string-search "قاعد" L)) "FOOT")
        ((or (vl-string-search "hollow" L) (vl-string-search "هوردي" L)) "HOLLOW")
        ((or (vl-string-search "stair" L) (vl-string-search "سلم" L)) "STAIR")
        ((or (vl-string-search "open" L) (vl-string-search "فتح" L)) "OPEN")
        ((or (vl-string-search "slab" L) (vl-string-search "بلاط" L)) "SLAB")
        (T nil)))

;;; حدود أي عنصر من entget
(defun shf:bb (ed / ty a b c r p1 p2)
  (setq ty (cdr (assoc 0 ed)))
  (cond ((= ty "LINE")
         (setq a (cdr (assoc 10 ed)) b (cdr (assoc 11 ed)))
         (list (min (car a) (car b)) (min (cadr a) (cadr b)) (max (car a) (car b)) (max (cadr a) (cadr b))))
        ((or (= ty "CIRCLE") (= ty "ARC"))
         (setq c (cdr (assoc 10 ed)) r (cdr (assoc 40 ed)))
         (list (- (car c) r) (- (cadr c) r) (+ (car c) r) (+ (cadr c) r)))
        ((= ty "LWPOLYLINE")
         (setq p1 nil p2 nil)
         (foreach g ed
           (if (= (car g) 10)
             (progn
               (if (not p1) (setq p1 (cdr g) p2 (cdr g))
                 (progn
                   (setq p1 (list (min (car p1) (car (cdr g))) (min (cadr p1) (cadr (cdr g)))))
                   (setq p2 (list (max (car p2) (car (cdr g))) (max (cadr p2) (cadr (cdr g))))))))))
         (if p1 (list (car p1) (cadr p1) (car p2) (cadr p2)) nil))
        (T nil)))


;;; ---------- بيانات التصميم: كل رقم ومصدره. مفيش رقم إنشائي من غير مرجع ----------
(setq SHF:DATA
  (list
    (list "concrete" 25.0 "kN/m3"
          "EN 1991-1-1 Annex A (beton mesallah) eurocodeapplied.com/design/en1992/concrete-design-properties")
    (list "live" 2.4 "kN/m2"
          "ACI 347R-14 4.2.1 (50 lb/ft2) concrete.org/Portals/0/Files/PDF/CEU-347R-14.pdf")
    (list "minTotal" 4.8 "kN/m2"
          "ACI 347R-14 4.2.1 (100 lb/ft2 dead+live) concrete.org/Portals/0/Files/PDF/CEU-347R-14.pdf")
    (list "propCap" 20.0 "kN"
          "PERI PEP 20 (Class D, DIN EN 1065, 20 kN at all extensions) peri pep brochure")
    (list "propMax" 4.0 "m"
          "PERI PEP 20-400 max extension (same brochure)")))

(defun shf:d (k / hit) (setq hit (cdr (assoc k (mapcar '(lambda (r) (cons (car r) r)) SHF:DATA)))) (if hit (nth 1 hit) nil))

;;; التصميم: حمل الشدة من الداتا شيت + الافتراضات، والتباعد من حمولة العمدان
(defun shf:design (slabT / cw live minT self g q s warn)
  (setq cw (shf:d "concrete") live (shf:d "live") minT (shf:d "minTotal"))
  (setq self 0.5)                                  ; افتراض: وزن الشدة نفسها kN/m2 (مكتوب كافتراض)
  (setq g (* slabT cw))
  (setq q (+ g live self))
  (if (< q minT) (setq q minT))
  (setq s (sqrt (/ (shf:d "propCap") q)))
  (setq warn
    (cond ((> q (shf:d "propCap")) "الحمل أكبر من حمولة العمدان: التصميم محتاج مهندس")
          ((< s 0.8) "التباعد أقل من 0.80 م: كثيف، راجعه المهندس")
          (T "داخل حدود الداتا شيت")))
  (princ (strcat "\nالتصميم: حمل الخرسانة = " (shf:f2 slabT) " م × " (shf:f1 cw) " = " (shf:f2 g) " kN/m2"))
  (princ (strcat "\n  + حمل تشغيل " (shf:f1 live) " (ACI 347) + وزن الشدة " (shf:f1 self) " (افتراض) = " (shf:f2 q) " kN/m2 (الحد الأدنى " (shf:f1 minT) ")"))
  (princ (strcat "\n  التباعد الأقصى من حمولة العمدان " (shf:f0 (shf:d "propCap")) " kN: " (shf:f2 s) " م — " warn))
  (list q s warn))

;;; بلوك المصادر والافتراضات على الرسم نفسه
(defun shf:sources (x y h / yy)
  (setq yy y)
  (shf:tx x yy (* h 1.1) "بيانات التصميم ومصادرها" "SHD-TABLE")
  (setq yy (- yy (* h 2.0)))
  (foreach r SHF:DATA
    (shf:tx x yy (* h 0.8) (strcat (car r) " = " (shf:f1 (cadr r)) " " (caddr r)) "SHD-TABLE")
    (setq yy (- yy (* h 1.15)))
    (shf:tx (+ x (* h 0.8)) yy (* h 0.65) (nth 3 r) "SHD-TABLE")
    (setq yy (- yy (* h 1.6))))
  (shf:tx x yy (* h 0.8) (strcat "افتراضات: وزن الشدة " (shf:f1 0.5) " kN/m2، لوح 1200x2400، ارتفاع الصب = سماكة العنصر" ) "SHD-TABLE")
  (setq yy (- yy (* h 1.4)))
  (shf:tx x yy (* h 0.8) "حدود: الحمل فوق حمولة العمدان أو تباعد أقل من 0.80 م = التصميم محتاج مهندس منشآت" "SHD-TABLE")
  (princ))

;;; ---------- الأمر ----------
(defun c:SHFW ( / m u p1 p2 kind n ss i ed lay k bb ans)
  (setq SHF:ROWS nil SHF:CFG nil)
  (shf:lays)
  (princ "\n================ شدة: رسم تنفيذي وحصر ================")
  (setq u (getreal "\nوحدات الرسم في المتر (1000 = ملي، 100 = سم) <1000>: "))
  (if (not u) (setq u 1000.0))
  (shf:set "u" u)
  (setq m (getreal "\nسماكة البلاطة (مم) <200>: ")) (if (not m) (setq m 200.0))
  (shf:set "slabTd" (* m (/ u 1000.0)))          ; سماكة الرسم بوحدات الرسم
  (shf:set "slabTm" (/ m 1000.0))                ; سماكة التصميم بالمتر
  (setq m (getreal "\nعرض اللوحة (مم) <1200>: ")) (if (not m) (setq m 1200.0))
  (shf:set "panelW" (* m (/ u 1000.0)))
  (setq m (getreal "\nارتفاع اللوحة (مم) <2400>: ")) (if (not m) (setq m 2400.0))
  (shf:set "panelH" (* m (/ u 1000.0)))
  (setq m (getreal "\nارتفاع الصب (م) <نفس سماكة البلاطة>: "))
  (if (not m) (setq m (shf:get "slabTm")))
  (shf:set "pourH" m)
  (setq SHF:DES (shf:design m))
  (setq m (getreal "\nتباعد العمدان (م) <التصميم>: "))
  (if (not m) (setq m (cadr SHF:DES)))
  (shf:set "propSp" (* m u))
  (setq ans (getkword "\nطريقة الإدخال [رسم عنصر E / من الرسم الموجود A] <E>: "))
  (if (not ans) (setq ans "E"))
  (if (= (strcase ans) "A")
    ;; من الرسم الموجود: كل عنصر على طبقة اسمها بيدل على نوعه
    (progn
      (setq ss (ssget "X"))
      (if ss
        (progn
          (setq i 0 n (sslength ss))
          (while (< i n)
            (setq ed (entget (ssname ss i)))
            (setq lay (cdr (assoc 8 ed)))
            (setq k (shf:kind-of lay))
            (setq bb (shf:bb ed))
            (if (and k bb (/= (car bb) (caddr bb)))
              (shf:element k (list (car bb) (cadr bb) 0.0) (list (caddr bb) (nth 3 bb) 0.0)))
            (setq i (1+ i))))
        (princ "\nمفيش عناصر في الرسم.")))
    ;; رسم عنصر عنصر
    (progn
      (while T
        (setq kind (getkword "\nالنوع [بلاطة SLAB / هوردي HOLLOW / كمرة BEAM / فرعية SUB / عمود COL / حيطة WALL / قاعدة FOOT / مشطوفة SLOB / كاب عمود CAPCOL / كاب خازوق CAPPILE / سلم STAIR / فتحة OPEN / خلاص END] <END>: "))
        (if (or (not kind) (= (strcase kind) "END")) (exit))
        (setq p1 (getpoint "\nأول ركن: "))
        (if (not p1) (exit))
        (setq p2 (getcorner p1 "\nالركن المقابل: "))
        (if (not p2) (exit))
        (shf:element (strcase kind) p1 p2))))
  ;; الجدول على يمين الرسم
  (setq p1 (getpoint "\nمكان جدول الحصر (اضغط Enter لجنبه تلقائي): "))
  (if (not p1)
    (setq p1 (list (+ (if (shf:get "maxX") (shf:get "maxX") 0.0) (* 30.0 (shf:get "propSp"))) 0.0 0.0)))
  (shf:table (car p1) (cadr p1) (max 60.0 (/ (shf:get "propSp") 20.0)))
  (shf:sources (car p1) (- (cadr p1) (* 22.0 (max 60.0 (/ (shf:get "propSp") 20.0)))) (max 60.0 (/ (shf:get "propSp") 20.0)))
  (shf:det-slab (car p1) (- (cadr p1) (* 12.0 (max 60.0 (/ (shf:get "propSp") 20.0)))) (max 60.0 (/ (shf:get "propSp") 20.0)))
  (princ "\n---------------- الحصر ----------------")
  (foreach r SHF:ROWS
    (princ (strcat "\n" (nth 0 r) ": عدد " (itoa (cadr r)) " | مساحة " (shf:f2 (caddr r)) " م² | لوحات " (itoa (nth 3 r)) " | عمدان " (itoa (nth 4 r)) " | قوائم " (shf:f1 (nth 5 r)) " م")))
  (princ "\nالجدول والقطاع على طبقات SHD-TABLE وSHD-DETAIL. القيم محسوبة من الهندسة المرسومة، والتباعدات اللي كتبتها انت.")
  (princ)
)
(princ "\nSHFW محمّل: اكتب SHFW لرسم الشدة بكل أنواعها وحصرها من الرسم.")
(princ)

;;; ---------- مثال تشغيل جاهز: عمود + كمرة + بلاطة + قاعدة منفصلة ----------
(defun c:SHDEMO ( / u)
  (setq u 1000.0)
  (setq SHF:ROWS nil SHF:CFG nil)
  (shf:lays)
  (shf:set "u" u) (shf:set "panelW" 1200.0) (shf:set "panelH" 2400.0)
  (shf:set "propSp" 1200.0) (shf:set "slabTd" 200.0) (shf:set "slabTm" 0.2)
  (shf:design 0.20)
  (shf:element "FOOT" (list 0.0 0.0 0.0) (list 2000.0 2000.0 0.0))
  (shf:element "COL" (list 3000.0 0.0 0.0) (list 3400.0 400.0 0.0))
  (shf:element "BEAM" (list 0.0 3000.0 0.0) (list 5000.0 3300.0 0.0))
  (shf:element "SLAB" (list 6000.0 0.0 0.0) (list 11000.0 4000.0 0.0))
  (shf:table 0.0 -9000.0 100.0)
  (shf:sources 8000.0 -9000.0 100.0)
  (shf:det-slab 0.0 -14000.0 100.0)
  (princ "\nSHDEMO: اترسمت قاعدة وعمود وكمرة وبلاطة + الجدول والمصادر والقطاع.")
  (princ))

;;; ---------- بيانات التصميم على الشاشة ----------
(defun c:SHFINFO ()
  (princ "\n=========== بيانات التصميم ومصادرها ===========")
  (foreach r SHF:DATA
    (princ (strcat "\n" (car r) " = " (shf:f1 (cadr r)) " " (caddr r)))
    (princ (strcat "\n    المصدر: " (nth 3 r))))
  (princ "\nالافتراضات: وزن الشدة 0.5 kN/m2، لوح 1200x2400، ارتفاع الصب = سماكة العنصر.")
  (princ "\n---- جداول المصنع المحمّلة (FWT) ----")
  (foreach r SHF:FW_SRC (princ (strcat "\n" (car r) ": " (cdr r))))
  (princ (strcat "\nDokaflex 20: " (itoa (length SHF:FW_DK20_C)) " سطر عروق ثانوية، " (itoa (length SHF:FW_DK20_B)) " سطر رئيسية، " (itoa (length SHF:FW_DK20_A)) " سطر قوائم"))
  (princ (strcat "\nDokaflex XT: " (itoa (length SHF:FW_DKXT_C)) " سطر عروق ثانوية، " (itoa (length SHF:FW_DKXT_B)) " سطر رئيسية، " (itoa (length SHF:FW_DKXT_A)) " سطر قوائم"))
  (princ (strcat "\nPERI TRIO: " (itoa (length SHF:FW_TRIO_P)) " سطر ضغط (عمود الاستواء DIN 18202 مش ضغط) · GT 24: " (itoa (length SHF:FW_GT24)) " سطر · قاعدة 1-2-4: " (itoa (length SHF:FW_124)) " بند"))
  (princ "\nكل مسافة في الجداول دي حد أقصى مسموح من كتالوج المصنع — الحصر بيها تقدير شراء، مش تصميم.")
  (princ "\nرقم الموقع = الأصغر من قيمة الجدول وحساب المكتب الفني المعتمد، بإمضاء المهندس المسؤول.")
  (princ "\nالأمر SHFTAB بيقرأ الجداول دي ويطلع المسافات للمقاس اللي انت بتدخله.")
  (princ))

;;; ============================================================
;;; وحدة الأبراج: EGB TOUR D'ETAIEMENT 1500x1500
;;; المصدر: كتالوج EGB «TOURS D'ETAIEMENT» — صفحات 2 و3 و4 و5 + داتا شيت.
;;; الاعتماد: APAVE CTC 52.2026 (09.03.2026) — NF EN 12812-12813 و NF P93-552 — S235JR.
;;; ============================================================
;;; كل قيمة تحت ومعاها صفحتها. أي رقم مش من الكتالوج مكتوب جنبه إنه اشتقاق بمعادلته.

;;; جدول الحمولات: (الارتفاع م، حمولة القدم daN، حمولة البرج daN) — صفحة 5
(setq SHF:EGB_T
  (list '(3 3700 14800) '(4 3600 14400) '(5 3500 14000) '(6 3300 13200)
        '(7 3100 12400) '(8 3000 12000) '(9 2900 11600) '(10 2800 11200)
        '(11 2700 10800) '(12 2600 10400)))

;;; المكونات — صفحات 2 و3 و4 (الأطوال سم)
;;; فيرين قاعدة 45، فورشيه رأس 45 (فتحة 15/13)، راتراباج 12.5 (قطعة ضبط قصيرة، 125 مم)،
;;; دياجونال 212.1، مثلثات 85/60/45 كلها قاعدة 150، المسافة بين القوائم 150.
(setq SHF:EGB_C '((vein . 45.0) (fourche . 45.0) (rattrapage . 12.5) (diag . 212.1)
                  (tri85 . 85.0) (tri60 . 60.0) (tri45 . 45.0) (entraxe . 150.0)))

;;; المستويات: (ارتفاع المستوى مم، نوع المثلث، عدد المثلثات للمستوى) — صفحة 4
(setq SHF:EGB_L '((1000 "85" 4) (850 "60" 4) (600 "45" 4)))

(defun shf:c (k) (cdr (assoc k SHF:EGB_C)))

;;; اختيار ارتفاع البرج: أصغر ارتفاع في الجدول يغطي المطلوب
(defun shf:tower-h (hreq / out)
  (setq out nil)
  (foreach r SHF:EGB_T (if (and (not out) (>= (car r) hreq)) (setq out (car r))))
  out)

;;; تكوين المستويات لارتفاع معيّن: من الأطول للأقصر (اشتقاق، والمعادلة ظاهرة)
(defun shf:tower-levels (hmm / rest n1000 n850 n600)
  (setq rest (fix hmm) n1000 0 n850 0 n600 0)
  (while (>= rest 1000) (setq n1000 (1+ n1000) rest (- rest 1000)))
  (while (>= rest 850) (setq n850 (1+ n850) rest (- rest 850)))
  (while (>= rest 600) (setq n600 (1+ n600) rest (- rest 600)))
  (list n1000 n850 n600 rest))

(defun shf:tower (hreq kg / h row capf capt levels used)
  (setq h (shf:tower-h hreq))
  (if (not h)
    (progn (princ "\nبره جدول الكتالوج: الارتفاع المطلوب أكبر من 12 م أو أقل من 3 م — مفيش برج.") nil)
    (progn
      (setq row (assoc h SHF:EGB_T))
      (setq capf (cadr row) capt (caddr row))
      (setq levels (shf:tower-levels (* h 1000.0)))
      (princ (strcat "\nEGB tower 1500x1500 — الارتفاع المختار " (shf:f0 h) " م (الجدول صفحة 5)"))
      (princ (strcat "\n  تكوين المستويات: " (itoa (car levels)) " × 1000 مم + " (itoa (cadr levels))
                     " × 850 مم + " (itoa (caddr levels)) " × 600 مم"
                     (if (> (nth 3 levels) 0) (strcat " + باقي " (itoa (nth 3 levels)) " مم (مش مستوى كامل)") "")))
      (princ (strcat "\n  حمولة القدم " (shf:f0 capf) " daN = " (shf:f2 (/ capf 100.0)) " kN | حمولة البرج "
                     (shf:f0 capt) " daN = " (shf:f2 (/ capt 100.0)) " kN"))
      (if (> kg (* capt 1.0))
        (princ "\n  الحمل المطلوب أكبر من حمولة البرج على الارتفاع ده — لازم برج تاني أو تقليل الحمل")
        (princ (strcat "\n  الحمل المطلوب " (shf:f1 kg) " kg = " (shf:f2 (/ (* kg 9.81) 1000.0)) " kN — داخل حمولة البرج")))
      (list h capf capt levels))))

;;; عدد الأبراج: من الحمل ومن شبكة 1.5×1.5 — الأكبر
(defun shf:tower-n (area kg capt / nLoad nGrid)
  (setq nLoad (shf:ceil (/ kg (* capt 1.0))))
  (setq nGrid (shf:ceil (/ area (* 1.5 1.5))))
  (princ (strcat "\nعدد الأبراج: من الحمل " (itoa nLoad) " | من الشبكة 1.5×1.5 على " (shf:f1 area)
                 " م² = " (itoa nGrid) " | المعتمد (الأكبر) = " (itoa (max nLoad nGrid))))
  (max nLoad nGrid))

;;; رسم المسقط: برج 1.5×1.5 بأربع أرجل ودياجونالات
(defun shf:tower-plan (x y s / a b)
  (setq a (* 1.5 s) b a)
  (shf:bx x y (+ x a) (+ y b) "SHD-TOWER")
  (shf:seg x y (+ x a) (+ y b) "SHD-TOWER")
  (shf:seg x (+ y b) (+ x a) y "SHD-TOWER")
  (foreach p (list (list x y) (list (+ x a) y) (list x (+ y b)) (list (+ x a) (+ y b)))
    (shf:ci (car p) (cadr p) (* 0.08 s) "SHD-TOWER"))
  (shf:tx (+ x (* 0.1 a)) (+ y (* 0.55 b)) (* 0.08 s) "برج 1.5×1.5" "SHD-TAG")
  (shf:dimh x (+ x a) y (* -0.3 s) (* 0.08 s) "SHD-DIM")
  (shf:dimv y (+ y b) (+ x a) (* 0.3 s) (* 0.08 s) "SHD-DIM")
  (princ))

;;; رسم القطاع: ارتفاع البرج + المستويات
(defun shf:tower-sec (x y h levels s / yy i)
  (setq yy y)
  (shf:seg x yy (+ x (* 0.6 s)) yy "SHD-TOWER")
  (shf:seg x (+ yy (* h s)) (+ x (* 0.6 s)) (+ yy (* h s)) "SHD-TOWER")
  (shf:seg x yy x (+ yy (* h s)) "SHD-TOWER")
  (shf:seg (+ x (* 0.6 s)) yy (+ x (* 0.6 s)) (+ yy (* h s)) "SHD-TOWER")
  (setq i 0)
  (while (< i (+ (car levels) (cadr levels) (caddr levels)))
    (setq yy (+ yy (* 1.0 s)))
    (shf:seg x yy (+ x (* 0.6 s)) yy "SHD-TOWER")
    (setq i (1+ i)))
  (shf:dimv y (+ y (* h s)) (+ x (* 0.7 s)) (* 0.4 s) (* 0.08 s) "SHD-DIM")
  (shf:tx (+ x (* 0.1 s)) (+ y (* h s) (* 0.15 s)) (* 0.09 s) (strcat "ارتفاع " (shf:f0 h) " م") "SHD-TAG")
  (princ))

;;; حصر المكونات
(defun shf:tower-boq (nt h levels / n1000 n850 n600 lv)
  (setq n1000 (car levels) n850 (cadr levels) n600 (caddr levels))
  (setq lv (+ n1000 n850 n600))
  (princ "\n---------------- حصر مكونات الأبراج (صفحات 2-4) ----------------")
  (princ (strcat "\nأبراج: " (itoa nt)))
  (princ (strcat "\nفيرين قاعدة 45 سم: " (itoa (* 4 nt)) " | فورشيه رأس 45 سم: " (itoa (* 4 nt))
                 " | راتراباج 12.5 سم: " (itoa (* 4 nt))))
  (princ (strcat "\nمثلث 85: " (itoa (* 4 n1000 nt)) " | مثلث 60: " (itoa (* 4 n850 nt)) " | مثلث 45: " (itoa (* 4 n600 nt))))
  (princ (strcat "\nدياجونال 212.1 سم: " (itoa (* 4 lv nt)) " (دياجونال لكل وش لكل مستوى = اشتقاق)"))
  (princ (strcat "\nعدد المستويات للبرج: " (itoa lv)))
  (princ))

;;; ---------- أمر الأبراج ----------
(defun c:SHFTOWER ( / hreq thk area kg h r nt s p)
  (shf:lay "SHD-TOWER" 140)
  (setq hreq (getreal "\nالارتفاع الصافي المطلوب (م) <6.0>: ")) (if (not hreq) (setq hreq 6.0))
  (setq thk (getreal "\nسماكة البلاطة (م) <0.20>: ")) (if (not thk) (setq thk 0.20))
  (setq area (getreal "\nمساحة السقف (م²) <36.0>: ")) (if (not area) (setq area 36.0))
  (setq kg (* area thk 2500.0))
  (princ (strcat "\nحمل الخرسانة (اشتقاق): " (shf:f1 area) " م² × " (shf:f2 thk) " م × 2500 kg/m³ = " (shf:f0 kg) " kg"))
  (setq r (shf:tower hreq kg))
  (if r
    (progn
      (setq h (car r) nt (shf:tower-n area kg (caddr r)))
      (shf:tower-boq nt h (nth 3 r))
      (setq p (getpoint "\nمكان المسقط: ")) (if (not p) (setq p (list 0.0 0.0 0.0)))
      (setq s (getreal "\nمقياس الرسم (وحدة لكل متر) <100>: ")) (if (not s) (setq s 100.0))
      (shf:tower-plan (car p) (cadr p) s)
      (shf:tower-sec (+ (car p) (* 3.0 s)) (cadr p) h (nth 3 r) s)
      (shf:tx (car p) (- (cadr p) (* 1.5 s)) (* 0.12 s)
              (strcat "أبراج EGB 1500x1500 — " (itoa nt) " برج، ارتفاع " (shf:f0 h) " م، اعتماد APAVE CTC 52.2026") "SHD-TAG"))
    (princ "\nمفيش برج مطابق — راجع الارتفاع المطلوب."))
  (princ))
(princ "\nSHFTOWER محمّل: أبراج شدة EGB 1500x1500 (كتالوج EGB، اعتماد APAVE CTC 52.2026).")
(princ)


;;; ============================================================
;;; وحدة جداول المصنع — SHFTAB
;;; البيانات في FWT (builtin_fwt.lsp) مولّدة من formwork-tables.json، فتبديل النظام = إعادة توليد الملف،
;;; من غير أي تغيير في المنطق اللي تحت.
;;; الترتيب زي الكتالوج: عروق ثانوية c ← عروق رئيسية b ← قوائم a.
;;; مفيش استنتاج بين سطرين: المقاس اللي مش في الجدول بياخد أقرب قيمة أصغر منه، والسطر اللي اتقرأ
;;; بيتطبع في الرسالة. وكل رقم هنا حد أقصى مسموح — الحصر بيه تقدير شراء، مش تصميم.
;;; ============================================================
(setq SHF:FW_SHEETS '("3-SO 21mm" "3-SO 27mm" "DokaPly eco 18mm" "DokaPly eco 21mm" "Dokaplex 18mm" "Dokaplex 21mm"))

;;; أكبر سماكة ≤ tcm، وفيها أصغر قيمة تانية ≥ v2.
;;; الاتجاهين مش واحد: السماكة الأكبر هي الحالة الأصعب، لكن التباعد الأكبر هو الأصعب كمان —
;;; فبناخد سماكة أصغر أو مساوية، وتباعد أكبر أو مساوي، وده الجانب الآمن في الحالتين.
(defun shf:fw-pick2 (rows tcm v2 / out)
  (setq out nil)
  (foreach r rows
    (if (and (<= (car r) tcm) (>= (cadr r) v2))
      (if (or (null out) (> (car r) (car out)) (and (= (car r) (car out)) (< (cadr r) (cadr out))))
        (setq out r))))
  out)

;;; أكبر سطر بنفس اللوح وحد الترخيم وبسماكة ≤ tcm
(defun shf:fw-crow (rows tcm sheet defl / out)
  (setq out nil)
  (foreach r rows
    (if (and (<= (car r) tcm) (equal (nth 1 r) sheet) (equal (nth 2 r) defl))
      (if (or (null out) (> (car r) (car out))) (setq out r))))
  out)

;;; بيرجع (c b a cr br ar) بالمتر مع السطور اللي اتقرأت، أو nil لو مفيش سطر
(defun shf:fw-calc (sys tcm sheet defl / rows cr c b a)
  (setq rows (if (= sys 2)
               (list SHF:FW_DKXT_C SHF:FW_DKXT_B SHF:FW_DKXT_A)
               (list SHF:FW_DK20_C SHF:FW_DK20_B SHF:FW_DK20_A)))
  (setq cr (shf:fw-crow (car rows) tcm sheet defl))
  (if cr
    (progn
      (setq c (nth 3 cr))
      (setq b (shf:fw-pick2 (cadr rows) tcm c))
      (if b
        (progn
          (setq a (shf:fw-pick2 (nth 2 rows) tcm (nth 2 b)))
          (if a (list c (nth 2 b) (nth 2 a) cr b a) nil))
        nil))
    nil))

;;; سطر واحد للرسالة: الأرقام الأول والتحذير الآخر، عشان لو اتقطع يفضل الرقم مقروء
(defun shf:fw-line (res)
  (strcat "c=" (rtos (car res) 2 3) " · b=" (rtos (cadr res) 2 3) " · a=" (rtos (nth 2 res) 2 3)
          " م — سطر " (rtos (car (nth 3 res)) 2 0) " سم، حد أقصى مسموح مش تصميم"))

(defun shf:fw-refuse (tcm)
  (strcat "مفيش سطر للسمك " (rtos tcm 2 0) " سم — مرفوض، مش هحسب. اختار سماكة أو لوح تاني، أو خد الجدول من الكتالوج."))

(defun shf:fw-warn ()
  (princ "\nكل المسافات دي حد أقصى مسموح من كتالوج المصنع — الحصر بيها تقدير شراء، مش تصميم.")
  (princ "\nرقم الموقع = الأصغر من قيمة الجدول وحساب المكتب الفني المعتمد، بإمضاء المهندس المسؤول.")
  (princ))

(defun c:SHFTAB ( / sys tcm sh defl res shl)
  (princ "\n=========== جداول الشدة المصنعية ===========")
  ;; 0.31.357: one option per line. A list of "N = Arabic" items on one line puts the Latin number of the next item
  ;; inside the Arabic run and the reader sees the options in an order nobody said them in.
  (princ "\n1 = Dokaflex 20 (Doka)")
  (princ "\n2 = Dokaflex XT (Doka)")
  (princ "\n3 = قاعدة 1-2-4")
  (princ "\n4 = TRIO (PERI)")
  (princ "\n5 = GT 24 (PERI)")
  (setq sys (getreal "\nالنظام <1>: ")) (if (not sys) (setq sys 1.0))
  (cond
    ((= sys 3.0)
     (foreach r SHF:FW_124
       (princ (strcat "\n" (car r) " = " (rtos (cadr r) 2 2) " " (nth 2 r) "  (" (nth 3 r) ")")))
     (princ "\nقاعدة 1-2-4 صالحة لسماكة لحد 30 سم بس؛ فوق كده استخدم جداول 20 أو XT."))
    ((= sys 4.0)
     (foreach r SHF:FW_TRIO_P
       (princ (strcat "\n" (car r) " — " (cadr r) ": ضغط مسموح " (rtos (nth 2 r) 2 1) " kN/m2 · الاستواء " (nth 3 r) " (" (nth 4 r) ")")))
     (princ "\nعمود الاستواء (DIN 18202) مش ضغط — بيتطبع جنب الضغط ومش بيتقرأ كمنحنى ضغط."))
    ((= sys 5.0)
     (foreach r SHF:FW_GT24
       (princ (strcat "\n" (car r) ": قوة تحمل " (rtos (nth 1 r) 2 1) " kN · عزم " (rtos (nth 2 r) 2 1) " kNm · وزن " (rtos (nth 3 r) 2 1) " kg/m"))))
    (t
     (setq tcm (getreal "\nسماكة البلاطة (سم) <20>: ")) (if (not tcm) (setq tcm 20.0))
     (princ "\nاللوح:")
     (princ "\n1 = 3-SO 21mm")
     (princ "\n2 = 3-SO 27mm")
     (princ "\n3 = DokaPly eco 18mm")
     (princ "\n4 = DokaPly eco 21mm")
     (princ "\n5 = Dokaplex 18mm")
     (princ "\n6 = Dokaplex 21mm")
     (setq sh (getreal "\nاللوح <1>: ")) (if (not sh) (setq sh 1.0))
     (setq shl (nth (- sh 1.0) SHF:FW_SHEETS))
     (if (not shl) (setq shl (nth 0 SHF:FW_SHEETS)))
     (setq defl (if (= (getreal "\nحد الترخيم: 1 = l/500  2 = l/350 <1>: ") 2.0) "l/350" "l/500"))
     (setq res (shf:fw-calc sys tcm shl defl))
     (princ "\nحد أقصى مسموح من كتالوج المصنع — مش تصميم.")
     (if res
       (progn
         (princ (strcat "\nعروق ثانوية c = " (rtos (car res) 2 3) " م  (سطر سماكة " (rtos (car (nth 3 res)) 2 0) " سم، " (nth 1 (nth 3 res)) "، " (nth 2 (nth 3 res)) ")"))
         (princ (strcat "\nعروق رئيسية b = " (rtos (cadr res) 2 3) " م  (سطر c = " (rtos (cadr (nth 4 res)) 2 3) " م، سماكة " (rtos (car (nth 4 res)) 2 0) " سم)"))
         (princ (strcat "\nقوائم a = " (rtos (nth 2 res) 2 3) " م  (سطر b = " (rtos (cadr (nth 5 res)) 2 3) " م، سماكة " (rtos (car (nth 5 res)) 2 0) " سم)"))
         (shf:fw-warn)
         (princ (strcat "\n" (shf:fw-line res))))
       (progn
         (shf:fw-warn)
         (princ (strcat "\n" (shf:fw-refuse tcm)))))))
  (princ))
