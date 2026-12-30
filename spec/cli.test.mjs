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

const leb = (n) => (n < 128 ? [n] : [(n & 127) | 128, ...leb(n >> 7)])
const section = (id, ...items) => {
  const body = [items.length, ...items.flat()]
  return [id, ...leb(body.length), ...body]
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

const sha256 = (bytes) => createHash('sha256').update(bytes).digest()

// Function 0 is `fs_read`, 1 is the start function, 2 has nine locals and both arms of an `if`, and
// 3 is `run`. Together they produce every write kind, and the two writes with kind 0 that could have
// had another one: a failed growth and an empty reply.
const read = [0x41, 0, 0x41, 3, 0x42, 0, 0x41, 16, 0x41, 8, 0x10, 0, 0x1a]
const body = (locals, ...code) => [...leb(locals.length + code.flat().length + 1), ...locals, ...code.flat(), 0x0b]
const traced = wasm(
  section(1, [0x60, 5, I32, I32, I64, I32, I32, 1, I64], [0x60, 0, 0], [0x60, 1, I32, 1, I32], [0x60, 1, I32, 1, I64]),
  section(2, [...name('hematome_v1'), ...name('fs_read'), 0, 0]),
  section(3, [1], [2], [3]),
  section(4, [0x70, 0, 1]),
  section(5, [1, 1, 2]),
  section(6, [I32, 1, 0x41, 0, 0x0b]),
  section(7, [...name('run'), 0, 3]),
  [8, 1, 1],
  section(9, [0, 0x41, 0, 0x0b, 1, 2]),
  section(10,
    body([0], [0x41, 7, 0x24, 0]),
    body([1, 9, I64], [0x20, 0, 0x04, I32, 0x20, 0, 0x41, 1, 0x6a, 0x05, 0x41, 5, 0x0b]),
    body([0],
      // Narrow and wide stores, the first at an address with an offset.
      [0x41, 4, 0x41, 0xf8, 0xac, 0xd1, 0x91, 0x01, 0x3b, 0, 1], [0x41, 8, 0x42, 0x7e, 0x37, 3, 0],
      // Growth by one page, past the declared maximum, and by nothing.
      [0x41, 1, 0x40, 0, 0x1a], [0x41, 3, 0x40, 0, 0x1a], [0x41, 0, 0x40, 0, 0x1a],
      [0x20, 0, 0x41, 0, 0x11, 2, 0, 0x1a], [0x41, 0, 0x10, 2, 0x1a], read, read,
      [0x03, 0x40, 0x20, 0, 0x41, 1, 0x6b, 0x22, 0, 0x0d, 0, 0x0b],
      [0x02, 0x40, 0x20, 0, 0x0e, 1, 0, 0, 0x0b], [0x23, 0, 0xad])),
  section(11, [0, 0x41, 0, 0x0b, 3, ...Buffer.from('abc')]),
)

/// The committed file `name`, which has to hold `bytes`.
const fixture = (name, bytes) => {
  const path = fileURLToPath(new URL(`fixtures/${name}`, import.meta.url))
  if (process.env.UPDATE_FIXTURES) writeFileSync(path, Uint8Array.from(bytes))
  assert.deepEqual([...readFileSync(path)], [...bytes], name)
  return path
}

test('the executable reproduces the fixtures', () => {
  const module = fixture('trace.wasm', traced)
  const host = fixture('trace.hmhs', script([], [3, [65, 65, 65]], [0, []]))
  const trace = (rounds, ...options) => {
    const out = join(dir, 'fixture')
    const { status, out: [report] } = spec('trace', module, '--host', host, '--arg', `i32:${rounds}`, ...options, '-o', out)
    assert.deepEqual([status, report.ending, report.result], [0, 0, '7'])
    return readFileSync(out)
  }
  const short = trace(3)
  fixture('trace.hmst', short)
  const kinds = Array.from({ length: (short.length - 104) / 64 }, (_, n) => short.readUInt16LE(40 + 64 * n + 18))
  assert.deepEqual([...new Set(kinds)].sort(), [0, 1, 2, 3, 4, 5])
  // A long trace is only stored as its hash.
  const long = trace(2000, '--state-hashes')
  fixture('trace-2000.sha256', Buffer.from(`${sha256(long).toString('hex')}\n`))

  // Without the state records it is the trace that has none.
  const records = Array.from({ length: (long.length - 40) / 64 }, (_, n) => long.subarray(40 + 64 * n, 104 + 64 * n))
  const state = records.filter((r) => r.readBigUInt64LE(0) === 2n ** 64n - 2n)
  assert.deepEqual(state, [records[4096], records[8193]])
  assert.deepEqual(state.map((r) => r.readBigUInt64LE(8)), [4096n, 8192n])
  assert.deepEqual(Buffer.concat([long.subarray(0, 40), ...records.filter((r) => !state.includes(r))]), trace(2000))
  // The loop starts at step 49 and takes five steps per round. It no longer changes the memory. State
  // records come after the constant of round 809 and after the subtraction of round 1628.
  const memory = new Uint8Array(2 * 65536)
  memory.set([...Buffer.from('abc'), 0, 0, 0x78, 0x56, 0, 0xfe, ...Array(7).fill(0xff), 65, 65, 65])
  const prefix = (bytes) => sha256(bytes).subarray(0, 24)
  for (const [i, slots] of [[0, [1191n, 1191n, 1n]], [1, [372n, 371n]]]) {
    assert.deepEqual(state[i].subarray(16), Buffer.concat([prefix(memory), prefix(new Uint8Array(BigUint64Array.from(slots).buffer))]))
  }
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

test('a session keeps one instance, also after a trap', () => {
  // `add` adds its argument to a global and to the first word of the memory, and traps if it is 0.
  const module = file('session.wasm', wasm(
    section(1, [0x60, 1, I32, 1, I32], [0x60, 0, 0]),
    section(3, [0], [1]),
    section(5, [0, 1]),
    section(6, [I32, 1, 0x41, 5, 0x0b]),
    section(7, [...name('add'), 0, 0], [...name('sum "1"'), 3, 0], [...name(''), 0, 1]),
    section(10,
      body([0], [0x23, 0, 0x20, 0, 0x6a, 0x24, 0], [0x41, 0, 0x41, 0, 0x28, 2, 0, 0x20, 0, 0x6a, 0x36, 2, 0],
        [0x20, 0, 0x45, 0x04, 0x40, 0x00, 0x0b], [0x41, 0, 0x28, 2, 0]),
      body([0], [0x01])),
  ))
  const hex = (s) => Buffer.from(s).toString('hex')
  const session = (...lines) => spec('session', module, file('commands', Buffer.from(lines.join('\n'))))
  const { status, out } = session(`call ${hex('add')} i32:2`, `call ${hex('add')} i32:0`, `call ${hex('add')} i32:3`,
    `get ${hex('sum "1"')}`, 'call ')
  assert.equal(status, 0)
  assert.deepEqual(out.map((r) => [r.ending, r.result]), [[0, null], [0, '2'], [1, null], [0, '5'], [0, '10'], [0, null]])
  for (const line of ['call 00', `get ${hex('add')}`, `call ${hex('add')}`, `call ${hex('add')} i64:1`, 'x']) {
    assert.equal(session(line).status, 2, line)
  }
})

test('a session ends if the module does not start', () => {
  const start = file('start.wasm', wasm(section(1, [0x60, 0, 0]), section(3, [0]), [8, 1, 0], section(10, body([0], [0x00]))))
  const { status, out } = spec('session', start, file('commands', Buffer.from('call 00')))
  assert.deepEqual([status, out], [0, [{ ending: 1, result: null }]])
  assert.equal(spec('session', clock, file('commands', [])).status, 0)
})
