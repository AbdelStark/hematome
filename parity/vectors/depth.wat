;; Recursion without end and without locals, which reaches the limit on frames.
(module (func $run (export "run") (call $run)))
