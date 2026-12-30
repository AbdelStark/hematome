(module
  (import "hematome_v1" "clock_now" (func $clock_now (result i64)))
  (func (export "run")
    (loop $forever
      (drop (call $clock_now))
      (br $forever))))
