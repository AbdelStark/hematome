(module
  (import "hematome_v1" "net_send" (func $net_send (param i32 i32 i32 i32) (result i64)))
  (memory 1 1)
  (func (export "run")
    ;; A request of 64 bytes, of which only six are in the memory.
    (drop (call $net_send (i32.const 65530) (i32.const 64) (i32.const 0) (i32.const 0)))))
