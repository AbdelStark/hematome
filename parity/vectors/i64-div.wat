;; Division and remainder.
(module
  (func (export "run") (param i64 i64)
    (drop (i64.rem_u (local.get 0) (local.get 1)))
    (drop (i64.rem_s (local.get 0) (local.get 1)))
    (drop (i64.div_u (local.get 0) (local.get 1)))
    (drop (i64.div_s (local.get 0) (local.get 1)))))
