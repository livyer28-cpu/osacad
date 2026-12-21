;;; dim_all.lsp - dimensions every LINE in the selection with DIMALIGNED.
;;; The shape of the user's own DALL script: ssget "X", entget, assoc, command.
(defun c:DIMALL ( / off ss i e ed p1 p2 d n)
  (setq off (getdist "\nOffset distance <1.0>: "))
  (if (not off) (setq off 1.0))
  (setq n 0)
  (if (setq ss (ssget "X" '((0 . "LINE"))))
    (progn
      (setq i 0)
      (repeat (sslength ss)
        (setq e (ssname ss i)
              ed (entget e)
              p1 (cdr (assoc 10 ed))
              p2 (cdr (assoc 11 ed))
              d (distance p1 p2))
        (if (> d 1e-6)
          (progn
            (command "_.DIMALIGNED" p1 p2
                     (polar (polar p1 (angle p1 p2) (/ d 2.0))
                            (+ (angle p1 p2) (/ pi 2.0)) off))
            (setq n (1+ n))))
        (setq i (1+ i)))
      (princ (strcat "\nDone: " (itoa n) " segments dimensioned."))))
  (princ))
