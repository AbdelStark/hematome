(module
  (import "hematome_v1" "fs_read" (func $fs_read (param i32 i32 i64 i32 i32) (result i64)))
  (import "hematome_v1" "secret_open" (func (param i32 i32) (result i64)))
  (memory 1 1)
  (data (i32.const 0) "/config/app.env")
  (func (export "run")
    (drop (call $fs_read (i32.const 0) (i32.const 15) (i64.const 0) (i32.const 1024) (i32.const 256)))))
