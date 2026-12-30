;; The element segment fits, and the data segment ends one byte after the memory.
(module
  (table 1 funcref)
  (elem (i32.const 0) $run)
  (memory 1)
  (data (i32.const 65533) "abcd")
  (func $run (export "run")))
