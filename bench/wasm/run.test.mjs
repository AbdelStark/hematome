// Needs hematome.wasm in the root of the repository.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { machine, quartile, workloads } from './run.mjs'

test('the reduced workloads end like the native machine and the Lean model', () => {
  for (const w of workloads) {
    const { report } = machine(w, w.reduced.args).run(w.reduced.result)
    assert.deepEqual([report.steps, report.fuel.left], [w.reduced.steps, w.reduced.fuel_left], w.id)
  }
})

test('a wrong result, another type and a trap are errors', () => {
  const [fib] = workloads
  for (const wrong of ['i32:56', 'i64:55']) assert.throws(() => machine(fib, ['i32:10']).run(wrong), /and not/)
  assert.throws(() => machine({ ...fib, fuel: 1000 }, ['i32:10']).run('i32:55'), /and not/)
  assert.throws(() => machine(fib, ['i64:10']).run('i32:55'), /fib: /)
})

test('quartiles are those of the native harness', () => {
  for (const [samples, want] of [[[7], [7, 7, 7]], [[1, 2], [1, 1, 1]], [[50, 20, 30, 40, 10], [20, 30, 40]], [[-100, 0, 100, 200], [-25, 50, 125]]]) {
    assert.deepEqual([1, 2, 3].map((q) => quartile(samples, q)), want)
  }
})
