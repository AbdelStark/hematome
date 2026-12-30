(module
  (import "hematome_v1" "clock_now" (func (result i64)))
  (import "hematome_v1" "net_send" (func (param i32 i32 i32 i32) (result i64)))
  (memory 1 1)
  (func (export "run")))
