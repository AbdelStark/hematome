;; Replaces endianness.wast: memory is little-endian.
;;
;; Each access is compared with accesses to single bytes. $put writes the lowest `width` bytes of
;; a value one at a time, lowest first, and $get reads them back in the same way.
(module
  (memory 1)

  (func $put (param $value i64) (param $width i32) (local $at i32)
    (i64.store (i32.const 0) (i64.const 0x5555555555555555))
    (loop
      (i32.store8 (local.get $at) (i32.wrap_i64 (local.get $value)))
      (local.set $value (i64.shr_u (local.get $value) (i64.const 8)))
      (local.set $at (i32.add (local.get $at) (i32.const 1)))
      (br_if 0 (i32.lt_u (local.get $at) (local.get $width)))))

  (func $get (result i64) (local $at i32) (local $value i64)
    (local.set $at (i32.const 8))
    (loop
      (local.set $at (i32.sub (local.get $at) (i32.const 1)))
      (local.set $value
        (i64.or (i64.shl (local.get $value) (i64.const 8)) (i64.extend_i32_u (i32.load8_u (local.get $at)))))
      (br_if 0 (local.get $at)))
    (local.get $value))

  (func $clear (i64.store (i32.const 0) (i64.const 0)))

  (func (export "i32.load16_s") (param i64) (result i32) (call $put (local.get 0) (i32.const 2)) (i32.load16_s (i32.const 0)))
  (func (export "i32.load16_u") (param i64) (result i32) (call $put (local.get 0) (i32.const 2)) (i32.load16_u (i32.const 0)))
  (func (export "i32.load") (param i64) (result i32) (call $put (local.get 0) (i32.const 4)) (i32.load (i32.const 0)))
  (func (export "i64.load16_s") (param i64) (result i64) (call $put (local.get 0) (i32.const 2)) (i64.load16_s (i32.const 0)))
  (func (export "i64.load16_u") (param i64) (result i64) (call $put (local.get 0) (i32.const 2)) (i64.load16_u (i32.const 0)))
  (func (export "i64.load32_s") (param i64) (result i64) (call $put (local.get 0) (i32.const 4)) (i64.load32_s (i32.const 0)))
  (func (export "i64.load32_u") (param i64) (result i64) (call $put (local.get 0) (i32.const 4)) (i64.load32_u (i32.const 0)))
  (func (export "i64.load") (param i64) (result i64) (call $put (local.get 0) (i32.const 8)) (i64.load (i32.const 0)))

  (func (export "i32.store16") (param i32) (result i64) (call $clear) (i32.store16 (i32.const 0) (local.get 0)) (call $get))
  (func (export "i32.store") (param i32) (result i64) (call $clear) (i32.store (i32.const 0) (local.get 0)) (call $get))
  (func (export "i64.store16") (param i64) (result i64) (call $clear) (i64.store16 (i32.const 0) (local.get 0)) (call $get))
  (func (export "i64.store32") (param i64) (result i64) (call $clear) (i64.store32 (i32.const 0) (local.get 0)) (call $get))
  (func (export "i64.store") (param i64) (result i64) (call $clear) (i64.store (i32.const 0) (local.get 0)) (call $get))
)

(assert_return (invoke "i32.load16_s" (i64.const 0x0123456789abcdef)) (i32.const 0xffffcdef))
(assert_return (invoke "i32.load16_s" (i64.const 0x3210)) (i32.const 0x3210))
(assert_return (invoke "i32.load16_u" (i64.const 0x0123456789abcdef)) (i32.const 0xcdef))
(assert_return (invoke "i32.load16_u" (i64.const 0x3210)) (i32.const 0x3210))
(assert_return (invoke "i32.load" (i64.const 0x0123456789abcdef)) (i32.const 0x89abcdef))
(assert_return (invoke "i64.load16_s" (i64.const 0x0123456789abcdef)) (i64.const 0xffffffffffffcdef))
(assert_return (invoke "i64.load16_s" (i64.const 0x3210)) (i64.const 0x3210))
(assert_return (invoke "i64.load16_u" (i64.const 0x0123456789abcdef)) (i64.const 0xcdef))
(assert_return (invoke "i64.load32_s" (i64.const 0x0123456789abcdef)) (i64.const 0xffffffff89abcdef))
(assert_return (invoke "i64.load32_s" (i64.const 0x12345678)) (i64.const 0x12345678))
(assert_return (invoke "i64.load32_u" (i64.const 0x0123456789abcdef)) (i64.const 0x89abcdef))
(assert_return (invoke "i64.load" (i64.const 0x0123456789abcdef)) (i64.const 0x0123456789abcdef))
(assert_return (invoke "i64.load" (i64.const 0xfedcba9876543210)) (i64.const 0xfedcba9876543210))

(assert_return (invoke "i32.store16" (i32.const 0x89abcdef)) (i64.const 0xcdef))
(assert_return (invoke "i32.store" (i32.const 0x89abcdef)) (i64.const 0x89abcdef))
(assert_return (invoke "i64.store16" (i64.const 0x0123456789abcdef)) (i64.const 0xcdef))
(assert_return (invoke "i64.store32" (i64.const 0x0123456789abcdef)) (i64.const 0x89abcdef))
(assert_return (invoke "i64.store" (i64.const 0x0123456789abcdef)) (i64.const 0x0123456789abcdef))
(assert_return (invoke "i64.store" (i64.const 0xfedcba9876543210)) (i64.const 0xfedcba9876543210))
