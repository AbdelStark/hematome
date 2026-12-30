(module
  (type $nothing (func))
  (table 2 2 funcref)
  (func (export "run")
    (call_indirect (type $nothing) (i32.const 1))))
