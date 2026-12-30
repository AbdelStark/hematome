;; Host calls without end. `fuel_remaining` counts, although it asks nobody.
(module
  (import "hematome_v1" "fuel_remaining" (func $fuel_remaining (result i64)))
  (func (export "run") (loop (drop (call $fuel_remaining)) (br 0))))
