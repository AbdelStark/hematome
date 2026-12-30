// Runs the built executable. usage: lake build hematome-spec && node --test cli.test.mjs
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const exe = fileURLToPath(new URL('.lake/build/bin/hematome-spec', import.meta.url))
const dir = mkdtempSync(join(tmpdir(), 'hematome-spec-'))
after(() => rmSync(dir, { recursive: true }))

const file = (name, bytes) => {
  writeFileSync(join(dir, name), Uint8Array.from(bytes))
  return join(dir, name)
}
const spec = (...args) => {
  const { status, stdout, stderr } = spawnSync(exe, args, { encoding: 'utf8' })
  return { status, stderr, out: stdout.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) }
}

// Sections and functions are shorter than 128 bytes, so every length is one byte.
const section = (id, ...items) => {
  const body = [items.length, ...items.flat()]
  return [id, body.length, ...body]
}
const name = (s) => [s.length, ...Buffer.from(s)]
const I32 = 0x7f, I64 = 0x7e
const wasm = (...sections) => [0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, ...sections.flat()]
/// One exported function `run`, with one page of memory and `clock_now` as function 0.
const guest = (params, results, code) => wasm(
  section(1, [0x60, 0, 1, I64], [0x60, params.length, ...params, results.length, ...results]),
  section(2, [...name('hematome_v1'), ...name('clock_now'), 0, 0]),
  section(3, [1]),
  section(5, [0, 1]),
  section(7, [...name('run'), 0, 1]),
  section(10, [code.length + 2, 0, ...code, 0x0b]),
)
const u32 = (n) => [...new Uint8Array(new Uint32Array([n]).buffer)]
const script = (credential, ...replies) =>
  [...Buffer.from('HMHS'), 1, 0, ...u32(credential.length), ...credential,
    ...replies.flatMap(([result, bytes]) => [result, 0, 0, 0, 0, 0, 0, 0, ...u32(bytes.length), ...bytes])]

// Stores the argument at address 8, then counts it down to 0 in a loop.
const countdown = guest([I32], [I32], [0x41, 8, 0x20, 0, 0x36, 2, 0, 0x03, 0x40, 0x20, 0, 0x41, 1, 0x6b, 0x22, 0,
  0x0d, 0, 0x0b, 0x20, 0])
const loop = file('loop.wasm', countdown)
const clock = file('clock.wasm', guest([], [I64], [0x10, 0]))

test('two traces of a run are equal, and records have 64 bytes', () => {
  const traces = ['a', 'b'].map((f) => {
    const { status, out } = spec('trace', loop, '--arg', 'i32:3', '-o', join(dir, f))
    assert.equal(status, 0)
    return { ...out[0], bytes: readFileSync(join(dir, f)) }
  })
  assert.deepEqual(traces[0], traces[1])
  const { bytes, steps, ending, result } = traces[0]
  // Three instructions for the store, five in each of three rounds, and one before `return`.
  assert.deepEqual([steps, ending, result], ['19', 0, '0'])
  assert.equal(bytes.length, 40 + 64 * (19 + 1))
  assert.equal(bytes.toString('latin1', 0, 4), 'HMST')
  assert.deepEqual([bytes.readUInt16LE(4), bytes.readUInt16LE(6)], [1, 1])
  assert.deepEqual(bytes.subarray(8, 40), createHash('sha256').update(Uint8Array.from(countdown)).digest())
})

