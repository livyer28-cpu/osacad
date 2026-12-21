;;; DALL / DIMALL - dimension every LINE and LWPOLYLINE segment with aligned dimensions.
;;; Osama 2026-12-07 (Telegram 72450588, 72462060, 72469745, 72526237):
;;;   - a segment shorter than *MINLEN* drawing units is NOT dimensioned. *MINLEN* is
;;;     automatic by default (*MINLENFRAC* of the longest segment), so a drawing in metres
;;;     or a small drawing is never left with "nothing dimensioned" (Osama 2026-12-09: a
;;;     fixed 130 skipped all 739 segments of a drawing whose longest side was 76);
;;;   - tables are skipped: segments on table/schedule layers, and optionally grid-like
;;;     crossed segments (see *TBLCROSS*);
;;;   - a dimension text must not land on the drawing's existing texts: the offset is
;;;     stepped out until the text position is free, and the segment is skipped if no
;;;     position is free (dimension texts are not checked against each other - that
;;;     check costs too much on big drawings);
;;;   - the summary says exactly what was found and skipped, and when nothing is
;;;     dimensioned it prints why: the longest segment vs *MINLEN* (usually the
;;;     drawing units), or that no lines/polylines exist in Model space;
;;;   - big drawings: the existing texts sit in a grid index, so a segment only checks
;;;     the handful of texts near it, not every text in the drawing (tested with
;;;     2400 segments + 1300 texts; the plain loop hit the step limit there).
;;; All thresholds are the editable variables right below, in drawing units.
;;; (The global is named *MINLEN*, not MINLEN: a local called minlen inside dimall would
;;; shadow a plain MINLEN and the threshold would read nil. And the loop variable below is
;;; called seg, never sg: symbols are case-insensitive, so sg would BE the SG grid and the
;;; crossing check would read the current segment as the grid. Both tested in the engine.)

