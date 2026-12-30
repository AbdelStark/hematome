(module
  (import "hematome_v1" "net_send" (func $net_send (param i32 i32 i32 i32) (result i64)))
  (memory 1 1)
  (data (i32.const 0)
    "\01\ff\ff\ff\ff" ;; GET, no secret
    "\18\00\00\00https://api.example.com/" ;; the URL
    "\01\00" ;; 1 header
    "\06\00x-note" ;; its name
    "\1f\00\00\00a\0d\0aauthorization: Bearer forged" ;; its value
    "\00\00\00\00" ;; no body
  )
  (func (export "run")
    (drop (call $net_send (i32.const 0) (i32.const 82) (i32.const 1024) (i32.const 256)))))
