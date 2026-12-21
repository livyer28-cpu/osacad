;;; prompts.lsp - one of each input function, then reports what came back.
(defun c:ASK ( / p d a c s e)
  (setq p (getpoint "\nPoint: "))
  (setq d (getdist p "\nDistance: "))
  (setq a (getangle p "\nAngle: "))
  (setq c (getcorner p "\nCorner: "))
  (setq s (getstring T "\nText: "))
  (setq e (entsel "\nPick an object: "))
  (princ (strcat "\npoint " (rtos (car p) 2 3) "," (rtos (cadr p) 2 3)
                 " dist " (rtos d 2 3)
                 " angle " (rtos a 2 4)
                 " text " s
                 " picked " (if e "yes" "no")))
  (princ))
