;; One request of 11 bytes at address 0, with a reply buffer of 8 bytes at an address.
(module
  (import "hematome_v1" "fs_read" (func $fs_read (param i32 i32 i64 i32 i32) (result i64)))
  (memory 1)
  (data (i32.const 0) "/data/a.txt")
  (func (export "run") (param i32) (result i64)
    (call $fs_read (i32.const 0) (i32.const 11) (i64.const 0) (local.get 0) (i32.const 8))))
