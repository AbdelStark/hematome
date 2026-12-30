(module
  (memory 1 1)
  (func (export "run")
    ;; The last three bytes of the page and one more.
    (drop (i32.load (i32.const 65533)))))
