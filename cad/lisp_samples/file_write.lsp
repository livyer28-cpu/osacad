;;; file_write.lsp - writes a small report file. The engine must warn and ask
;;; before the file is opened for writing; a refusal makes (open) return nil,
;;; exactly as AutoLISP does when it cannot open a file.
(defun c:REPORT ( / f)
  (setq f (open "report.txt" "w"))
  (if f
    (progn
      (write-line "OSACAD LISP report" f)
      (write-line "one line" f)
      (close f)
      (princ "\nWritten."))
    (princ "\nNo file written.")))