(setq *MINLEN* nil)     ; minimum length to dimension, in drawing units. nil = automatic: *MINLENFRAC* of the drawing's longest segment. Set a number (e.g. 130.0) to fix it yourself.
(setq *MINLENFRAC* 0.005) ; automatic minimum as a fraction of the longest segment (0.005 = 0.5%). Ignored when *MINLEN* is a number.
(setq *MINLENMED* 0.25)   ; RC73x: automatic minimum = this fraction of the MEDIAN segment length (see below).
(setq *TXTMED* 0.05)      ; RC73x: when the drawing has no dimstyle, dimension text height = this fraction of the median segment   ; RC73x: automatic minimum = this fraction of the MEDIAN segment length. Ignored when *MINLEN* is a number.
(setq *TBLLAYERS* (list "جدول" "TABLE" "SCHED"))  ; layer-name fragments = table; matched case-insensitively (Arabic as-is). Edit for your layer names.
(setq *TBLCROSS* nil)   ; T = also skip segments crossed at interior points by >= *MAXCROSS* other segments (table grids not on a table-named layer). Uses a grid index too, but still extra work: off by default.
(setq *MAXCROSS* 2)     ; crossings that mark a grid/table segment when *TBLCROSS* is T
(setq *DIMBASE* 1.0)    ; RC74x: first offset above the line = this x the dimension text height (readable, never zero)
(setq *DIMSTEP* 1.2)    ; RC74x: each further candidate moves out by this x the text height
(setq *TXTMAX* 6)       ; RC74x: candidates per segment; the furthest is *DIMBASE* + (*TXTMAX* - 1) x *DIMSTEP* = 7 text heights
(setq *TXTHF* 0.07)     ; dimension text height estimate = this factor x segment length (the app's default); used only for the overlap box

(setq *DEDUPE* nil)    ; T = a segment drawn twice (same two end points, either direction) is dimensioned once. OFF by default (the owner, 2026-12-16): a side drawn twice is two sides in the takeoff, and skipping one of them is a number that reaches him wrong. Turn it on with (setq *DEDUPE* T).
(setq *SKIPDIM* T)     ; T = a segment that already carries the same dimension is not dimensioned again
(setq *DIMTOLFRAC* 0.001) ; match tolerance for *SKIPDIM*, as a fraction of the median segment length
(setq *DIMTOL* 0.0)    ; set at run time from *DIMTOLFRAC* x median segment length
(setq *DIMLAYERS* (list "DIM"))  ; layer-name fragments that hold dimensions; their linework is never dimensioned again
(setq *DIMPT* nil)     ; dimensioned points already in the drawing (x1 y1 x2 y2 measurement)
(setq *DIMLINE* nil)   ; extension lines of exploded dimensions already in the drawing
(setq *DIMBL* nil)     ; the same lines, bucketed by x (64 buckets) so the per-segment match is not a full scan
(setq *DIMPTB* nil)    ; dimensioned points, bucketed by x
(setq *DXMIN* 0.0)     ; x of bucket 0
(setq *DXSPAN* 1.0)    ; drawing width covered by the 64 buckets
(setq *NBUCK* 256)
(setq *DIMOVL* nil)    ; (slow: about 9 s per 3000 segments, grows with the square) T = a new dimension text also avoids the dimension texts this run already placed
(setq *DTG* nil)       ; working grid of boxes (existing texts, plus placed dimension texts when *DIMOVL*)

;;; RC74x: is this segment already dimensioned?  DIMALIGNED here draws an exploded
;;; dimension on layer DIM: two extension lines running PERPENDICULAR from the segment's
;;; own two end points out to the dimension line, the dimension line itself, two arrow
;;; strokes and a text. The extension lines' supporting lines pass through the measured
;;; points exactly, so a segment is already dimensioned when a dim-layer line perpendicular
;;; to it passes through one end and another (or the same) passes through the other end.
;;; Real DIMENSION entities are matched by their measured points, which are the same points.
(defun dimbid (x / b)
  (setq b (fix (* *NBUCK* (/ (- x *DXMIN*) *DXSPAN*))))
  (if (< b 0) 0 (if (> b (1- *NBUCK*)) (1- *NBUCK*) b)))
(defun dimbput (L b v / c)
  (setq c (assoc b L))
  (if c (subst (cons b (cons v (cdr c))) c L) (cons (cons b (list v)) L)))
(defun dimbget (L b) (cdr (assoc b L)))

(defun dimnear (p dx dy d / hit r ax ay bx by lx ly ll b bk bl)
  (setq hit nil b (dimbid (car p)))
  (foreach bk (list (1- b) b (1+ b))
    (if (and (not hit) (setq bl (dimbget *DIMBL* bk)))
      (foreach r bl
        (if (not hit)
          (progn
            (setq ax (nth 0 r) ay (nth 1 r) bx (nth 2 r) by (nth 3 r)
                  lx (- bx ax) ly (- by ay) ll (sqrt (+ (* lx lx) (* ly ly))))
            (if (and (> ll 1.000000e-9)
                     (< (/ (abs (+ (* lx dx) (* ly dy))) ll d) 0.001)
                     (< (/ (abs (- (* lx (- (cadr p) ay)) (* ly (- (car p) ax)))) ll) *DIMTOL*))
              (setq hit T)))))))
  hit)

(defun dimtouched (p1 p2 / dx dy d hit r)
  (setq dx (- (car p2) (car p1)) dy (- (cadr p2) (cadr p1)) d (distance p1 p2) hit nil)
  (if (and (> d 1.000000e-9) (or *DIMPTB* *DIMBL*))
    (progn
      (foreach bk (list (1- (dimbid (car p1))) (dimbid (car p1)) (1+ (dimbid (car p1))))
        (foreach r (dimbget *DIMPTB* bk)
          (if (and (not hit) (< (distance p1 (list (nth 0 r) (nth 1 r))) *DIMTOL*)
                          (< (distance p2 (list (nth 2 r) (nth 3 r))) *DIMTOL*))
            (setq hit T))
          (if (and (not hit) (< (distance p1 (list (nth 2 r) (nth 3 r))) *DIMTOL*)
                          (< (distance p2 (list (nth 0 r) (nth 1 r))) *DIMTOL*))
            (setq hit T))))
      (if (not hit) (setq hit (and (dimnear p1 dx dy d) (dimnear p2 dx dy d))))))
  hit)

(defun dimminlen () *MINLEN*)
;;; RC74x: is this layer one that holds dimensions?  DIMALIGNED here draws an exploded
;;; dimension (lines + text on layer DIM), so those lines must not be dimensioned again.
(defun dimlayer (lay / r hit)
  (setq hit nil)
  (foreach r *DIMLAYERS*
    (if (and (not hit) lay (wcmatch (strcase lay) (strcase (strcat "*" r "*")))) (setq hit T)))
  hit)
;;; RC73x: median of a list of lengths (robust scale; the longest segment is not a scale)
(defun dimmedian (L)
  (if L (progn (setq L (vl-sort L '<)) (nth (/ (length L) 2) L)) 0.0))
;;; RC73x: real dimension text height: the drawing's dimstyle, or one derived from the drawing
(defun dimtxth (med / tx sc)
  (setq tx (getvar "DIMTXT") sc (getvar "DIMSCALE"))
  (if (and (numberp tx) (numberp sc) (> tx 0.0))
    (* tx (if (> sc 0.0) sc 1.0))
    (progn
      (setq tx (* *TXTMED* (if (> med 0.0) med 1.0)))
      (setvar "DIMTXT" tx)
      (if (not (numberp (getvar "DIMASZ"))) (setvar "DIMASZ" (* 0.5 tx)))
      tx)))

;;; normalised key of a segment: the lower end point first, 3 decimals
(defun segkey (p1 p2 / a b)
  (if (or (< (car p1) (car p2)) (and (= (car p1) (car p2)) (<= (cadr p1) (cadr p2))))
    (setq a p1 b p2) (setq a p2 b p1))
  (strcat (rtos (car a) 2 3) "," (rtos (cadr a) 2 3) "|" (rtos (car b) 2 3) "," (rtos (cadr b) 2 3)))

;;; T when the layer name looks like a table layer
(defun tbllayer (ln / u r)
  (setq u (strcase ln) r nil)
  (foreach f *TBLLAYERS* (if (vl-string-search (strcase f) u) (setq r T)))
  r)

;;; T when point q is strictly inside segment p1-p2 (not at the ends)
(defun interior (q p1 p2 / eps)
  (setq eps 1e-6)
  (and (> (distance q p1) eps) (> (distance q p2) eps)))

;;; floor: fix truncates toward zero, which is wrong for negative coordinates
(defun flor (x / f)
  (setq f (fix x))
  (if (and (< x 0) (/= x f)) (1- f) f))

;;; --- grid spatial index: assoc list of ("ix,iy" . (box box ...)) -----------------
;;; cell size is set from the data (see gridmake); boxes and segment boxes share it.

(defun gkey (ix iy) (strcat (itoa ix) "," (itoa iy)))

;;; add box b (x0 x1 y0 y1) to grid G under every cell it touches
(defun gridadd (G b cs / ix0 ix1 iy0 iy1 ix iy k cell)
  (setq ix0 (flor (/ (nth 0 b) cs)) ix1 (flor (/ (nth 1 b) cs))
        iy0 (flor (/ (nth 2 b) cs)) iy1 (flor (/ (nth 3 b) cs)) ix ix0)
  (while (<= ix ix1)
    (setq iy iy0)
    (while (<= iy iy1)
      (setq k (gkey ix iy) cell (assoc k G))
      (if cell
        (setq G (subst (cons k (cons b (cdr cell))) cell G))
        (setq G (cons (cons k (list b)) G)))
      (setq iy (1+ iy)))
    (setq ix (1+ ix)))
  G)

;;; every box near box b: the boxes in the cells b touches
(defun gridnear (G b cs / ix0 ix1 iy0 iy1 ix iy cell L)
  (setq ix0 (flor (/ (nth 0 b) cs)) ix1 (flor (/ (nth 1 b) cs))
        iy0 (flor (/ (nth 2 b) cs)) iy1 (flor (/ (nth 3 b) cs)) ix ix0 L '())
  (while (<= ix ix1)
    (setq iy iy0)
    (while (<= iy iy1)
      (if (setq cell (assoc (gkey ix iy) G))
        (setq L (append L (cdr cell))))
      (setq iy (1+ iy)))
    (setq ix (1+ ix)))
  L)

;;; T when box b overlaps any box in L; boxes are (x0 x1 y0 y1)
(defun boxhit (b L / r)
  (setq r nil)
  (foreach x L
    (if (and (< (nth 0 b) (nth 1 x)) (< (nth 0 x) (nth 1 b))
             (< (nth 2 b) (nth 3 x)) (< (nth 2 x) (nth 3 b)))
      (setq r T)))
  r)

;;; approximate axis-aligned box of an existing TEXT/MTEXT entity: (x0 x1 y0 y1)
(defun txtbox (ed / p h s w)
  (setq p (cdr (assoc 10 ed))
        h (cdr (assoc 40 ed))
        s (cdr (assoc 1 ed)))
  (if (not h) (setq h 1.0))
  (if (not s) (setq s ""))
  (setq w (* 0.6 h (strlen s)))
  (list (car p) (+ (car p) w) (cadr p) (+ (cadr p) h)))

;;; grid of the drawing's existing texts (TEXT and MTEXT), and the cell size used.
;;; Cell size = 20x the average text height (at least 1 drawing unit): a segment then
;;; sees only the texts in its neighbourhood. Returns (grid . cellsize) or (nil . 1).
(defun txtgrid ( / ss i b G n hsum cs)
  ;; first pass: average text height sets the cell size
  (setq n 0 hsum 0.0)
  (if (setq ss (ssget "X" (list '(0 . "TEXT,MTEXT") (cons 410 (getvar "CTAB")))))
    (progn
      (setq i 0)
      (repeat (sslength ss)
        (setq b (txtbox (entget (ssname ss i)))
              n (1+ n)
              hsum (+ hsum (- (nth 3 b) (nth 2 b))))
        (setq i (1+ i)))))
  (if (= n 0)
    (cons nil 1.0)
    (progn
      (setq cs (max 1.0 (* 20.0 (/ hsum n))))
      ;; second pass: file every text box into its cells
      (setq ss (ssget "X" (list '(0 . "TEXT,MTEXT") (cons 410 (getvar "CTAB"))))
            G '() i 0)
      (repeat (sslength ss)
        (setq G (gridadd G (txtbox (entget (ssname ss i))) cs))
        (setq i (1+ i)))
      (cons G cs))))

;;; segment bounding box
(defun segbox (p1 p2)
  (list (min (car p1) (car p2)) (max (car p1) (car p2))
        (min (cadr p1) (cadr p2)) (max (cadr p1) (cadr p2))))

;;; grid of all segments, for the crossing check (built only when *TBLCROSS* is T).
;;; A cell holds (x0 x1 y0 y1 p1 p2): the box for the lookup, the endpoints for inters.
(defun seggrid (segs cs / G)
  (setq G '())
  (foreach s segs (setq G (gridadd G (append (segbox (car s) (cadr s)) (list (car s) (cadr s))) cs)))
  G)

;;; T when segment p1-p2 is crossed at interior points by >= *MAXCROSS* other segments
;;; (only segments in nearby cells are tested)
(defun crossed (p1 p2 SG cs / n hit)
  (setq n 0)
  (foreach s (gridnear SG (segbox p1 p2) cs)
    (if (and (< n *MAXCROSS*)
             (setq hit (inters p1 p2 (nth 4 s) (nth 5 s)))
             (interior hit p1 p2))
      (setq n (1+ n))))
  (>= n *MAXCROSS*))

;;; one segment: decide and maybe dimension. Boxes near the segment come from the text
;;; grid TG with cell size cs. Returns (code offset):
;;;   (1 o2) dimensioned with offset o2, (0 nil) too short,
;;;   (-2 nil) crossed grid, (-3 nil) text overlap
(defun oneseg (p1 p2 off SG TG cs / d a h s w ca sa hw hh sgn k o2 done bx by b)
  (setq d (distance p1 p2))
  (cond
    ((or (<= d 1e-6) (< d *MINLEN*)) (list 0 nil))
    ((and *TBLCROSS* (crossed p1 p2 SG cs)) (list -2 nil))
    (t
      ;; text box geometry is computed once per segment; only the centre moves per try
      (setq a (angle p1 p2)
            h (if (and dimth (> dimth 0.0)) dimth (* *TXTHF* d))
            s (rtos d 2 3)
            w (* 0.6 h (strlen s))
            ca (abs (cos a)) sa (abs (sin a))
            hw (+ (* 0.5 w ca) (* 0.5 h sa))
            hh (+ (* 0.5 w sa) (* 0.5 h ca))
            sgn (if (minusp off) -1.0 1.0)
            base (if (> (abs off) 0.0) (abs off) (* *DIMBASE* h))
            bx (car (polar p1 a (/ d 2.0))) by (cadr (polar p1 a (/ d 2.0)))
            k 1 done nil o2 nil)
      ;; RC74x: the offset is worked out per dimension from its own text height and width.
      ;; The first candidate sits *DIMBASE* text heights above the line; if its box touches
      ;; an existing text or a dimension text placed earlier in this run, the next candidate
      ;; moves out by *DIMSTEP* text heights, up to *TXTMAX* candidates. Past that the
      ;; segment is skipped and counted, never placed on top of something.
      (while (and (not done) (<= k *TXTMAX*))
        (setq o2 (* sgn (+ base (* (1- k) (* *DIMSTEP* h)))))
        ;; 0.31.252: the text box is worked out for every candidate, not only when a grid already exists. It used to be
        ;; built inside the "there are texts" branch, so the first dimension of a run never had a box and never entered
        ;; the grid - and *DIMOVL* could not move the second text off the first one because the first was invisible.
        (setq b (polar (list bx by) (+ a (/ pi 2.0)) (+ o2 (* 0.7 h sgn)))
              b (list (- (car b) hw) (+ (car b) hw) (- (cadr b) hh) (+ (cadr b) hh)))
        (if (or (not *DTG*) (not (boxhit b (gridnear *DTG* b cs))))
          (setq done T)  ; no texts to hit, or this box is clear
          (setq k (1+ k))))
      (if done
        ;; only *DIMOVL* puts this run's own dimension texts into the grid: with it off two segments may share a text
        ;; position, which is the old behaviour and what the default is expected to keep.
        (progn (dimseg p1 p2 o2 d) (if (and *DIMOVL* b) (setq *DTG* (gridadd *DTG* b cs))) (list 1 o2))
        (list -3 nil)))))

;;; creates the aligned dimension (the length is known >= *MINLEN* here)
(defun dimseg (p1 p2 o L / a m)
  (setq a (angle p1 p2)
        m (polar (polar p1 a (/ L 2.0)) (+ a (/ pi 2.0)) o))
  (command "_.DIMALIGNED" p1 p2 m)
  1)

;;; the segment list of one entity (LINE or LWPOLYLINE): ((p1 p2) (p2 p3) ...)
(defun entsegs (ed / pts segs)
  (setq pts (if (= (cdr (assoc 0 ed)) "LINE")
              (list (cdr (assoc 10 ed)) (cdr (assoc 11 ed)))
              (mapcar 'cdr (vl-remove-if-not '(lambda (x) (= (car x) 10)) ed))))
  (if (and (/= (cdr (assoc 0 ed)) "LINE") (= 1 (logand 1 (cdr (assoc 70 ed)))))
    (setq pts (append pts (list (car pts)))))
  (setq segs '())
  (while (cdr pts)
    (setq segs (cons (list (car pts) (cadr pts)) segs))
    (setq pts (cdr pts)))
  segs)

;;; the longer of two lengths, nil-safe
(defun longer (a b)
  (if (or (not a) (and b (> b a))) b a))

(defun dimall ( / off os ss i ed ents lay entg segs TG cs SG made ntab nshort ncross nover longest res other ndup ndim ndimrec keys dupk k dupno minauto)
  (setq off (getdist "\nOffset distance <1.0>: "))
  (if (not off) (setq off 1.0))
  (setq os (getvar "OSMODE"))
  (setvar "OSMODE" 0)
  (setq made 0 ntab 0 nshort 0 ncross 0 nover 0 ndup 0 ndim 0 longest nil i 0 other 0 dupk nil)
  ;; what else is in Model space, for the report (counted before dimensioning,
  ;; so the new dimension texts are not counted)
  (foreach ty '("CIRCLE,ARC,TEXT,MTEXT")
    (if (setq ss (ssget "X" (list (cons 0 ty) (cons 410 (getvar "CTAB")))))
      (setq other (+ other (sslength ss)))))
  (if (setq ss (ssget "X" (list '(0 . "LINE,LWPOLYLINE") (cons 410 (getvar "CTAB")))))
    (progn
      ;; one pass: (layer . segment list) per entity, plus the longest segment
      (setq ents '() segs '() lens '() i 0)
      (repeat (sslength ss)
        (setq ed (entget (ssname ss i))
              entg (cons (cdr (assoc 8 ed)) (entsegs ed))
              ents (cons entg ents))
        (foreach seg (cdr entg)
          (setq lens (cons (distance (car seg) (cadr seg)) lens)
                segs (cons seg segs)
                longest (longer longest (distance (car seg) (cadr seg)))))
        (setq i (1+ i)))
      ;; the minimum length: automatic unless the user set a number. A fixed threshold in
      ;; drawing units is wrong on a metre drawing (76 units = 76 m, not 76 mm).
      (setq minauto (not *MINLEN*))
      ;; RC73x: the automatic minimum comes from the MEDIAN segment length, not the longest.
      ;; One long border or grid line used to inflate it and hide hundreds of real edges.
      (setq medlen (dimmedian lens))
      (if (and minauto (> medlen 0.0)) (setq *MINLEN* (* *MINLENMED* medlen)))
      ;; RC74x: the dimensions already in the drawing, and the match tolerance
      (setq *DIMTOL* (max 0.000001 (* *DIMTOLFRAC* (if (> medlen 0.0) medlen 1.0))))
      ;; what is already dimensioned: DIMENSION entities (measured points) and the
      ;; extension lines of exploded dimensions on a dim layer
      (setq *DIMPT* nil *DIMLINE* nil *DIMBL* nil *DIMPTB* nil)
      (if *SKIPDIM*
        (progn
          (foreach r (osacad-dims) (setq *DIMPT* (cons r *DIMPT*)))
          (foreach entg ents
            (if (dimlayer (car entg))
              (foreach sg (cdr entg)
                (setq *DIMLINE* (cons (list (car (car sg)) (cadr (car sg)) (car (cadr sg)) (cadr (cadr sg))) *DIMLINE*)))))
          ;; bucket them by x once, so each segment costs a few lookups instead of a full scan
          (setq *DXMIN* (apply 'min (mapcar '(lambda (q) (min (car (car q)) (car (cadr q)))) segs))
                *DXSPAN* (max 1.0 (- (apply 'max (mapcar '(lambda (q) (max (car (car q)) (car (cadr q)))) segs)) *DXMIN*)))
          (foreach r *DIMPT*
            (setq *DIMPTB* (dimbput *DIMPTB* (dimbid (nth 0 r)) r)))
          (foreach r *DIMLINE*
            (setq *DIMBL* (dimbput *DIMBL* (dimbid (min (nth 0 r) (nth 2 r))) r))
            (if (/= (dimbid (min (nth 0 r) (nth 2 r))) (dimbid (max (nth 0 r) (nth 2 r))))
              (setq *DIMBL* (dimbput *DIMBL* (dimbid (max (nth 0 r) (nth 2 r))) r))))))
      ;; RC73x: the real dimension text height, used by the overlap test below
      (setq dimth (dimtxth medlen))
      ;; the text grid (nil when the drawing has no texts) and its cell size
      (setq TG (txtgrid) cs (cdr TG) TG (car TG))
      (if (not TG) (setq TG (list (cons "none" nil)) cs (max 1.0 (* 0.2 (if longest longest 1.0)))))  ; no texts: cell size from the longest segment, so a dimension box touches a few cells, not millions
      (setq *DTG* TG)
      ;; duplicate segments: the keys that occur more than once (table layers are not counted)
      (if *DEDUPE*
        (progn
          (setq keys '())
          (foreach entg ents
            (if (not (tbllayer (car entg)))
              (foreach seg (cdr entg) (setq keys (cons (segkey (car seg) (cadr seg)) keys)))))
          (if (> (length keys) 19000) (setq keys nil dupno T) (setq keys (vl-sort keys '<)))  ; vl-sort takes at most 20000 items: a bigger drawing is not de-duplicated
          (while (cdr keys)
            (if (and (= (car keys) (cadr keys)) (not (assoc (car keys) dupk)))
              (setq dupk (cons (cons (car keys) T) dupk)))
            (setq keys (cdr keys)))))

      ;; the segment grid only when the crossing check is on
      (setq SG (if (and *TBLCROSS* segs) (seggrid segs cs) nil))
      (foreach entg ents
        (setq lay (car entg))
        (if (tbllayer lay)
          (setq ntab (1+ ntab))
          (foreach seg (cdr entg)
            (setq k (if *DEDUPE* (segkey (car seg) (cadr seg)) nil))
            (setq res (if (and *SKIPDIM* (dimlayer lay))
                        (list -6 nil)
                        (if (and k (assoc k dupk) (not (cdr (assoc k dupk))))
                        (list -4 nil)
                        (if (and *SKIPDIM* (dimtouched (car seg) (cadr seg)))
                          (list -5 nil)
                          (oneseg (car seg) (cadr seg) off SG TG cs)))))
            (if (and k (assoc k dupk) (= (car res) 1))
              (setq dupk (subst (cons k nil) (assoc k dupk) dupk)))
            (cond ((= (car res) 1)
                   ;; a repeated segment inside this run is caught by *DEDUPE* (same two end points),
                   ;; so nothing is added to the bucket index here: it stays the size of the drawing's
                   ;; own dimensions and the per-segment match stays linear
                   (setq made (1+ made)))
                  ((= (car res) 0) (setq nshort (1+ nshort)))
                  ((= (car res) -2) (setq ncross (1+ ncross)))
                  ((= (car res) -3) (setq nover (1+ nover)))
                  ((= (car res) -4) (setq ndup (1+ ndup)))
                  ((= (car res) -5) (setq ndim (1+ ndim)))
                  ((= (car res) -6) (setq ndim (1+ ndim)))))))))
  (princ (strcat "\nFound " (itoa i) " lines/polylines"
                 (if (> other 0) (strcat " (+" (itoa other) " other objects)") "") ": "
                 (itoa made) " dimensioned"
                 (if (> nshort 0) (strcat ", " (itoa nshort) " shorter than the minimum skipped") "")
                 (if (> ntab 0) (strcat ", " (itoa ntab) " table objects skipped") "")
                 (if (> ncross 0) (strcat ", " (itoa ncross) " grid segments skipped") "")
                 (if (> nover 0) (strcat ", " (itoa nover) " skipped for text overlap") "")
                 (if (> ndup 0) (strcat ", " (itoa ndup) " duplicate segments skipped") "")
                 (if (> ndim 0) (strcat ", " (itoa ndim) " already dimensioned, skipped") "")
                 (if dupno ", duplicates NOT checked (more than 19000 segments)" "")
                 "."))
  (if (= made 0)
    (if (= i 0)
      (princ (strcat "\nNothing dimensioned: no lines or polylines found in Model space"
                     (if (> other 0) (strcat " - the drawing has " (itoa other) " other objects (circles, arcs, texts). Explode or convert them to lines first.") ".")))
      (progn
        (if (> nshort 0)
          (princ (strcat "\nNothing dimensioned: the longest segment is " (rtos longest 2 2)
                         " drawing units, the minimum is " (rtos *MINLEN* 2 2)
                         (if minauto (strcat " (automatic: " (rtos (* *MINLENFRAC* 100) 2 1) "% of the longest segment)") " (set at the top of the script)")
                         ". Lower *MINLEN* at the top of the script, or check the drawing units (a drawing in metres has short numbers).")))
        (if (and (= nshort 0) (> nover 0))
          (princ "\nNothing dimensioned: every text position had existing text in the way. Raise *TXTTRIES* at the top of the script or move the texts."))
        (if (and (= nshort 0) (= nover 0) (> ncross 0))
          (princ "\nNothing dimensioned: every segment was skipped as a table/grid crossing. Set *TBLCROSS* to nil at the top of the script if these are not tables."))
        (if (and (= nshort 0) (= nover 0) (= ncross 0) (> ntab 0))
          (princ "\nNothing dimensioned: everything found sits on a table layer. Check *TBLLAYERS* at the top of the script.")))))
  (if minauto (setq *MINLEN* nil))   ; leave the global as the user wrote it
  (setvar "OSMODE" os)
  (princ))

(defun c:DIMALL ( / ) (dimall))
(defun c:DALL ( / ) (dimall))
