(module
  (memory 1)
  (func (export "run")
    (loop $forever
      (drop (memory.grow (i32.const 1)))
      (br $forever))))
