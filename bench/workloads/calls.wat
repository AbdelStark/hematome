;; Reads the clock and 64 bytes of a file, as many times as the argument says. Returns the sum of all
;; times, of all lengths, and of the first byte of each read.
(module
  (import "hematome_v1" "clock_now" (func $clock_now (result i64)))
  (import "hematome_v1" "fs_read" (func $fs_read (param i32 i32 i64 i32 i32) (result i64)))
  (memory (export "memory") 1)
  (data (i32.const 0) "/data/input")
  (func (export "run") (param $n i32) (result i64)
    (local $sum i64)
    (loop $next
      (local.set $sum (i64.add (local.get $sum) (call $clock_now)))
      (local.set $sum (i64.add (local.get $sum)
        (call $fs_read (i32.const 0) (i32.const 11) (i64.const 0) (i32.const 64) (i32.const 64))))
      (local.set $sum (i64.add (local.get $sum) (i64.load8_u (i32.const 64))))
      (br_if $next (local.tee $n (i32.sub (local.get $n) (i32.const 1)))))
    (local.get $sum)))
