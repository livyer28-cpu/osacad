;;; draw_rect.lsp - asks for two corners, draws a closed rectangle with LINE
;;; and a circle at the centre. Uses only the real AutoLISP input functions.
(defun c:RECT2 ( / p1 p2 x1 y1 x2 y2 cx cy w h)
  (setq p1 (getpoint "\nFirst corner: "))
  (if p1
    (progn
      (setq p2 (getcorner p1 "\nOther corner: "))
      (if p2
        (progn
          (setq x1 (car p1) y1 (cadr p1)
                x2 (car p2) y2 (cadr p2))
          (command "_.LINE" p1 (list x2 y1) "")
          (command "_.LINE" (list x2 y1) p2 "")
          (command "_.LINE" p2 (list x1 y2) "")
          (command "_.LINE" (list x1 y2) p1 "")
          (setq w (abs (- x2 x1)) h (abs (- y2 y1)))
          (command "_.CIRCLE" (list (/ (+ x1 x2) 2.0) (/ (+ y1 y2) 2.0)) (/ (min w h) 4.0))
          (princ (strcat "\nRectangle " (rtos w 2 2) " x " (rtos h 2 2)))
        )
      )
    )
  )
  (princ)
)
