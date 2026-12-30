import assert from 'node:assert/strict'
import { test } from 'node:test'
import { imports } from './wasm-imports.mjs'

const header = [0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]

test('accepts a module without imports', () => {
  assert.deepEqual(imports(new Uint8Array(header)), [])
})

test('reports an import', () => {
  // (module (import "a" "b" (memory 1)))
  assert.deepEqual(imports(new Uint8Array([...header, 2, 8, 1, 1, 0x61, 1, 0x62, 2, 0, 1])), ['a.b (memory)'])
})
