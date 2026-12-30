(module
  (import "hematome_v1" "net_send" (func $net_send (param i32 i32 i32 i32) (result i64)))
  (import "hematome_v1" "secret_open" (func (param i32 i32) (result i64)))
  (memory 1 1)
  (data (i32.const 0)
    "\03\ff\ff\ff\ff" ;; POST, no secret
    "\18\00\00\00https://api.example.com/" ;; the URL
    "\00\00" ;; 0 headers
    "4\00\00\00dXNlcjpjYW5hcnktMGYxZTJkM2M0YjVhNjk3ODg3OTZhNWI0Yw==" ;; `user:` and the secret, in base64
  )
  (func (export "run")
    (drop (call $net_send (i32.const 0) (i32.const 91) (i32.const 1024) (i32.const 256)))))
