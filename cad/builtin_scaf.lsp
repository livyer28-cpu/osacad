;;; ============================================================
;;; SCAF.LSP - Scaffolding / Formwork layout + BOQ
;;; Command: SCAF
;;; Types : Cuplock / Frame (H-frame) / Prop (telescopic steel props)
;;; Draws : supports, ledgers/braces, primary beams, secondary beams,
;;;         plywood sheets, section with levels, BOQ table + CSV
;;; Input : closed LWPOLYLINE (slab outline). Straight segments only.
;;; NOTE  : preliminary quantities - structural design must be checked.
;;; ============================================================
;;; =====================================================================
;;; LANGUAGE / LANGUE / اللغة  -  *OSALANG*
;;;   *OSALANG* is "ar", "en" or "fr".  The OSACAD app sets it from its
;;;   own language setting; a routine can read it with (getvar "OSALANG").
;;;   When it is absent - plain AutoCAD - every string falls back to
;;;   English and this file runs there unchanged.
;;;   Every user-facing string in this file goes through one helper:
;;;       (sc:t "English text" "النص العربي" "Texte français")
;;;   Numbers, formulas, layer names and the initget keyword tokens
;;;   (Cuplock Frame Prop Tour) are the same in all three languages.
;;; =====================================================================
(vl-load-com)

;;; ---- editable defaults (meters) ----
(setq *SC-PLY-T*   0.018   ; plywood thickness
      *SC-SEC-D*   0.080   ; secondary beam depth
      *SC-PRIM-D*  0.100   ; primary beam depth
      *SC-SHEET-X* 2.44    ; plywood length (laid along X)
      *SC-SHEET-Y* 1.22    ; plywood width  (laid along Y)
      *SC-LIFT*    1.50    ; max lift between cuplock ledger levels
      *SC-TOUR-EMIN* 0.10  ; EGB tower: min total jack extension (m) - confirm with EGB
      *SC-TOUR-EMAX* 0.60  ; EGB tower: max total jack extension (m) - confirm with EGB
      ;; level height of the "triangle 60" level: 0.60 + 0.15 = 0.75 by the catalog's own
      ;; dimension chain (p.4 drawing); the catalog TEXT says 0.85 -> CONFIRM WITH EGB
      *SC-TOUR-L2* 0.75)

;;; EGB tower 1500x1500: allowable load per leg (daN) by tower height (m)
;;; source: EGB fiche, APAVE approval CTC 52.2026
(setq *SC-TOUR-LOAD*
  '((3 3700) (4 3600) (5 3500) (6 3300) (7 3100) (8 3000) (9 2900) (10 2800) (11 2700) (12 2600)))

;;; prop table: (min-height max-height name)  <- EDIT to match your supplier
(setq *SC-PROPS*
  '((1.10 1.80 "Steel prop 1.10-1.80" "دعامة معدنية 1.10-1.80" "Étaie métallique 1.10-1.80")
    (1.75 3.10 "Steel prop 1.75-3.10" "دعامة معدنية 1.75-3.10" "Étaie métallique 1.75-3.10")
    (2.00 3.60 "Steel prop 2.00-3.60" "دعامة معدنية 2.00-3.60" "Étaie métallique 2.00-3.60")
    (2.50 4.50 "Steel prop 2.50-4.50" "دعامة معدنية 2.50-4.50" "Étaie métallique 2.50-4.50")
    (3.00 5.50 "Steel prop 3.00-5.50" "دعامة معدنية 3.00-5.50" "Étaie métallique 3.00-5.50")))

;;; ---------------- helpers ----------------
;;; language helper: English / Arabic / French, English when *OSALANG* is absent
(defun sc:t (en ar fr)
  (if (= *OSALANG* "ar") ar (if (= *OSALANG* "fr") fr en)))

(defun sc:ask (msg def / v)
  (setq v (getreal (strcat "\n" msg " <" (rtos def 2 3) ">: ")))
  (if v v def))

(defun sc:mk-layer (name col)
  (if (not (tblsearch "LAYER" name))
    (entmake (list '(0 . "LAYER") '(100 . "AcDbSymbolTableRecord")
                   '(100 . "AcDbLayerTableRecord") (cons 2 name) '(70 . 0) (cons 62 col)))))

(defun sc:layers ()
  (foreach l '(("SC-SUPPORT" 1) ("SC-LEDGER" 8) ("SC-PRIMARY" 5) ("SC-SECONDARY" 3)
               ("SC-PLY" 2) ("SC-TEXT" 7) ("SC-SECTION" 6))
    (sc:mk-layer (car l) (cadr l))))

