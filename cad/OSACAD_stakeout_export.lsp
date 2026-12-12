;;; OSACAD_stakeout_export.lsp  (preliminary: check the file against the drawing before staking out)
;;; Command: STAKEEXPORT
;;; Exports LWPOLYLINE vertices and block insertion points as a total-station CSV.
;;; Select entities first or press Enter at the prompt to use the whole drawing.
;;; You are asked for: coordinate order (EN or NE), the unit text, and the first point number. There are no defaults.
;;; Drawing X is written as Easting and Y as Northing. No datum, projection or origin is assigned.
;;; Values are written with 6 decimals. Elevation is the entity's own stored Z (LWPOLYLINE elevation, INSERT Z); blank when none is stored.
;;; Description: layer for polyline vertices, block name for insertions. Repeated coordinates are not removed.
;;; Same layout as the OSACAD app's "Export stakeout points" screen.

(defun osa:n6 (v) (rtos v 2 6))

;; CSV field: quote when it holds a comma or a quote; a leading = + - @ gets an apostrophe in front (spreadsheet formulas).
(defun osa:q (s / i c bad)
  (setq s (if s s ""))
  (if (and (> (strlen s) 0) (member (substr s 1 1) '("=" "+" "-" "@")))
    (setq s (strcat "'" s)))
  (setq i 1 bad nil)
  (while (<= i (strlen s))
    (setq c (substr s i 1))
    (if (or (= c ",") (= c "\"")) (setq bad T))
    (setq i (1+ i)))
  (if bad
    (progn
      (setq i 1 c "")
      (while (<= i (strlen s))
        (setq c (strcat c (if (= (substr s i 1) "\"") "\"\"" (substr s i 1))))
        (setq i (1+ i)))
      (strcat "\"" c "\""))
    s))

;; rows: list of (x y z-or-nil description kind)  kind = "PL" or "INS"
(defun osa:count-kind (rows k / n)
  (setq n 0)
  (foreach r rows (if (= (nth 4 r) k) (setq n (1+ n))))
  n)

(defun osa:count-noz (rows / n)
  (setq n 0)
  (foreach r rows (if (null (nth 2 r)) (setq n (1+ n))))
  n)

;; returns the list of CSV lines. order = "EN" or "NE", unit = text, start = integer >= 0
(defun osa:csv-lines (rows order unit start / cols out i)
  (setq cols (if (= order "EN") "Easting,Northing" "Northing,Easting"))
  (setq out
    (list
      "# OSACAD stakeout points export (preliminary: check against the drawing before staking out)"
      (strcat "# Columns: PointNo," cols ",Elevation,Description")
      "# Drawing X is written as Easting and drawing Y as Northing. OSACAD assigns no datum, projection or origin; coordinates are the drawing's own."
      (strcat "# Units: " unit " (typed by the user; no conversion applied). Values are written to 6 decimals.")
      "# Elevation is blank where the drawing entity has none (it is never filled with 0)."
      (strcat "# Point numbers: sequential from " (itoa start) ", step 1 (assigned in drawing order). Description: layer for polyline vertices, block name for block insertions.")
      (strcat "# Rows: " (itoa (length rows)) " (" (itoa (osa:count-kind rows "PL")) " polyline vertices, " (itoa (osa:count-kind rows "INS")) " block insertions, " (itoa (osa:count-noz rows)) " without elevation). Repeated coordinates are not removed.")
      (strcat "PointNo," cols ",Elevation,Description")))
  (setq i start)
  (foreach r rows
    (setq out
      (append out
        (list
          (strcat (itoa i) ","
                  (if (= order "EN") (osa:n6 (car r)) (osa:n6 (cadr r))) ","
                  (if (= order "EN") (osa:n6 (cadr r)) (osa:n6 (car r))) ","
                  (if (caddr r) (osa:n6 (caddr r)) "") ","
                  (osa:q (nth 3 r))))))
    (setq i (1+ i)))
  out)

;; rows from a selection set
(defun osa:rows (ss / i en ed lay z rows p g nm)
  (setq i 0 rows nil)
  (while (< i (sslength ss))
    (setq en (ssname ss i) ed (entget en) i (1+ i))
    (cond
      ((= (cdr (assoc 0 ed)) "LWPOLYLINE")
       (setq lay (cdr (assoc 8 ed)) z (cdr (assoc 38 ed)))
       (foreach g ed
         (if (= (car g) 10)
           (setq rows (append rows (list (list (cadr g) (caddr g) z lay "PL")))))))
      ((= (cdr (assoc 0 ed)) "INSERT")
       (setq p (cdr (assoc 10 ed)) nm (cdr (assoc 2 ed)))
       (setq rows (append rows (list (list (car p) (cadr p) (if (caddr p) (caddr p) nil) nm "INS")))))))
  rows)

(defun C:STAKEEXPORT (/ ss rows order unit start fn f ln lines)
  (princ "\nSelect polylines and blocks (Enter = whole drawing): ")
  (setq ss (ssget))
  (if (null ss) (setq ss (ssget "X" '((0 . "LWPOLYLINE,INSERT")))))
  (if (null ss) (progn (princ "\nNothing to export.") (exit)))
  (setq rows (osa:rows ss))
  (if (null rows) (progn (princ "\nNo polyline vertices or block insertions found.") (exit)))
  (setq order "")
  (while (not (member order '("EN" "NE")))
    (setq order (strcase (getstring "\nCoordinate order, EN (X then Y) or NE (Y then X): "))))
  (setq unit "")
  (while (= unit "") (setq unit (getstring T "\nUnit of the drawing (type it, e.g. m): ")))
  (setq start nil)
  (while (or (null start) (< start 0)) (setq start (getint "\nFirst point number (whole number): ")))
  (setq fn (getfiled "Save stakeout CSV" "stakeout_points" "csv" 1))
  (if fn
    (progn
      (setq lines (osa:csv-lines rows order unit start))
      (setq f (open fn "w"))
      (foreach ln lines (write-line ln f))
      (close f)
      (princ (strcat "\nSaved " (itoa (length rows)) " points to " fn))))
  (princ))
(princ "\nSTAKEEXPORT loaded.")
(princ)
