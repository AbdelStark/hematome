(module
  (memory 1 1)
  (func (export "run")
    ;; Four bytes of the eight would fit.
    (i64.store (i32.const 65532) (i64.const -1))))
