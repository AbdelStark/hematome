// Runs the sessions of the built hematome.wasm. Build it first; see CONTRIBUTING.md.
// usage: node web/test.mjs
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'

const module = new WebAssembly.Module(readFileSync(new URL('../hematome.wasm', import.meta.url)))
const cases = new URL('../escapes/cases/', import.meta.url)
const ALL = 2n ** 64n - 1n
const [NO_SESSION, PAUSED, ENDED, REFUSED] = [0, 1, 2, 3]
const [REPORT, TRANSCRIPT, TRACE, ERROR] = [0, 1, 2, 3]

function instance() {
  const wasm = new WebAssembly.Instance(module, {}).exports
  wasm.__wasm_call_ctors()
  const buffer = (length) => [wasm.blood_alloc(Math.max(length, 1), 16) >>> 0, length]
  const put = (data) => {
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data
    const at = buffer(bytes.length)
    new Uint8Array(wasm.memory.buffer, ...at).set(bytes)
    return at
  }
  const host = {
    wasm,
    open: (guest, config) => wasm.hm_open(...put(guest), ...put(typeof config === 'string' ? config : JSON.stringify(config))),
    replay: (guest, transcript) => wasm.hm_replay(...put(guest), ...put(transcript)),
    read(session, what) {
      const out = buffer(Number(wasm.hm_read(session, what, 0, 0)))
      assert.equal(Number(wasm.hm_read(session, what, ...out)), out[1])
      return Buffer.from(new Uint8Array(wasm.memory.buffer, ...out))
    },
    // Everything that a session has at the end, with `slice` steps in each call.
    finish(session, slice) {
      let status
      do status = wasm.hm_step(session, slice)
      while (status === PAUSED)
      const all = { status, report: host.read(session, REPORT), transcript: host.read(session, TRANSCRIPT), trace: host.read(session, TRACE), error: host.read(session, ERROR) }
      wasm.hm_close(session)
      return all
    },
  }
  return host
}

const read = (id, file) => readFileSync(new URL(`${id}/${file}`, cases))

// An escape case as a config. Its canaries are in the places of {0}, {1} and so on.
function config(id) {
  const c = JSON.parse(read(id, 'case.json'))
  const secrets = (c.canaries ?? []).map((s, i) => (s === 'fresh' ? `canary-${i}-of-the-web-test-0123456789` : s))
  const fill = (text) => secrets.reduce((t, s, i) => t.replaceAll(`{${i}}`, s), text)
  return {
    expect: c.expect,
    setup: {
      manifest: read(id, 'manifest.json').toString(), entry: c.entry ?? 'run', args: c.args ?? [], secrets,
      files: (c.files ?? []).map((f) => ({ ...f, contents: fill(f.contents) })),
      replies: (c.replies ?? []).map((r) => ({ ...r, headers: (r.headers ?? []).map((h) => ({ ...h, value: fill(h.value) })), body: fill(r.body) })),
      trace_count: 10_000,
    },
  }
}

// The line of `expect` without the reason, which a report does not have.
function ending({ status, report, error }) {
  if (status === REFUSED) return JSON.parse(error).kind
  const r = JSON.parse(report)
  assert.equal(r.schema, 'hematome.report/1')
  const { code, site } = r.ending
  return `trap ${code}, function ${site.func}, op ${site.op}, steps ${r.steps}, fuel left ${r.fuel.left}`
}

test('the module has no imports', () => assert.deepEqual(WebAssembly.Module.imports(module), []))

for (const id of readdirSync(cases)) {
  test(`${id} ends as the escape suite expects, whatever the slices are`, () => {
    const { expect, setup } = config(id)
    const host = instance()
    const guest = read(id, 'guest.wasm')
    const whole = host.finish(host.open(guest, setup), ALL)
    assert.equal(ending(whole), expect.startsWith('trap') ? expect.replace(/, reason \d+/, '') : 'link')
    for (const slice of [1n, 7n, 10_000n]) assert.deepEqual(host.finish(host.open(guest, setup), slice), whole)
    if (whole.status === REFUSED) return
    for (const slice of [1n, 7n, 10_000n, ALL]) {
      const again = host.finish(host.replay(guest, whole.transcript), slice)
      assert.deepEqual(again, { ...whole, trace: Buffer.alloc(0) })
    }
  })
}

test('a number that is no session is an error and not a trap', () => {
  const host = instance()
  const { wasm } = host
  const { setup } = config('fuel-loop')
  const guest = read('fuel-loop', 'guest.wasm')
  const closed = host.open(guest, setup)
  assert.notEqual(closed, 0n)
  wasm.hm_close(closed)
  const open = host.open(guest, setup)
  assert.notEqual(open, closed)
  for (const n of [0n, 1n, closed, open + 1n, 2n ** 63n, ALL]) {
    assert.equal(wasm.hm_step(n, 1n), NO_SESSION)
    for (let what = 0; what < 5; what++) assert.equal(host.read(n, what).length, 0)
    wasm.hm_close(n)
  }
  // The session that is open did not notice, and an ended one stays ended.
  assert.equal(wasm.hm_step(open, 1n), PAUSED)
  for (const what of [REPORT, TRANSCRIPT, ERROR, 9]) assert.equal(host.read(open, what).length, 0)
  assert.equal(wasm.hm_step(open, ALL), ENDED)
  const report = host.read(open, REPORT)
  assert.equal(wasm.hm_step(open, ALL), ENDED)
  assert.deepEqual(host.read(open, REPORT), report)
})

test('two sessions do not share anything', () => {
  const host = instance()
  const ids = ['fuel-recursion', 'secret-echo-reply', 'fuel-loop']
  const alone = ids.map((id) => host.finish(host.open(read(id, 'guest.wasm'), config(id).setup), ALL))
  const sessions = ids.map((id) => host.open(read(id, 'guest.wasm'), config(id).setup))
  for (let i = 0; i < 20; i++) for (const s of sessions) host.wasm.hm_step(s, 3n)
  assert.deepEqual(sessions.map((s) => host.finish(s, 5n)), alone)
})

test('a short buffer gets the start and the whole length', () => {
  const host = instance()
  const session = host.open(read('fuel-loop', 'guest.wasm'), config('fuel-loop').setup)
  host.wasm.hm_step(session, ALL)
  const whole = host.read(session, REPORT)
  const at = host.wasm.blood_alloc(16, 16) >>> 0
  new Uint8Array(host.wasm.memory.buffer, at, 16).fill(0xff)
  assert.equal(Number(host.wasm.hm_read(session, REPORT, at, 8)), whole.length)
  const got = Buffer.from(new Uint8Array(host.wasm.memory.buffer, at, 16))
  assert.deepEqual(got, Buffer.concat([whole.subarray(0, 8), Buffer.alloc(8, 0xff)]))
})
