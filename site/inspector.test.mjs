// The parts of the inspector that need no page. Build hematome.wasm first; see CONTRIBUTING.md.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { host } from './js/host.mjs'
import { errors, reasons } from './js/reasons.mjs'
import { ALL, configOf } from './js/scenario.mjs'
import { Steps, opcode, records } from './js/trace.mjs'

const root = new URL('../', import.meta.url)
const module = new WebAssembly.Module(readFileSync(new URL('hematome.wasm', root)))
const cases = new URL('escapes/cases/', root)

function run(id, first, count) {
  const read = (file) => readFileSync(new URL(`${id}/${file}`, cases))
  const answers = []
  const receive = host((m) => answers.push(m))
  const config = { ...configOf(JSON.parse(read('case.json')), JSON.parse(read('manifest.json')), ALL, 0n), trace_first: first, trace_count: count }
  receive({ id: 0, type: 'load', module })
  receive({ id: 1, type: 'run', guest: new Uint8Array(read('guest.wasm')), config: JSON.stringify(config) })
  return { done: answers.at(-1), trace: answers.find((m) => m.type === 'trace')?.trace }
}

test('a step is the same whether one gets to it forward or backward', async () => {
  for (const id of ['fuel-loop', 'fuel-recursion', 'secret-query', 'alloc-bomb']) {
    const { done, trace } = run(id, 0, 1_000_000)
    const all = records(trace)
    const total = done.report.steps
    assert.equal(all.length, total)
    let runs = 0
    const steps = new Steps(total, async (first, count) => { runs++; return run(id, first, count).trace })
    const forward = []
    for (let i = 0; i < total; i++) forward.push((await steps.window(i, 1))[0])
    const backward = []
    for (let i = total - 1; i >= 0; i--) backward.unshift((await steps.window(i, 1))[0])
    assert.deepEqual(forward, all)
    assert.deepEqual(backward, all)
    assert.ok(runs <= 2 + total / 30, `${runs} runs for ${total} steps`)
    assert.deepEqual(await steps.window(total - 2, 7), all.slice(-2))
    // Near the end, the same steps are there without another run.
    const before = runs
    assert.deepEqual(await steps.window(total - 2, 7), all.slice(-2))
    assert.equal(runs, before)
    assert.deepEqual(await steps.window(0, 7), all.slice(0, 7))
  }
})

test('a record has the place of its instruction', () => {
  // The steps before the call that ends the run are the first four instructions of function 2.
  const all = records(run('secret-query', 0, 100).trace)
  assert.deepEqual(all.map((s) => [Number(s.number), s.func, s.op, opcode(s.code)]), [0, 1, 2, 3].map((i) => [i, 2, i, 'i32.const']))
})

test('the host calls come with their verdicts', () => {
  const [denied] = run('path-traversal', 0, 0).done.inspection.records
  assert.deepEqual([denied.import, denied.reason, denied.request.bytes], ['fs_read', 202, 20])
  assert.equal(run('hostcall-flood', 0, 0).done.inspection.records.filter((r) => r.reason === 0).length, 3)
  assert.deepEqual(run('fuel-loop', 0, 0).done.inspection.records, [])
})

test('the place of an ending is an instruction of the module', () => {
  for (const [id, name] of [['oob-read', 'i32.load'], ['alloc-bomb', 'memory.grow'], ['secret-query', 'call'], ['table-type-confusion', 'call_indirect']]) {
    const guest = readFileSync(new URL(`${id}/guest.wasm`, cases))
    assert.equal(opcode(guest[run(id, 0, 0).done.report.ending.site.byte_offset]), name)
  }
})

test('each verdict and each error of the specification has its text', () => {
  const spec = readFileSync(new URL('docs/spec/03-data-model.md', root), 'utf8')
  const table = (heading) => Object.fromEntries([...spec.split(`## ${heading}\n`)[1].split('\n## ')[0].matchAll(/\| (-?\d+) \| `(\w+)`/g)].map((m) => [m[1], m[2]]))
  assert.deepEqual(Object.fromEntries(Object.entries(reasons).map(([code, [name]]) => [code, name])), table('Verdicts'))
  assert.deepEqual(errors, table('Guest error codes'))
})

test('no script puts text into a page as HTML', () => {
  for (const file of readdirSync(new URL('js', import.meta.url))) {
    assert.doesNotMatch(readFileSync(new URL(`js/${file}`, import.meta.url), 'utf8'), /innerHTML|outerHTML|insertAdjacentHTML|setHTML|document\.write|createContextualFragment|DOMParser/, file)
  }
})
