import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { compare } from './compare.mjs'
import { problems } from './schema.mjs'

const report = (q1, median, q3, change = {}) => ({
  target: 'native', runner: { class: 'local', cpu: 'a', cores: 4, memory_bytes: 1 },
  results: [{ id: 'loop', metric: 'instructions_per_second', unit: '1/s', median, q1, q3 }], ...change,
})
const base = report(98, 100, 102)

test('a median that moved by more than 10% with separate quartiles is a change', () => {
  assert.deepEqual(compare(base, report(118, 120, 122)).changes, ['loop instructions_per_second: 100 to 120 1/s (+20.0%)'])
  assert.deepEqual(compare(base, report(78, 80, 82)).changes, ['loop instructions_per_second: 100 to 80 1/s (-20.0%)'])
})

test('a small move is none, and neither is one with quartiles that overlap or touch', () => {
  for (const now of [base, report(109, 110, 111), report(89, 90, 91), report(102, 120, 130), report(70, 80, 98)]) assert.deepEqual(compare(base, now), { changes: [] })
  assert.equal(compare(base, report(110, 111, 112)).changes.length, 1)
})

test('another machine, class or target is not compared, and no percentage is given', () => {
  const runner = base.runner
  for (const change of [{ runner: { ...runner, cpu: 'b' } }, { runner: { ...runner, class: 'github' } }, { target: 'wasm32' }]) {
    const { different, changes } = compare(base, report(1, 2, 3, change))
    assert.match(different, /^not comparable: /)
    assert.doesNotMatch(different, /%/)
    assert.deepEqual(changes, [])
  }
})

test('a metric that is missing is a change', () => {
  assert.match(compare(base, { ...base, results: [] }).changes[0], /missing/)
})

test('the committed baselines are reports of their target on the reference runner', () => {
  for (const target of ['native', 'wasm32']) {
    const baseline = JSON.parse(readFileSync(new URL(`results/${target}.json`, import.meta.url), 'utf8'))
    assert.deepEqual(problems(baseline), [])
    assert.deepEqual([baseline.target, baseline.runner.class], [target, 'github-ubuntu-24.04-x64'])
  }
})
