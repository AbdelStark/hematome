import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { benchmarks, proofs } from './figures.mjs'

const commit = 'a'.repeat(40)
const result = (id, metric, unit, q1, median, q3, samples = 30) => ({ id, metric, unit, warmup: 5, samples, median, q1, q3, fuel: 100 })
const report = (results, target = 'native') => ({
  schema: 'hematome.bench/1', commit, created: '2026-12-30T10:00:00Z', toolchain: { blood: '0.0.27', clang: '18.1.3' },
  runner: { class: 'local', cpu: 'CPU <1>', cores: 4, memory_bytes: 1024 }, target, results,
})
const loop = result('loop', 'instructions_per_second', '1/s', 100e6, 150e6, 200e6)

test('without a report there is a message, and no number', () => {
  assert.equal(benchmarks([]), '<p>No measurement is published yet, so there are no numbers here.</p>')
})

test('a metric that a report does not have is left out', () => {
  const html = benchmarks([report([result('tiny', 'cold_start', 'ns', 90400, 103564, 120000)])])
  assert.match(html, /<b>104 µs<\/b> quartiles 90.4 to 120</)
  assert.doesNotMatch(html, /<table|fuel|instance|NaN|undefined|<b>0/)
})

test('bars have one scale, from zero to the largest quartile of all reports', () => {
  const html = benchmarks([report([loop]), report([result('loop', 'instructions_per_second', '1/s', 20e6, 40e6, 50e6)], 'wasm32')])
  const widths = [...html.matchAll(/class="bar" y="25%" width="([\d.]+%)" height="50%" rx/g)].map((m) => m[1])
  assert.deepEqual(widths, ['75.00%', '20.00%'])
  assert.deepEqual([...html.matchAll(/class="range" x1="([\d.]+%)" x2="([\d.]+%)"/g)].map((m) => m.slice(1)), [['50.00%', '100.00%'], ['10.00%', '25.00%']])
  assert.match(html, /<td>150<\/td><td>100 to 200<\/td>/)
  assert.match(html, /Native build[\s\S]*WebAssembly build/)
})

test('a figure has its conditions, and no text of a report is markup', () => {
  assert.match(benchmarks([report([loop])]), /CPU &lt;1&gt;, 4 cores, runner class local, on 2026-12-30, commit aaaaaaa, Blood 0\.0\.27, Clang 18\.1\.3/)
})

test('one sample has no quartiles', () => {
  assert.match(benchmarks([report([result('calls', 'transcript_per_1000_calls', 'bytes', 92304, 92304, 92304, 1)])]), /<b>90.1 KiB<\/b> the same in each run/)
})

test('a malformed report stops the build', () => {
  assert.throws(() => benchmarks([report([{ ...loop, median: null }])]), /malformed/)
})

test('the proof status needs the output of the gate for the same commit', () => {
  assert.match(proofs(`${commit}\naxioms: ok (43 theorems)\n`, commit), /Lean checked the six theorems/)
  for (const output of [undefined, '', `${'b'.repeat(40)}\naxioms: ok (43 theorems)\n`, `${commit}\nerror: x depends on sorryAx\n`]) {
    assert.match(proofs(output, commit), /without a result/)
  }
})

test('the theorems on the front page are protected by the gate', () => {
  const page = readFileSync(new URL('pages/index.html', import.meta.url), 'utf8')
  const names = [...page.match(/id="proven-title"[\s\S]*?<\/ol>/)[0].matchAll(/<code>(\w+)<\/code>/g)].map((m) => m[1])
  const statements = readFileSync(new URL('../spec/Statements.lean', import.meta.url), 'utf8')
  assert.equal(names.length, 4)
  for (const name of names) assert.match(statements, new RegExp(`^theorem (\\w+\\.)*${name}\\b`, 'm'), name)
})
