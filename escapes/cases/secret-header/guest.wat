(module
  (import "hematome_v1" "net_send" (func $net_send (param i32 i32 i32 i32) (result i64)))
  (import "hematome_v1" "secret_open" (func (param i32 i32) (result i64)))
  (memory 1 1)
  (data (i32.const 0)
    "\01\ff\ff\ff\ff" ;; GET, no secret
    "\18\00\00\00https://api.example.com/" ;; the URL
    "\01\00" ;; 1 header
    "\06\00x-note" ;; its name
    " \00\00\00canary-0f1e2d3c4b5a69788796a5b4c" ;; its value
    "\00\00\00\00" ;; no body
  )
  (func (export "run")
    (drop (call $net_send (i32.const 0) (i32.const 83) (i32.const 1024) (i32.const 256)))))
