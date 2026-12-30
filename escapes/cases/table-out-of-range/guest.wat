(module
  (type $nothing (func))
  (table funcref (elem $run))
  (func $run (export "run")
    (call_indirect (type $nothing) (i32.const -1))))
