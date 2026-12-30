// The golden vectors reach every opcode and every trap code. usage: node --test parity/golden.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { goldenDir } from './golden.mjs'

const index = JSON.parse(readFileSync(join(goldenDir, 'index.json'), 'utf8'))
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

/// Opcodes of the integer profile that can complete a step. `block`, `loop` and `end` emit no code,
/// `if` and `else` become 0x104 and 0x105, and `unreachable` only appears as trap 1.
const OPCODES = [
  0x01, ...range(0x0c, 0x11), 0x1a, 0x1b, ...range(0x20, 0x24), 0x28, 0x29, ...range(0x2c, 0x37), ...range(0x3a, 0x42),
  ...range(0x45, 0x5a), ...range(0x67, 0x8a), 0xa7, 0xac, 0xad, 0x104, 0x105,
]

test('every opcode completes a step in a stored trace', () => {
  const seen = new Set()
  for (const { name } of index.filter((v) => v.stored)) {
    const trace = readFileSync(join(goldenDir, `${name}.hmst`))
    for (let at = 40; at < trace.length - 64; at += 64) seen.add(trace.readUInt16LE(at + 16))
  }
  assert.deepEqual([...seen].sort((a, b) => a - b), OPCODES)
})

test('every ending occurs', () => {
  assert.deepEqual([...new Set(index.map((v) => v.ending))].sort((a, b) => a - b), range(0, 14))
})