test('records and the final record hold the documented fields', () => {
  assert.equal(spec('trace', loop, '--arg', 'i32:3', '--fuel', '100', '-o', join(dir, 'c')).status, 0)
  const bytes = readFileSync(join(dir, 'c'))
  const at = (n) => bytes.subarray(40 + 64 * n, 104 + 64 * n)
  const fields = (r) => [r.readBigUInt64LE(0), r.readUInt32LE(8), r.readUInt32LE(12), r.readUInt16LE(16),
    r.readUInt16LE(18), r.readUInt32LE(20), r.readBigUInt64LE(24), r.readBigUInt64LE(32), r.readBigUInt64LE(40),
    r.readBigUInt64LE(48), r.readUInt32LE(56), r.readUInt32LE(60)]
  // step, function, op, opcode, write kind, slots, fuel, top, address, value, width, depth
  assert.deepEqual(fields(at(0)), [0n, 1, 0, 0x41, 0, 2, 99n, 8n, 0n, 0n, 0, 1])
  assert.deepEqual(fields(at(2)), [2n, 1, 2, 0x36, 1, 1, 97n, 0n, 8n, 3n, 4, 1])
  assert.deepEqual(fields(at(6)), [6n, 1, 6, 0x22, 2, 2, 93n, 2n, 0n, 2n, 0, 1])
  const last = at(19)
  const memory = new Uint8Array(65536)
  memory[8] = 3
  assert.deepEqual([last.readBigUInt64LE(0), last.readUInt32LE(8), last.readUInt32LE(12), last.readUInt32LE(16),
    last.readUInt32LE(20), last.readBigUInt64LE(24), last.readBigUInt64LE(32), last.readBigUInt64LE(40)],
  [2n ** 64n - 1n, 1, 9, 0, 1, 80n, 0n, 1n])
  assert.deepEqual(last.subarray(48), createHash('sha256').update(memory).digest().subarray(0, 16))
})

test('host scripts answer calls, deny the next one and block a credential', () => {
  const run = (bytes) => spec('run', clock, '--host', file('host', bytes)).out[0]
  assert.equal(run(script([], [7, []])).result, '7')
  assert.equal(run(script([])).ending, 12)
  assert.equal(run(script([1, 2], [7, [1, 2]])).ending, 13)
  assert.equal(run(script([1, 2], [7, [1]])).result, (2n ** 64n - 4n).toString())
  assert.equal(spec('run', clock).out[0].ending, 12)
  assert.equal(spec('run', clock, '--host', file('host', script([], [7, [1]]).slice(0, -1))).status, 2)
})

test('traps never report the reserved code', () => {
  const div = [0x41, 1, 0x20, 0, 0x6d]
  const cases = [
    [[0x00], 1], [div, 2], [[0x41, 0x80, 0x80, 0x80, 0x80, 0x78, 0x41, 0x7f, 0x6d], 3], [[0x41, 0x7f, 0x28, 0, 0], 4],
    [[0x03, 0x40, 0x0c, 0, 0x0b, 0], 8], [[0x20, 0, 0x10, 1], 9], [[0x41, 0x80, 4, 0x40, 0], 11],
  ]
  for (const [code, ending] of cases) {
    const { out } = spec('run', file('trap.wasm', guest([I32], [I32], code)), '--arg', 'i32:0', '--fuel', '100000')
    assert.equal(out[0].ending, ending)
  }
})

test('check reports one line for each module', () => {
  const bad = file('bad.wasm', wasm([12, 0]))
  const noResult = guest([], [I32], [])
  const untyped = file('untyped.wasm', noResult)
  const { status, out } = spec('check', loop, bad, untyped)
  assert.equal(status, 3)
  assert.deepEqual(out.map((o) => [o.class, o.code, o.name, o.at]),
    [['valid', undefined, undefined, undefined], ['malformed', 7, 'unknownSection', 8], ['invalid', 1, 'typeMismatch', noResult.length - 1]])
})

test('refusals leave no output file', () => {
  const out = join(dir, 'none')
  assert.equal(spec('trace', loop, '-o', out).status, 2)
  assert.equal(spec('trace', loop, '--entry', 'x', '-o', out).status, 2)
  assert.equal(spec('trace', loop, '--arg', 'i32:4294967296', '-o', out).status, 2)
  assert.equal(spec('trace', file('bad.wasm', []), '-o', out).status, 3)
  const wrong = wasm(section(1, [0x60, 0, 0]), section(2, [...name('env'), ...name('f'), 0, 0]))
  assert.match(spec('trace', file('wrong.wasm', wrong), '-o', out).stderr, /import 0: unknownModule/)
  const big = wasm(section(5, [0, 0x81, 2]))
  assert.equal(spec('trace', file('big.wasm', big), '-o', out).status, 3)
  assert.equal(spec('run', join(dir, 'missing')).status, 1)
  assert.ok(!existsSync(out) && !existsSync(`${out}.part`))
})
