;;; dim_poly.lsp - dimensions every segment of every LWPOLYLINE.
;;; Uses the idioms of the user's own DALL script: ssget "X", entget,
;;; vl-remove-if-not, mapcar 'cdr, assoc, logand, command.
(defun c:PLDIM ( / ss i e ed pts n)
  (setq n 0)
  (if (setq ss (ssget "X" '((0 . "LWPOLYLINE"))))
    (progn
      (setq i 0)
      (repeat (sslength ss)
        (setq e (ssname ss i)
              ed (entget e)
              pts (mapcar 'cdr (vl-remove-if-not '(lambda (x) (= (car x) 10)) ed)))
        (if (= 1 (logand 1 (cdr (assoc 70 ed))))
          (setq pts (append pts (list (car pts)))))
        (while (cdr pts)
          (command "_.DIMALIGNED" (car pts) (cadr pts)
                   (polar (car pts) (+ (angle (car pts) (cadr pts)) (/ pi 2.0)) 1.0))
          (setq n (1+ n) pts (cdr pts)))
        (setq i (1+ i)))
      (princ (strcat "\n" (itoa n) " polyline segments dimensioned."))))
  (princ))
