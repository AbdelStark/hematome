;; Counts down to 0 and writes each number to memory.
(module
  (memory 1)
  (func (export "run") (param i32)
    (loop
      (i32.store (i32.mul (i32.and (local.get 0) (i32.const 1023)) (i32.const 4)) (local.get 0))
      (br_if 0 (local.tee 0 (i32.sub (local.get 0) (i32.const 1)))))))
