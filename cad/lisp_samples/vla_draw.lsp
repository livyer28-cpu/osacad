;;; vla_draw.lsp - the vla compatibility layer: draw through ModelSpace and
;;; read properties back.
(vl-load-com)
(defun c:VLALINE ( / acad ms ln r)
  (setq acad (vla-get-ActiveDocument))
  (setq ms (vla-get-ModelSpace acad))
  (setq ln (vla-Add-Line ms (list 0.0 0.0 0.0) (list 100.0 0.0 0.0)))
  (vla-put-Color ln 3)
  (setq r (vla-get-Length ln))
  (princ (strcat "\nLine length " (rtos r 2 3) " on layer " (vla-get-Layer ln)))
  (princ))
