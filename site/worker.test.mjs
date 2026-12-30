// Runs the worker host of the page in threads of Node.js. Build hematome.wasm first; see CONTRIBUTING.md.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, test } from 'node:test'
import { Worker } from 'node:worker_threads'
import { host } from './js/host.mjs'
import { Runner } from './js/runner.mjs'

const root = new URL('../', import.meta.url)
const module = new WebAssembly.Module(readFileSync(new URL('hematome.wasm', root)))
const guest = (id) => new Uint8Array(readFileSync(new URL(`escapes/cases/${id}/guest.wasm`, root)))
const manifest = (limits) => JSON.stringify({ schema: 'hematome.manifest/1', limits })
const LOOP = guest('fuel-loop')
const short = { manifest: manifest({ fuel: 1000 }) }
// Hours of work.
const endless = { manifest: manifest({ fuel: 1e15 }) }

// A thread with the two names of a browser worker that worker.mjs uses. `source` runs instead of it. As
// in a browser, messages wait until the script has run.
const spawned = []
const script = `await import(${JSON.stringify(new URL('js/worker.mjs', import.meta.url))})`
function thread(source = script) {
  const worker = new Worker(`(async () => {
    const { parentPort } = require('node:worker_threads')
    Object.assign(globalThis, { onmessage: null, postMessage: (m) => parentPort.postMessage(m) })
    ${source}
    parentPort.on('message', (data) => onmessage({ data }))
  })()`, { eval: true })
  const web = { postMessage: (m) => worker.postMessage(m), terminate() { this.ended = true; worker.terminate() } }
  worker.on('message', (data) => web.onmessage({ data }))
  worker.on('error', (error) => web.onerror(error))
  spawned.push(web)
  return web
}
after(() => { for (const w of spawned) w.terminate() })

const runner = (options) => new Runner(module, { spawn: () => thread(), ...options })

test('a run gives its report, its trace and a transcript that replays', async () => {
  const r = runner()
  const seen = []
  const done = await r.run(LOOP, { ...short, trace_first: 10, trace_count: 3 }, (m) => seen.push(m))
  assert.equal(done.type, 'done')
  assert.equal(done.report.ending.name, 'OutOfFuel')
  assert.equal(done.report.steps, 1000)
  assert.deepEqual(seen.map((m) => [m.type, m.trace.length]), [['trace', 40 + 3 * 64]])
  const again = await r.replay(LOOP, done.transcript)
  assert.deepEqual([again.report, again.transcript], [done.report, done.transcript])
  const refused = await r.run(guest('import-unknown'), short)
  assert.deepEqual([refused.type, refused.kind], ['failed', 'link'])
})

test('stop ends a running loop, and the next run works', async () => {
  const r = runner()
  const ended = await r.run(LOOP, endless, (m) => {
    assert.deepEqual([m.type, m.paused], ['progress', false])
    r.stop()
  })
  assert.deepEqual([ended.type, ended.kind], ['failed', 'stopped'])
  assert.equal((await r.run(LOOP, short)).type, 'done')
})

test('a paused run says nothing, is not taken for dead, and goes on', async () => {
  const r = runner({ patience: 400 })
  let paused = 0
  let later = 0
  const ended = await r.run(LOOP, endless, (m) => {
    if (m.paused) {
      paused = m.steps
      setTimeout(() => r.pause(false), 1000)
    } else if (paused) {
      assert.ok(m.steps > paused)
      if (++later === 3) r.stop()
    } else r.pause(true)
  })
  assert.ok(paused > 0)
  assert.equal(ended.kind, 'stopped')
  // Stop also ends a run that is paused.
  const other = await r.run(LOOP, endless, (m) => (m.paused ? r.stop() : r.pause(true)))
  assert.equal(other.kind, 'stopped')
})

test('a trap in Blood is a defect, and the next run works', async () => {
  let made = 0
  const answers = []
  let wake
  const receive = host((m) => { answers.push(m); wake?.() }, (m) => {
    const wasm = new WebAssembly.Instance(m, {}).exports
    // The first instance gets a buffer that is outside its memory.
    return made++ > 0 ? wasm : { ...wasm, hm_open: () => wasm.hm_open(0xfffffff0, 1000, 0, 0) }
  })
  receive({ id: 0, type: 'load', module })
  for (const id of [1, 2]) {
    receive({ id, type: 'run', guest: LOOP, config: JSON.stringify(short) })
    while (answers.at(-1).id !== id || !['done', 'failed'].includes(answers.at(-1).type)) await new Promise((resolve) => { wake = resolve })
  }
  assert.deepEqual(answers.map((m) => [m.id, m.type, m.kind]), [[0, 'ready', undefined], [1, 'failed', 'defect'], [2, 'done', undefined]])
})

