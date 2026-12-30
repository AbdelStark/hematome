// Runs the built hematome.wasm. Build it first; see CONTRIBUTING.md.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const module = new WebAssembly.Module(readFileSync(new URL('../hematome.wasm', import.meta.url)))

function open() {
  const wasm = new WebAssembly.Instance(module, {}).exports
  wasm.__wasm_call_ctors()
  const put = (bytes) => {
    const at = wasm.blood_alloc(bytes.length, 16) >>> 0
    new Uint8Array(wasm.memory.buffer, at, bytes.length).set(bytes)
    return [at, bytes.length]
  }
  return { wasm, put, text: (s) => put(new TextEncoder().encode(s)) }
}

test('SHA-256 matches the FIPS 180-4 example', () => {
  const { wasm, put, text } = open()
  const out = put(new Uint8Array(32))
  assert.equal(wasm.hm_probe_sha256(...text('abc'), ...out), 0)
  assert.equal(
    Buffer.from(new Uint8Array(wasm.memory.buffer, ...out)).toString('hex'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  )
})

test('JSON, a stateful layer and a boxed session work', () => {
  const { wasm, text } = open()
  assert.equal(wasm.hm_probe_state(...text('{"n": 20}')), 41n)
  assert.equal(wasm.hm_probe_state(...text('{"n": ')), 0n)
})
