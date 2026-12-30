;; How many primes are below the argument, which is at most 1,048,576. One byte for each number is 1 if
;; the number has a smaller factor. Most of the work is loads and stores.
(module
  (memory 16)
  (func (export "run") (param $end i32) (result i32)
    (local $n i32) (local $multiple i32) (local $primes i32)
    (local.set $n (i32.const 2))
    (block $done
      (loop $numbers
        (br_if $done (i32.ge_u (local.get $n) (local.get $end)))
        (if (i32.eqz (i32.load8_u (local.get $n)))
          (then
            (local.set $primes (i32.add (local.get $primes) (i32.const 1)))
            (local.set $multiple (i32.shl (local.get $n) (i32.const 1)))
            (block $marked
              (loop $multiples
                (br_if $marked (i32.ge_u (local.get $multiple) (local.get $end)))
                (i32.store8 (local.get $multiple) (i32.const 1))
                (local.set $multiple (i32.add (local.get $multiple) (local.get $n)))
                (br $multiples)))))
        (local.set $n (i32.add (local.get $n) (i32.const 1)))
        (br $numbers)))
    (local.get $primes)))
