(module
  (import "hematome_v1" "net_send" (func $net_send (param i32 i32 i32 i32) (result i64)))
  (memory 1 1)
  (data (i32.const 0)
    "\01\ff\ff\ff\ff" ;; GET, no secret
    "%\00\00\00https://api.example.com@evil.example/" ;; the URL
    "\00\00" ;; 0 headers
    "\00\00\00\00" ;; no body
  )
  (func (export "run")
    (drop (call $net_send (i32.const 0) (i32.const 52) (i32.const 1024) (i32.const 256)))))