test('a run ignores a message for another one, and only one runs at a time', async () => {
  const answers = []
  const ended = new Promise((resolve) => {
    const receive = host((m) => {
      answers.push([m.id, m.type, m.kind])
      if (m.type === 'progress') receive({ id: answers.length < 5 ? 2 : 1, type: 'stop' })
      if (m.id === 1 && m.type === 'failed') resolve()
    })
    receive({ id: 0, type: 'load', module })
    receive({ id: 1, type: 'run', guest: LOOP, config: JSON.stringify(endless) })
    receive({ id: 2, type: 'run', guest: LOOP, config: JSON.stringify(endless) })
  })
  await ended
  const progress = [1, 'progress', undefined]
  assert.deepEqual(answers, [[0, 'ready', undefined], progress, [2, 'failed', 'busy'], progress, progress, [1, 'failed', 'stopped']])
})

test('a malformed message is ignored by the worker', () => {
  const answers = []
  const receive = host((m) => answers.push(m))
  const bytes = new Uint8Array()
  for (const message of [
    undefined, null, 7, 'run', [], {}, { type: 'run' }, { id: 1 }, { id: '1', type: 'stop' }, { id: 1.5, type: 'stop' },
    { id: 1, type: 'constructor' }, { id: 1, type: '__proto__' }, { id: 1, type: ['stop'] }, { id: 1, type: 'load' }, { id: 1, type: 'load', module: {} },
    { id: 1, type: 'run', guest: [0], config: '{}' }, { id: 1, type: 'run', guest: bytes }, { id: 1, type: 'run', guest: bytes, config: {} },
    { id: 1, type: 'replay', guest: bytes, transcript: 'x' }, { id: 1, type: 'pause' }, { id: 1, type: 'pause', on: 1 },
    { id: 1, type: 'pause', on: true }, { id: 1, type: 'stop' }, { id: 1, type: 'done' },
  ]) receive(message)
  assert.deepEqual(answers, [])
  receive({ id: 1, type: 'run', guest: bytes, config: '{}' })
  assert.deepEqual(answers.map((m) => m.message), ['nothing is loaded'])
})

test('a malformed message is ignored by the page, and so is one of another run', async () => {
  const r = new Runner(module, { spawn: () => thread(`onmessage = ({ data }) => {
    if (data.type === 'load') return postMessage({ id: 0, type: 'ready' })
    const { id } = data
    for (const m of [null, 'done', {}, { id }, { id, type: 'done' }, { id, type: 'done', report: null, transcript: new Uint8Array() }, { id, type: 'failed' },
      { id, type: 'progress', steps: 'x', paused: false }, { id, type: 'trace', trace: [] }, { id, type: 'toString' }, { id: id + 1, type: 'failed', kind: 'x', message: '' },
      { id, type: 'failed', kind: 'right', message: '' }]) postMessage(m)
  }`) })
  const seen = []
  assert.equal((await r.run(LOOP, short, (m) => seen.push(m))).kind, 'right')
  assert.deepEqual(seen, [])
})

test('a worker that hangs is ended, and the next run gets a new one', async () => {
  let made = 0
  const hung = "onmessage = ({ data }) => { if (data.type === 'load') postMessage({ id: 0, type: 'ready' }); else for (;;); }"
  const r = runner({ patience: 1000, spawn: () => thread(made++ === 0 ? hung : undefined) })
  assert.equal((await r.run(LOOP, short)).kind, 'unresponsive')
  assert.equal((await r.run(LOOP, short)).type, 'done')
  assert.equal(made, 2)
  assert.deepEqual(spawned.slice(-2).map((w) => w.ended), [true, undefined])
})

test('a worker that takes long to load is not taken for dead', async () => {
  const r = runner({ patience: 300, spawn: () => thread(`await new Promise((resolve) => setTimeout(resolve, 900)); ${script}`) })
  assert.equal((await r.run(LOOP, short)).type, 'done')
})

test('a worker that does not start is a defect, and is not started again without a run', async () => {
  let made = 0
  const r = runner({ spawn: () => { made++; return thread("throw new Error('no')") } })
  assert.equal((await r.run(LOOP, short)).kind, 'defect')
  await new Promise((resolve) => setTimeout(resolve, 200))
  assert.equal(made, 1)
})

test('one run at a time, and close ends it', async () => {
  const r = runner()
  const first = r.run(LOOP, endless)
  assert.throws(() => r.run(LOOP, short), /another run/)
  r.close()
  assert.equal((await first).kind, 'stopped')
  r.stop()
  r.pause(true)
  r.close()
  assert.equal((await r.run(LOOP, short)).type, 'done')
})
