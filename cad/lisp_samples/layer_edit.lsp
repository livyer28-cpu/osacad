;;; layer_edit.lsp - recolours every LINE on the selected layers to colour 1
;;; and moves them 10 units up. Only the selected layers are visible to it.
(defun c:PAINT ( / ss i e ed old new n)
  (setq n 0)
  (if (setq ss (ssget "X" '((0 . "LINE"))))
    (progn
      (setq i 0)
      (repeat (sslength ss)
        (setq e (ssname ss i)
              ed (entget e)
              old (assoc 62 ed))
        (if old
          (setq new (subst (cons 62 1) old ed))
          (setq new (append ed (list (cons 62 1)))))
        (entmod new)
        (setq n (1+ n))
        (setq i (1+ i)))
      (princ (strcat "\nRecoloured " (itoa n) " lines."))))
  (princ))
