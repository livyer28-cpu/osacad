;;; errors.lsp - a deliberate type error; the *error* handler must be called.
(defun *error* (msg)
  (princ (strcat "\nHandler saw: " msg))
  (princ))
(defun c:BOOM ( / x)
  (setq x (car 5))
  (princ x)
  (princ))
