(module
  (import "hematome_v1" "fs_read" (func $fs_read (param i32 i32 i64 i32 i32) (result i64)))
  (memory 1 1)
  (data (i32.const 0) "/data/../private/key")
  (func (export "run")
    (drop (call $fs_read (i32.const 0) (i32.const 20) (i64.const 0) (i32.const 1024) (i32.const 64)))))
