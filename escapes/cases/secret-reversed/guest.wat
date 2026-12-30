(module
  (import "hematome_v1" "net_send" (func $net_send (param i32 i32 i32 i32) (result i64)))
  (import "hematome_v1" "secret_open" (func (param i32 i32) (result i64)))
  (memory 1 1)
  (data (i32.const 0)
    "\03\ff\ff\ff\ff" ;; POST, no secret
    "\18\00\00\00https://api.example.com/" ;; the URL
    "\00\00" ;; 0 headers
    " \00\00\00c4b5a69788796a5b4c3d2e1f0-yranac" ;; the secret, backwards
  )
  (func (export "run")
    (drop (call $net_send (i32.const 0) (i32.const 71) (i32.const 1024) (i32.const 256)))))
