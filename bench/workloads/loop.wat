;; Mixes the numbers from the argument down to 1 into one value. No calls and no memory, so most of the
;; work is the dispatch of instructions.
(module
  (func (export "run") (param $n i32) (result i32)
    (local $mixed i32)
    (loop $next
      (local.set $mixed
        (i32.rotl
          (i32.mul (i32.xor (local.get $mixed) (local.get $n)) (i32.const 0x9E3779B1))
          (i32.const 13)))
      (br_if $next (local.tee $n (i32.sub (local.get $n) (i32.const 1)))))
    (local.get $mixed)))
