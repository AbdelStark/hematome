;; Neither segment fits. The element segment is checked first.
(module
  (table 1 funcref)
  (elem (i32.const 1) $run)
  (memory 1)
  (data (i32.const 65533) "abcd")
  (func $run (export "run")))
