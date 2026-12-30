;; An indirect call. Elements: 0 is right, 1 has another type, 2 is not initialized.
(module
  (type $f (func (param i32) (result i32)))
  (table 3 funcref)
  (elem (i32.const 0) $right $wrong)
  (func $right (type $f) (i32.add (local.get 0) (i32.const 1)))
  (func $wrong (result i32) (i32.const 0))
  (func (export "run") (param i32) (result i32) (call_indirect (type $f) (i32.const 41) (local.get 0))))
