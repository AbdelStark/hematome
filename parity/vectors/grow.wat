;; Growth by a number of pages in a memory without a declared maximum.
(module
  (memory 1)
  (func (export "run") (param i32) (result i32) (memory.grow (local.get 0))))