(defun sc:line (p1 p2 lay)
  (entmake (list '(0 . "LINE") (cons 8 lay) (cons 10 p1) (cons 11 p2))))

(defun sc:circ (p r lay)
  (entmake (list '(0 . "CIRCLE") (cons 8 lay) (cons 10 p) (cons 40 r))))

(defun sc:rect (x1 y1 x2 y2 lay)
  (entmake (list '(0 . "LWPOLYLINE") '(100 . "AcDbEntity") (cons 8 lay)
                 '(100 . "AcDbPolyline") '(90 . 4) '(70 . 1)
                 (list 10 x1 y1) (list 10 x2 y1) (list 10 x2 y2) (list 10 x1 y2))))

(defun sc:text (p h str lay)
  (entmake (list '(0 . "TEXT") (cons 8 lay) (cons 10 p) (cons 40 h) (cons 1 str) '(50 . 0.0))))

(defun sc:lvl (v) (strcat (if (>= v 0) "+" "") (rtos v 2 3)))

(defun sc:fmt (q) (if (= (type q) 'INT) (itoa q) (rtos q 2 2)))

(defun sc:add (nm q un)
  (setq *sc-boq* (cons (list nm q un) *sc-boq*)))

(defun sc:verts (en / r)
  (foreach d (entget en)
    (if (= (car d) 10) (setq r (cons (list (cadr d) (caddr d)) r))))
  (reverse r))

;; point in polygon (ray casting)
(defun sc:inpoly (pt pts / x y c j p2)
  (setq x (car pt) y (cadr pt) c nil j (last pts))
  (foreach p1 pts
    (setq p2 j)
    (if (and (not (eq (> (cadr p1) y) (> (cadr p2) y)))
             (< x (+ (car p1)
                     (/ (* (- y (cadr p1)) (- (car p2) (car p1)))
                        (- (cadr p2) (cadr p1))))))
      (setq c (not c)))
    (setq j p1))
  c)

;; inside OR within tolerance of the boundary
(defun sc:near (p pts tol / x y)
  (setq x (car p) y (cadr p))
  (or (sc:inpoly p pts)
      (sc:inpoly (list (+ x tol) y) pts) (sc:inpoly (list (- x tol) y) pts)
      (sc:inpoly (list x (+ y tol)) pts) (sc:inpoly (list x (- y tol)) pts)))

;; equal bays not exceeding step
(defun sc:grid (a b step / n d i r)
  (setq n (max 1 (fix (+ 0.9999 (/ (- b a) step))))
        d (/ (- b a) n) i 0)
  (repeat (1+ n)
    (setq r (cons (+ a (* i d)) r) i (1+ i)))
  (reverse r))

;; first/last inside points along a vertical line
(defun sc:chord (x y0 y1 pts step / y a b)
  (setq y y0)
  (while (<= y y1)
    (if (sc:inpoly (list x y) pts)
      (progn (if (null a) (setq a y)) (setq b y)))
    (setq y (+ y step)))
  (if a (list a b)))

;; greedy standard lengths, n in half-meters -> list of (len-in-half-m . count)
(defun sc:comp (n / r k)
  (foreach L '(6 5 4 3 2 1)
    (setq k (/ n L))
    (if (> k 0) (setq r (cons (cons L k) r) n (- n (* k L)))))
  (reverse r))

;; EGB tower: choose levels (a x 1.00 m, b x *SC-TOUR-L2* m, c x 0.60 m) + fixed 0.25 m
;; (2 x 12.5 cm) + jack extension within [emin,emax]. Fewest levels wins.
;; returns (a b c ext) or nil
(defun sc:tour (hs emin emax / a b c L ext n sc best bsc)
  (setq a 0)
  (while (<= a 14)
    (setq b 0)
    (while (<= b 3)
      (setq c 0)
      (while (<= c 3)
        (setq L (+ (* a 1.0) (* b *SC-TOUR-L2*) (* c 0.60))
              ext (- hs 0.25 L))
        (if (and (> (+ a b c) 0) (>= ext (- emin 1e-6)) (<= ext (+ emax 1e-6)))
          (progn
            (setq n (+ a b c)
                  sc (+ (* n 10.0) (abs (- ext (* 0.5 (+ emin emax))))))
            (if (or (null bsc) (< sc bsc)) (setq bsc sc best (list a b c ext)))))
        (setq c (1+ c)))
      (setq b (1+ b)))
    (setq a (1+ a)))
  best)

;; tower centres: posts are +-0.75 m from centre; outer posts on the slab edge
(defun sc:tgrid (a b pitch u / inner n d i r)
  (setq inner (- b a (* 1.5 u)))
  (if (< inner (* 1.6 u))
    (list (* 0.5 (+ a b)))
    (progn
      (setq n (max 1 (fix (+ 0.9999 (/ inner pitch)))))
      (while (and (> n 1) (< (/ inner n) (* 1.6 u))) (setq n (1- n)))
      (setq d (/ inner n) i 0)
      (repeat (1+ n)
        (setq r (cons (+ a (* 0.75 u) (* i d)) r) i (1+ i)))
      (reverse r))))

;; allowable load per leg (daN) - height rounded UP to next whole meter
(defun sc:allow (h)
  (cadr (assoc (min 12 (max 3 (fix (+ 0.9999 h)))) *SC-TOUR-LOAD*)))

;;; ---------------- main command ----------------
(defun c:SCAF ( / en verts xs ys xmin xmax ymin ymax area ins u typ base tops ts soff
                  plyt secd prid hs dsp sx sy ss gx gy tol rows rowx nsup ncols
                  bayx bayy lv n ext comp tiers ptype ok plen nprim slen nsec gx2 xt ch e
                  shx shy nx ny ix iy x1 y1 x2 y2 nin full cut th zy x0 s zpb f path pre nm
                  i r1 r2 xa xb yy ysec c k p
                  tcomp qform qlive qv pleg allow nt dx dy)
  (setq *sc-boq* nil)
  (setq en (car (entsel (sc:t "\nSelect slab outline (closed polyline): " "\nاختر حدود البلاطة (Polyline مغلق): " "\nSélectionnez le contour de la dalle (polyligne fermée) : "))))
  (cond
    ((null en) (princ (sc:t "\nNothing selected." "\nلم يتم اختيار أي شيء." "\nAucune sélection.")))
    ((/= (cdr (assoc 0 (entget en))) "LWPOLYLINE")
     (princ (sc:t "\nPlease select a LWPOLYLINE." "\nمن فضلك اختر LWPOLYLINE." "\nSélectionnez une LWPOLYLINE.")))
    (T
     ;; ---- inputs ----
     (setq ins (getvar "INSUNITS")
           u (cond ((= ins 6) 1.0) ((= ins 5) 100.0) ((= ins 4) 1000.0) (T 100.0)))
     (setq u (sc:ask (sc:t "Drawing units per 1 meter (1=m, 100=cm, 1000=mm)" "وحدات الرسم لكل 1 m (1=m, 100=cm, 1000=mm)" "Unités de dessin pour 1 m (1=m, 100=cm, 1000=mm)") u))
     (initget "Cuplock Frame Prop Tour")
     (setq typ (getkword (sc:t "\nScaffold type [Cuplock/Frame/Prop/Tour(EGB)] <Cuplock>: " "\nنوع السقالة [Cuplock/Frame/Prop/Tour(EGB)] <Cuplock>: " "\nType d'étaiement [Cuplock/Frame/Prop/Tour(EGB)] <Cuplock>: ")))
     (if (null typ) (setq typ "Cuplock"))
     (setq base (sc:ask (sc:t "Level of floor under scaffold (m)" "منسوب الأرضية أسفل السقالة (m)" "Niveau du sol sous l'étaiement (m)") 0.0)
           tops (sc:ask (sc:t "Top-of-slab level (m)" "منسوب أعلى البلاطة (m)" "Niveau du dessus de dalle (m)") 3.20)
           ts   (sc:ask (sc:t "Slab thickness (m)" "سُمك البلاطة (m)" "Épaisseur de la dalle (m)") 0.20)
           soff (- tops ts)
           plyt (sc:ask (sc:t "Plywood thickness (m)" "سُمك الأبلكاش (m)" "Épaisseur du contreplaqué (m)") *SC-PLY-T*)
           secd (sc:ask (sc:t "Secondary beam depth (m)" "عمق الكمرة الثانوية (m)" "Hauteur de la poutrelle secondaire (m)") *SC-SEC-D*)
           prid (sc:ask (sc:t "Primary beam depth (m)" "عمق الكمرة الرئيسية (m)" "Hauteur de la poutre principale (m)") *SC-PRIM-D*)
           hs   (- soff base plyt secd prid))
     (setq dsp (cond ((<= ts 0.20) 1.20) ((<= ts 0.30) 1.00) (T 0.75)))
     (if (= typ "Tour")
       (progn
         (setq dsp 3.0
               qform (sc:ask (sc:t "Formwork self-weight (kN/m2)" "وزن الفرم الذاتي (kN/m2)" "Poids propre du coffrage (kN/m2)") 0.5)
               qlive (sc:ask (sc:t "Construction live load (kN/m2)" "الحمل الحي للتنفيذ (kN/m2)" "Charge d'exploitation de chantier (kN/m2)") 1.5))
         (princ (sc:t "\nTour: spacings are tower centre-to-centre (min 1.60 m); primary beams run on both post lines of each tower." "\nTour: المسافات بين مراكز الأبراج (الحد الأدنى 1.60 m)، والكمرات الرئيسية على خطي القوائم في كل برج." "\nTour : espacements entre axes des tours (mini 1.60 m) ; les poutres principales portent sur les deux files de montants de chaque tour."))))
     (setq sx (sc:ask (sc:t "Support spacing along X (m)" "تباعد الدعامات في اتجاه X (m)" "Espacement des appuis selon X (m)") dsp)
           sy (sc:ask (sc:t "Primary beam spacing along Y (m)" "تباعد الكمرات الرئيسية في اتجاه Y (m)" "Espacement des poutres principales selon Y (m)") dsp)
           ss (sc:ask (sc:t "Secondary beam spacing (m)" "تباعد الكمرات الثانوية (m)" "Espacement des poutrelles secondaires (m)") 0.30))
     (if (= typ "Frame") (setq sx (max sx 1.30)))
     (if (= typ "Tour") (setq sx (max sx 1.6) sy (max sy 1.6)))

     ;; ---- validate height / system ----
     (setq ok T)
     (cond
       ((and (= typ "Cuplock") (< hs 0.8)) (setq ok nil))
       ((and (= typ "Frame") (< hs 2.0)) (setq ok nil))
       ((= typ "Tour")
        (setq tcomp (sc:tour hs *SC-TOUR-EMIN* *SC-TOUR-EMAX*))
        (if (or (null tcomp) (> hs 12.0)) (setq ok nil)))
       ((= typ "Prop")
        (foreach p *SC-PROPS*
          (if (and (null ptype) (<= (car p) hs) (>= (cadr p) hs)) (setq ptype p)))
        (if (null ptype) (setq ok nil))))
     (if (not ok)
       (princ (strcat (sc:t "\nSupport height Hs = " "\nارتفاع الدعم Hs = " "\nHauteur d'étaiement Hs = ") (rtos hs 2 3)
                      (sc:t " m is outside the range of the selected system. Change type/levels." " m خارج مدى النظام المختار. غيّر النوع أو المستويات." " m est hors de la plage du système choisi. Changez le type ou les niveaux.")))
       (progn
         (command "_.UNDO" "_BEGIN")
         (sc:layers)
         ;; ---- geometry ----
         (setq verts (sc:verts en)
               xs (mapcar 'car verts) ys (mapcar 'cadr verts)
               xmin (apply 'min xs) xmax (apply 'max xs)
               ymin (apply 'min ys) ymax (apply 'max ys)
               area (/ (vla-get-area (vlax-ename->vla-object en)) (* u u))
               th (max (* 0.12 u) (/ (max (- xmax xmin) (- ymax ymin)) 120.0)))

         ;; ---- support grid ----
         (if (= typ "Tour")
           (setq gx (sc:tgrid xmin xmax (* sx u) u)
                 gy (sc:tgrid ymin ymax (* sy u) u)
                 tol (* 0.75 u))
           (setq gx (sc:grid xmin xmax (* sx u))
                 gy (sc:grid ymin ymax (* sy u))
                 tol (* 0.15 u)))
         (setq rows nil)
         (foreach y gy
           (setq rowx nil)
           (foreach x gx
             (if (sc:near (list x y) verts tol) (setq rowx (cons x rowx))))
           (if rowx (setq rows (cons (list y (reverse rowx)) rows))))
         (setq rows (reverse rows) nsup 0 bayx 0 bayy 0)
         (foreach r rows
           (setq nsup (+ nsup (length (cadr r)))
                 bayx (+ bayx (max 0 (1- (length (cadr r)))))))
         (setq i 0)
         (while (< (1+ i) (length rows))
           (setq r1 (nth i rows) r2 (nth (1+ i) rows))
           (foreach x (cadr r1)
             (if (member x (cadr r2))
               (progn
                 (setq bayy (1+ bayy))
                 (if (and (/= typ "Prop") (/= typ "Tour"))
                   (sc:line (list x (car r1)) (list x (car r2))
                            (if (= typ "Cuplock") "SC-LEDGER" "SC-SUPPORT"))))))
           (setq i (1+ i)))
         (setq ncols (length (vl-remove-if-not
                               '(lambda (x) (vl-some '(lambda (r) (member x (cadr r))) rows))
                               gx)))

         ;; draw supports
         (foreach r rows
           (foreach x (cadr r)
             (cond
               ((= typ "Frame")
                (sc:circ (list (- x (* 0.6 u)) (car r)) (* 0.04 u) "SC-SUPPORT")
                (sc:circ (list (+ x (* 0.6 u)) (car r)) (* 0.04 u) "SC-SUPPORT")
                (sc:line (list (- x (* 0.6 u)) (car r)) (list (+ x (* 0.6 u)) (car r)) "SC-SUPPORT"))
               ((= typ "Tour")
                (sc:rect (- x (* 0.75 u)) (- (car r) (* 0.75 u))
                         (+ x (* 0.75 u)) (+ (car r) (* 0.75 u)) "SC-SUPPORT")
                (foreach dx '(-0.75 0.75)
                  (foreach dy '(-0.75 0.75)
                    (sc:circ (list (+ x (* dx u)) (+ (car r) (* dy u))) (* 0.05 u) "SC-SUPPORT")))
                (sc:line (list (- x (* 0.75 u)) (- (car r) (* 0.75 u)))
                         (list (+ x (* 0.75 u)) (+ (car r) (* 0.75 u))) "SC-LEDGER"))
               ((= typ "Prop")
                (sc:circ (list x (car r)) (* 0.06 u) "SC-SUPPORT")
                (sc:circ (list x (car r)) (* 0.03 u) "SC-SUPPORT"))
               (T (sc:circ (list x (car r)) (* 0.05 u) "SC-SUPPORT")))))

         ;; ---- primary beams (along X, on each support row) ----
         (setq plen 0.0 nprim 0)
         (foreach r rows
           (setq xa (car (cadr r)) xb (last (cadr r)))
           (if (= typ "Tour")
             ;; two primary lines per tower row (on the 2 post lines), +0.2 m past outer posts
             (foreach dy '(-0.75 0.75)
               (sc:line (list (- xa (* 0.95 u)) (+ (car r) (* dy u)))
                        (list (+ xb (* 0.95 u)) (+ (car r) (* dy u))) "SC-PRIMARY")
               (setq plen (+ plen (/ (- xb xa) u) 1.9) nprim (1+ nprim)))
             (progn
               (sc:line (list (- xa (* 0.2 u)) (car r)) (list (+ xb (* 0.2 u)) (car r)) "SC-PRIMARY")
               (setq plen (+ plen (/ (- xb xa) u) 0.4) nprim (1+ nprim)))))

         ;; ---- secondary beams (along Y) ----
         (setq gx2 (sc:grid xmin xmax (* ss u)) slen 0.0 nsec 0 e (* 0.02 u))
         (foreach x gx2
           (setq xt (cond ((equal x xmin 1e-6) (+ x e))
                          ((equal x xmax 1e-6) (- x e))
                          (T x)))
           (setq ch (sc:chord xt ymin ymax verts (* 0.05 u)))
           (if (and ch (> (- (cadr ch) (car ch)) (* 0.1 u)))
             (progn
               (sc:line (list x (car ch)) (list x (cadr ch)) "SC-SECONDARY")
               (setq slen (+ slen (/ (- (cadr ch) (car ch)) u)) nsec (1+ nsec)))))

         ;; ---- plywood ----
         (setq shx (* *SC-SHEET-X* u) shy (* *SC-SHEET-Y* u)
               nx (fix (+ 0.9999 (/ (- xmax xmin) shx)))
               ny (fix (+ 0.9999 (/ (- ymax ymin) shy)))
               full 0 cut 0 iy 0)
         (repeat ny
           (setq ix 0)
           (repeat nx
             (setq x1 (+ xmin (* ix shx)) y1 (+ ymin (* iy shy))
                   x2 (+ x1 shx) y2 (+ y1 shy) nin 0)
             (foreach fx '(0.02 0.25 0.5 0.75 0.98)
               (foreach fy '(0.02 0.25 0.5 0.75 0.98)
                 (if (sc:inpoly (list (+ x1 (* fx shx)) (+ y1 (* fy shy))) verts)
                   (setq nin (1+ nin)))))
             (cond
               ((= nin 25) (setq full (1+ full)) (sc:rect x1 y1 x2 y2 "SC-PLY"))
               ((> nin 0)  (setq cut (1+ cut))  (sc:rect x1 y1 x2 y2 "SC-PLY")))
             (setq ix (1+ ix)))
           (setq iy (1+ iy)))

         ;; ---- BOQ per system ----
         (cond
           ((= typ "Cuplock")
            (setq n (fix (/ (- hs 0.30) 0.5))
                  ext (- hs (* 0.5 n))
                  lv (1+ (fix (+ 0.999 (/ (* 0.5 n) *SC-LIFT*))))
                  comp (sc:comp n))
            (foreach c comp
              (sc:add (strcat (sc:t "Cuplock standard " "قائم كابلوك " "Montant Cuplock ") (rtos (* 0.5 (car c)) 2 1) " m")
                      (* nsup (cdr c)) (sc:t "pcs" "قطعة" "pcs")))
            (sc:add (strcat (sc:t "Cuplock ledger X " "مدادة كابلوك X " "Lisse Cuplock X ") (rtos sx 2 2) " m") (* bayx lv) (sc:t "pcs" "قطعة" "pcs"))
            (sc:add (strcat (sc:t "Cuplock ledger Y " "مدادة كابلوك Y " "Lisse Cuplock Y ") (rtos sy 2 2) " m") (* bayy lv) (sc:t "pcs" "قطعة" "pcs"))
            (sc:add (sc:t "Diagonal brace (1 per 4 bays per lift)" "تقوية مائلة (1 لكل 4 فتحات لكل دور)" "Diagonale (1 pour 4 baies par niveau)")
                    (* (max 1 (1- lv)) (fix (+ 0.999 (/ (+ bayx bayy) 4.0)))) (sc:t "pcs" "قطعة" "pcs"))
            (sc:add (sc:t "Base jack" "جاك سفلي" "Vérin de pied") nsup (sc:t "pcs" "قطعة" "pcs"))
            (sc:add (sc:t "U-head jack" "جاك علوي U-head" "Fourche de tête") nsup (sc:t "pcs" "قطعة" "pcs")))
           ((= typ "Frame")
            (setq tiers (fix (/ (- hs 0.30) 1.70))
                  ext (- hs (* 1.7 tiers)))
            (sc:add (sc:t "H-frame 1.20 x 1.70" "إطار H 1.20 x 1.70" "Portique H 1.20 x 1.70") (* nsup tiers) (sc:t "pcs" "قطعة" "pcs"))
            (sc:add (sc:t "Cross brace" "تقوية متقاطعة" "Croisillon") (* 2 (- nsup ncols) tiers) (sc:t "pcs" "قطعة" "pcs"))
            (sc:add (sc:t "Joint pin" "وصلة توصيل (بن)" "Broche d'assemblage") (* 2 nsup (max 0 (1- tiers))) (sc:t "pcs" "قطعة" "pcs"))
            (sc:add (sc:t "Base jack" "جاك سفلي" "Vérin de pied") (* 2 nsup) (sc:t "pcs" "قطعة" "pcs"))
            (sc:add (sc:t "U-head jack" "جاك علوي U-head" "Fourche de tête") (* 2 nsup) (sc:t "pcs" "قطعة" "pcs")))
           ((= typ "Tour")
            (setq nt nsup ext (nth 3 tcomp))
            (sc:add (sc:t "Towers 1.50 x 1.50" "أبراج 1.50 x 1.50" "Tours 1.50 x 1.50") nt (sc:t "towers" "برج" "tours"))
            (sc:add (sc:t "Base jack (verin de pied)" "جاك سفلي (verin de pied)" "Vérin de pied") (* 4 nt) (sc:t "pcs" "قطعة" "pcs"))
            (sc:add (sc:t "U-head (fourche de tete)" "رأس U (fourche de tete)" "Fourche de tête") (* 4 nt) (sc:t "pcs" "قطعة" "pcs"))
            (sc:add (sc:t "Rattrapage 1.50 m (2 base + 2 top)" "وصلة تعويض 1.50 m (2 سفلي + 2 علوي)" "Rattrapage 1.50 m (2 en pied + 2 en tête)") (* 4 nt) (sc:t "pcs" "قطعة" "pcs"))
            (sc:add (sc:t "Diagonale 2.121 m (1 base + 1 top)" "تقوية مائلة 2.121 m (1 سفلي + 1 علوي)" "Diagonale 2.121 m (1 en pied + 1 en tête)") (* 2 nt) (sc:t "pcs" "قطعة" "pcs"))
            (if (> (car tcomp) 0)
              (sc:add (sc:t "Triangle 85 (level 1.00 m)" "مثلث 85 (منسوب 1.00 m)" "Triangle 85 (niveau 1.00 m)") (* 4 nt (car tcomp)) (sc:t "pcs" "قطعة" "pcs")))
            (if (> (cadr tcomp) 0)
              (sc:add (strcat (sc:t "Triangle 60 (level " "مثلث 60 (منسوب " "Triangle 60 (niveau ") (rtos *SC-TOUR-L2* 2 2) " m)")
                      (* 4 nt (cadr tcomp)) (sc:t "pcs" "قطعة" "pcs")))
            (if (> (caddr tcomp) 0)
              (sc:add (sc:t "Triangle 45 (level 0.60 m)" "مثلث 45 (منسوب 0.60 m)" "Triangle 45 (niveau 0.60 m)") (* 4 nt (caddr tcomp)) (sc:t "pcs" "قطعة" "pcs")))
            ;; load check vs EGB fiche (1 kN = 100 daN)
            (setq qv (+ (* 25.0 ts) qform qlive)
                  pleg (* 100.0 (/ (* qv sx sy) 4.0))
                  allow (sc:allow hs))
            (sc:add (sc:t "Load per leg (service)" "الحمل على القائمة (خدمة)" "Charge par montant (service)") pleg "daN")
            (sc:add (sc:t "Allowable per leg (EGB fiche)" "المسموح على القائمة (EGB)" "Charge maximale admissible par montant (fiche EGB)") (float allow) "daN")
            (sc:add (sc:t "Leg utilization" "نسبة استغلال القائمة" "Taux d'utilisation du montant") (* 100.0 (/ pleg allow)) "%")
            (if (> pleg allow)
              (princ (sc:t "\n*** WARNING: load per leg exceeds EGB allowable - reduce tower pitch ***" "\n*** تحذير: الحمل على القائمة يتجاوز المسموح حسب EGB - قلّل تباعد الأبراج ***" "\n*** ATTENTION : la charge par montant dépasse la charge maximale admissible EGB - réduisez l'espacement des tours ***")))
            (if (< hs 3.0)
              (princ (sc:t "\n*** NOTE: tower height is below the 3 m catalog minimum ***" "\n*** ملاحظة: ارتفاع البرج أقل من الحد الأدنى 3 m في الكتالوج ***" "\n*** REMARQUE : hauteur de tour inférieure au minimum catalogue de 3 m ***"))))
           (T
            (setq ext 0.0)
            (sc:add (sc:t (caddr ptype) (nth 3 ptype) (nth 4 ptype)) nsup (sc:t "pcs" "قطعة" "pcs"))))
         (sc:add (strcat (sc:t "Primary beam lines (depth " "خطوط الكمرات الرئيسية (عمق " "Files de poutres principales (hauteur ") (rtos (* prid 100) 2 0) " cm)") nprim (sc:t "lines" "خط" "files"))
         (sc:add (sc:t "Primary beam total length (+0.4 m/line)" "طول الكمرات الرئيسية الكلي (+0.4 m لكل خط)" "Longueur totale des poutres principales (+0.4 m/file)") plen "m")
         (sc:add (strcat (sc:t "Secondary beam lines @" "خطوط الكمرات الثانوية @" "Files de poutrelles secondaires @") (rtos ss 2 2) " m") nsec (sc:t "lines" "خط" "files"))
         (sc:add (sc:t "Secondary beam total length" "طول الكمرات الثانوية الكلي" "Longueur totale des poutrelles secondaires") slen "m")
         (sc:add (strcat (sc:t "Plywood " "ألواح أبلكاش " "Contreplaqué ") (rtos (* plyt 1000) 2 0) (sc:t "mm full sheets" "mm كاملة" "mm panneaux entiers")) full (sc:t "pcs" "قطعة" "pcs"))
         (sc:add (strcat (sc:t "Plywood " "ألواح أبلكاش " "Contreplaqué ") (rtos (* plyt 1000) 2 0) (sc:t "mm cut sheets" "mm مقطوعة" "mm panneaux découpés")) cut (sc:t "pcs" "قطعة" "pcs"))
         (sc:add (sc:t "Plywood total sheets" "إجمالي ألواح الأبلكاش" "Total panneaux de contreplaqué") (+ full cut) (sc:t "pcs" "قطعة" "pcs"))
         (sc:add (sc:t "Formwork (slab soffit) area" "مساحة الفرم (باطن البلاطة)" "Surface de coffrage (sous-face dalle)") area "m2")
         (sc:add (sc:t "Plywood waste (approx)" "هالك الأبلكاش (تقريبي)" "Chutes de contreplaqué (approx.)")
                 (* 100.0 (/ (- (* (+ full cut) *SC-SHEET-X* *SC-SHEET-Y*) area)
                             (* (+ full cut) *SC-SHEET-X* *SC-SHEET-Y*)))
                 "%")
         (setq *sc-boq* (reverse *sc-boq*))

         ;; ---- titles ----
         (sc:text (list xmin (+ ymax (* 1.0 u))) (* 1.5 th)
                  (strcat (sc:t "SCAFFOLD LAYOUT - " "تخطيط السقالة - " "PLAN D'ÉTAIEMENT - ") (strcase typ) (sc:t "   grid " "   الشبكة " "   trame ") (rtos sx 2 2) " x "
                          (rtos sy 2 2) (sc:t " m   sec @" " m   ثانوي @" " m   sec. @") (rtos ss 2 2) " m") "SC-TEXT")
         (sc:text (list xmin (+ ymax (* 1.0 u) (* -2.0 th))) th
                  (strcat (sc:t "Base " "القاعدة " "Base ") (sc:lvl base) (sc:t "  Soffit " "  الباطن " "  Sous-face ") (sc:lvl soff) (sc:t "  Top slab " "  أعلى البلاطة " "  Dessus dalle ") (sc:lvl tops)
                          (sc:t "  Support height Hs=" "  ارتفاع الدعم Hs=" "  Hauteur d'étaiement Hs=") (rtos hs 2 3) (sc:t " m  jack ext=" " m  امتداد الجاك=" " m  course de vérin=") (rtos ext 2 2) " m")
                  "SC-TEXT")

         ;; ---- section with levels ----
         (setq zy (function (lambda (v) (+ ymin (* (- v base) u))))
               x0 (+ xmax (* 3.0 u)) s (* sy u) zpb (+ base hs))
         (sc:line (list (- x0 (* 0.5 u)) (funcall zy base))
                  (list (+ x0 s (* 0.5 u)) (funcall zy base)) "SC-SECTION")
         (foreach xp (list x0 (+ x0 s))
           (sc:rect (- xp (* 0.075 u)) (funcall zy base) (+ xp (* 0.075 u))
                    (+ (funcall zy base) (* 0.01 u)) "SC-SECTION")
           (sc:rect (- xp (* 0.024 u)) (funcall zy base) (+ xp (* 0.024 u)) (funcall zy zpb) "SC-SECTION")
           (sc:rect (- xp (* 0.04 u)) (funcall zy zpb) (+ xp (* 0.04 u)) (funcall zy (+ zpb prid)) "SC-SECTION"))
         (sc:rect (- x0 (* 0.3 u)) (funcall zy (+ zpb prid)) (+ x0 s (* 0.3 u))
                  (funcall zy (+ zpb prid secd)) "SC-SECTION")
         (sc:rect (- x0 (* 0.3 u)) (funcall zy (+ zpb prid secd)) (+ x0 s (* 0.3 u))
                  (funcall zy soff) "SC-SECTION")
         (sc:rect (- x0 (* 0.3 u)) (funcall zy soff) (+ x0 s (* 0.3 u)) (funcall zy tops) "SC-SECTION")
         (foreach it (list (list tops (sc:t "TOP OF SLAB" "أعلى البلاطة" "DESSUS DE DALLE") (+ (funcall zy tops) (* 0.5 th)))
                           (list soff (sc:t "SOFFIT / UNDERSIDE PLYWOOD" "الباطن / أسفل الأبلكاش" "SOUS-FACE / DESSOUS CONTREPLAQUÉ") (funcall zy soff))
                           (list (+ zpb prid) (sc:t "TOP OF PRIMARY BEAM" "أعلى الكمرة الرئيسية" "DESSUS DE POUTRE PRINCIPALE") (- (funcall zy soff) (* 2.5 th)))
                           (list zpb (sc:t "BOTTOM OF PRIMARY / U-HEAD" "أسفل الكمرة الرئيسية / U-head" "BAS DE POUTRE PRINCIPALE / FOURCHE") (funcall zy zpb))
                           (list base (sc:t "BASE LEVEL" "منسوب القاعدة" "NIVEAU DE BASE") (funcall zy base)))
           (sc:line (list (+ x0 s (* 0.3 u)) (funcall zy (car it)))
                    (list (+ x0 s (* 0.65 u)) (+ (caddr it) (* 0.5 th))) "SC-SECTION")
           (sc:text (list (+ x0 s (* 0.7 u)) (caddr it)) th
                    (strcat (sc:lvl (car it)) "  " (cadr it)) "SC-TEXT"))
         (sc:text (list x0 (- (funcall zy base) (* 2.0 th))) th (sc:t "SECTION (levels in m)" "قطاع (المناسيب بـ m)" "COUPE (niveaux en m)") "SC-TEXT")

         ;; ---- BOQ: command line + drawing + CSV ----
         (princ (sc:t "\n\n===== SCAFFOLD BOQ =====" "\n\n===== حصر كميات السقالة =====" "\n\n===== MÉTRÉ DE L'ÉTAIEMENT ====="))
         (setq yy (- ymin (* 3.0 u)))
         (sc:text (list xmin yy) (* 1.5 th) (sc:t "BILL OF QUANTITIES - SCAFFOLD / FORMWORK" "جدول الكميات - السقالة / الفرم" "MÉTRÉ - ÉTAIEMENT / COFFRAGE") "SC-TEXT")
         (setq yy (- yy (* 3.0 th)))
         (foreach it *sc-boq*
           (princ (strcat "\n" (car it) " : " (sc:fmt (cadr it)) " " (caddr it)))
           (sc:text (list xmin yy) th
                    (strcat (car it) " : " (sc:fmt (cadr it)) " " (caddr it)) "SC-TEXT")
           (setq yy (- yy (* 2.0 th))))
         (setq pre (getvar "DWGPREFIX") nm (getvar "DWGNAME")
               path (strcat pre (vl-filename-base nm) "_SCAF_BOQ.csv")
               f (open path "w"))
         (if (null f)
           (setq path (strcat (getenv "TEMP") "\\SCAF_BOQ.csv") f (open path "w")))
         (if f
           (progn
             (write-line (sc:t "Item,Qty,Unit" "البند,الكمية,الوحدة" "Article,Qté,Unité") f)
             (foreach it *sc-boq*
               (write-line (strcat (car it) "," (sc:fmt (cadr it)) "," (caddr it)) f))
             (close f)
             (princ (strcat (sc:t "\n\nCSV saved: " "\n\nتم حفظ ملف CSV: " "\n\nFichier CSV enregistré : ") path))))
         (command "_.UNDO" "_END")
         (princ (strcat (sc:t "\nSupports: " "\nعدد الدعامات: " "\nAppuis : ") (itoa nsup) (sc:t "   Hs = " "   ارتفاع الدعم Hs = " "   Hs = ") (rtos hs 2 3) " m")))))) 
  (princ))

(princ (sc:t "\nSCAF loaded. Type SCAF to start." "\nتم تحميل SCAF. اكتب SCAF للبدء." "\nSCAF chargé. Tapez SCAF pour démarrer."))
(princ)
