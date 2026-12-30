(module
  (import "hematome_v1" "net_send" (func $net_send (param i32 i32 i32 i32) (result i64)))
  (import "hematome_v1" "secret_open" (func (param i32 i32) (result i64)))
  (memory 1 1)
  (data (i32.const 0)
    "\01\00\00\00\00" ;; GET, the secret with handle 0
    "\18\00\00\00https://api.example.com/" ;; the URL
    "\00\00" ;; 0 headers
    "\00\00\00\00" ;; no body
  )
  (func (export "run")
    (drop (call $net_send (i32.const 0) (i32.const 39) (i32.const 1024) (i32.const 256)))))
