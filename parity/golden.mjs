// Writes the golden vectors of the current model version from the modules in vectors/ and the list
// below. The Lean executable makes every trace. Needs lake, and wat2wasm from WABT 1.0.42.
// usage: node parity/golden.mjs
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { WABT } from './corpus.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const FUEL = 1000000
/// Traces with more steps are only stored as their hash.
const STORED_STEPS = 4096

export const goldenDir = join(root, 'parity/golden', readFileSync(join(root, 'spec/VERSION'), 'utf8').trim())

const CREDENTIAL = 'hunter2'
const MIN32 = 2 ** 31, MIN64 = 2n ** 63n, MAX64 = 2n ** 64n - 1n

/// The replies of a host as `[result, bytes]`, in order, and the credential that it guards.
const script = (replies, credential = '') => ({ replies, credential })
const reply = (n) => [n, 'x'.repeat(n)]

/// [name, module, arguments, options]. A module exports the function `run`.
const VECTORS = [
  ['i32-small', 'i32', ['i32:7', 'i32:3']],
  ['i32-signs', 'i32', [`i32:${MIN32 + 1}`, 'i32:4294967295']],
  ['i32-zero', 'i32', ['i32:0', `i32:${MIN32}`]],
  ['i32-shift', 'i32', ['i32:2309737967', 'i32:37']],
  ['i64-small', 'i64', ['i64:7', 'i64:3']],
  ['i64-signs', 'i64', [`i64:${MIN64 + 1n}`, `i64:${MAX64}`]],
  ['i64-zero', 'i64', ['i64:0', `i64:${MIN64}`]],
  ['i64-shift', 'i64', ['i64:81985529216486895', 'i64:69']],
  ['i32-div', 'i32-div', ['i32:4294967289', 'i32:2']],
  ['i32-div-zero', 'i32-div', ['i32:1', 'i32:0']],
  ['i32-div-overflow', 'i32-div', [`i32:${MIN32}`, 'i32:4294967295']],
  ['i64-div', 'i64-div', [`i64:${MAX64 - 6n}`, 'i64:2']],
  ['i64-div-zero', 'i64-div', ['i64:1', 'i64:0']],
  ['i64-div-overflow', 'i64-div', [`i64:${MIN64}`, `i64:${MAX64}`]],
  ['memory', 'memory', ['i32:65520']],
  ['memory-zero', 'memory', ['i32:0']],
  ['memory-end', 'memory', ['i32:65529']],
  ['memory-wrap', 'memory', ['i32:4294967295']],
  ['grow', 'grow', ['i32:2']],
  ['grow-huge', 'grow', ['i32:65536']],
  ['grow-limit', 'grow', ['i32:256']],
  ['grow-fuel', 'grow', ['i32:4'], { fuel: 4097 }],
  ['control', 'control', ['i32:4']],
  ['table', 'table', ['i32:0']],
  ['table-type', 'table', ['i32:1']],
  ['table-empty', 'table', ['i32:2']],
  ['table-end', 'table', ['i32:3']],
  ['unreachable', 'unreachable', []],
  ['depth', 'depth', []],
  ['slots', 'slots', []],
  ['segments', 'segments', []],
  ['elements', 'elements', []],
  // The reply to `fs_list` is longer than its buffer. `fuel_remaining` uses no reply.
  ['host', 'host', [], { host: script([reply(64), [3, 'abc'], [11, ''], [0, 'y'.repeat(16)], [5, 'large'], [1234567890, ''], [0, ''], [64, 'z'.repeat(64)]]) }],
  ['host-denied', 'host', [], { host: script([reply(2)]) }],
  ['host-none', 'host', []],
  ['host-request-secret', 'read', ['i32:64'], { host: script([reply(1)], '/a.txt') }],
  ['host-reply-secret', 'read', ['i32:64'], { host: script([[7, CREDENTIAL]], CREDENTIAL) }],
  ['host-near-secret', 'read', ['i32:64'], { host: script([[6, CREDENTIAL.slice(0, 6)]], CREDENTIAL) }],
  ['host-range', 'read', ['i32:65529'], { host: script([reply(1)]) }],
  ['host-fuel', 'read', ['i32:64'], { host: script([reply(1)]), fuel: 71 }],
  ['host-limit', 'host-limit', []],
  ['fuel', 'countdown', ['i32:9'], { fuel: 40 }],
  ['countdown', 'countdown', ['i32:2000']],
]

/// The file format of a host script (RFC-0012).
export function encodeScript({ replies, credential }) {
  const bytes = (text) => [u32(text.length), Buffer.from(text, 'latin1')]
  const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b }
  const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b }
  return Buffer.concat([Buffer.from('HMHS\x01\x00', 'latin1'), ...bytes(credential),
    ...replies.flatMap(([result, text]) => [u64(result), ...bytes(text)])])
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const run = (command, args, cwd = root) => execFileSync(command, args, { cwd, encoding: 'utf8' })
  const dirty = run('git', ['status', '--porcelain', '--', 'spec'])
  if (dirty) {
    console.error(`spec/ has changes that are not committed, so the vectors would belong to no version:\n${dirty}`)
    process.exit(1)
  }
  const version = run('wat2wasm', ['--version']).trim()
  if (version !== WABT) throw new Error(`wat2wasm: need version ${WABT}, have ${version}`)
  run('lake', ['--wfail', 'build', 'hematome-spec'], join(root, 'spec'))
  const spec = join(root, 'spec/.lake/build/bin/hematome-spec')
  const temporary = mkdtempSync(join(tmpdir(), 'hematome-golden-'))
  rmSync(goldenDir, { recursive: true, force: true })
  mkdirSync(goldenDir, { recursive: true })
  const index = VECTORS.map(([name, module, args, { fuel = FUEL, host } = {}]) => {
    const wasm = join(goldenDir, `${module}.wasm`)
    run('wat2wasm', [join(root, 'parity/vectors', `${module}.wat`), '-o', wasm])
    const options = args.flatMap((a) => ['--arg', a])
    if (host) {
      writeFileSync(join(goldenDir, `${name}.hmhs`), encodeScript(host))
      options.push('--host', join(goldenDir, `${name}.hmhs`))
    }
    const output = join(temporary, name)
    const { ending, steps } = JSON.parse(run(spec, ['trace', wasm, ...options, '--fuel', `${fuel}`, '-o', output]))
    const trace = readFileSync(output)
    const stored = Number(steps) <= STORED_STEPS
    if (stored) writeFileSync(join(goldenDir, `${name}.hmst`), trace)
    return { name, module, args, fuel, host: Boolean(host), ending, stored, sha256: createHash('sha256').update(trace).digest('hex') }
  })
  rmSync(temporary, { recursive: true })
  writeFileSync(join(goldenDir, 'index.json'), `[\n${index.map((v) => `  ${JSON.stringify(v)}`).join(',\n')}\n]\n`)
  console.log(`golden: ${index.length} vectors in ${goldenDir.slice(root.length)}`)
}
