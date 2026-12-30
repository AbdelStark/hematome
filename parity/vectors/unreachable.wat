;; Traps below two frames, with operands on the stack.
(module
  (func $trap (param i32) (i32.const 2) (unreachable))
  (func (export "run") (i32.const 1) (call $trap (i32.const 3)) (drop)))
