import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { CHARGES, unmetered } from './unmetered.mjs'
import { problems } from './schema.mjs'

const result = { id: 'loop', metric: 'metering_overhead', unit: 'percent', warmup: 5, samples: 30, median: 1.5, q1: -0.25, q3: 2, fuel: 200000000 }
const report = (change = {}, inResult = {}) => ({
  schema: 'hematome.bench/1', commit: 'a'.repeat(40), created: '2026-12-30T00:00:00.5Z', toolchain: { blood: '0.0.27', clang: '18.1.3' },
  runner: { class: 'local', cpu: 'a processor', cores: 4, memory_bytes: 1024 }, target: 'native', results: [{ ...result, ...inResult }], ...change,
})
const without = (object, name) => Object.fromEntries(Object.entries(object).filter(([n]) => n !== name))

test('a report matches the schema', () => {
  assert.deepEqual(problems(report()), [])
  assert.deepEqual(problems(report({ target: 'wasm32', toolchain: { ...report().toolchain, node: '24.0.0' } }, { id: 'hematome.wasm', metric: 'module_gzip', fuel: 0 })), [])
})

test('malformed reports do not match', () => {
  const bad = [
    null, [], {}, ...Object.keys(report()).map((name) => without(report(), name)), report({ more: 1 }),
    report({ schema: 'hematome.bench/2' }), report({ commit: 'main' }), report({ created: 'today' }), report({ target: 'arm64' }), report({ results: [] }),
    report({ runner: { ...report().runner, cores: 0 } }), report({ runner: { ...report().runner, host: 'x' } }), report({ toolchain: { blood: '0.0.27' } }), report({ toolchain: { blood: '0.0.27', clang: '18.1.3\nTarget:' } }), report({ toolchain: { ...report().toolchain, node: 'v24' } }),
    ...Object.keys(result).map((name) => report({ results: [without(result, name)] })),
    ...[{ id: 'other' }, { metric: 'speed' }, { unit: 'mph' }, { samples: 0 }, { samples: 1.5 }, { warmup: -1 }, { fuel: '100' }, { fuel: -1 }, { median: null }, { median: '1' },
      { median: 9 }, { q1: 1.75 }, { note: 'x' }].map((change) => report({}, change)),
  ]
  for (const r of bad) assert.notEqual(problems(r).length, 0, JSON.stringify(r))
})

test('the committed machine without charges is the generated one', () => {
  const folder = new URL('unmetered/', import.meta.url)
  const files = unmetered()
  assert.deepEqual(readdirSync(folder).sort(), Object.keys(files).sort())
  for (const [name, source] of Object.entries(files)) assert.equal(readFileSync(new URL(name, folder), 'utf8'), source, `${name}: run node bench/unmetered.mjs`)
})

test('it has no charge left', () => {
  const { 'machine.blood': machine, 'memory.blood': memory } = unmetered()
  for (const source of [machine, memory]) assert.doesNotMatch(source, /fuel -=|fuel < /)
  assert.equal(CHARGES.length, 6)
})
