(module
  (memory 1 1)
  (func (export "run")
    ;; 8 + 4294967292 is 4 in 32 bits.
    (drop (i32.load offset=4294967292 (i32.const 8)))))
