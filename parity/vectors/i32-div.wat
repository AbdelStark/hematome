;; Division and remainder.
(module
  (func (export "run") (param i32 i32)
    (drop (i32.rem_u (local.get 0) (local.get 1)))
    (drop (i32.rem_s (local.get 0) (local.get 1)))
    (drop (i32.div_u (local.get 0) (local.get 1)))
    (drop (i32.div_s (local.get 0) (local.get 1)))))
