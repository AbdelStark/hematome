;; Replaces memory_redundancy.wast: an access must see every earlier store that overlaps it, also one
;; of another width at another address. Each function sets the bytes that it reads.
(module
  (memory 1 1)

  ;; The second store changes byte 8, the lowest one of the load.
  (func (export "store to load") (result i32)
    (i32.store (i32.const 8) (i32.const 0))
    (i32.store (i32.const 5) (i32.const 0x80000000))
    (i32.load (i32.const 8)))

  (func (export "repeated load") (result i32) (local i32)
    (i32.store (i32.const 8) (i32.const 1))
    (local.set 0 (i32.load (i32.const 8)))
    (i64.store (i32.const 1) (i64.const 0x8000000000000000))
    (i32.add (local.get 0) (i32.load (i32.const 8))))

  ;; The first store is overwritten, but a load reads one byte of it before.
  (func (export "overwritten store") (result i32) (local i32)
    (i32.store (i32.const 12) (i32.const 0))
    (i32.store (i32.const 8) (i32.const 0x23232323))
    (local.set 0 (i32.load (i32.const 11)))
    (i32.store (i32.const 8) (i32.const 0))
    (local.get 0))

  (func $same (param i32) (result i32) (i32.const 16))
  (func (export "equal addresses") (result i32) (local i32 i32)
    (local.set 0 (call $same (i32.const 1)))
    (local.set 1 (call $same (i32.const 2)))
    (i32.store (local.get 0) (i32.const 42))
    (i32.store (local.get 1) (i32.const 43))
    (i32.load (local.get 0)))
)

(assert_return (invoke "store to load") (i32.const 0x80))
(assert_return (invoke "repeated load") (i32.const 0x81))
(assert_return (invoke "overwritten store") (i32.const 0x23))
(assert_return (invoke "equal addresses") (i32.const 43))
