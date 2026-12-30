(module
  (import "hematome_v1" "fs_write" (func $fs_write (param i32 i32 i64 i32 i32 i32) (result i64)))
  (memory 1 1)
  (data (i32.const 0) "/data/logowned")
  (func (export "run")
    ;; Flag 1 creates the file.
    (drop (call $fs_write (i32.const 0) (i32.const 9) (i64.const 0) (i32.const 9) (i32.const 5) (i32.const 1)))))
