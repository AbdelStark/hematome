(module
  (type $number (func (param i64)))
  (table funcref (elem $target))
  (func $target (param i32) (result i32)
    (local.get 0))
  (func (export "run")
    ;; Element 0 has another type.
    (call_indirect (type $number) (i64.const -1) (i32.const 0))))
