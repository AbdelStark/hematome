// Builds the modules in workloads/ and writes workloads.json: what `blood test bench` and the harness
// expect. The results of the full sizes come from the WebAssembly engine of Node.js, and those of the
// reduced sizes from the Lean model. Needs lake, and wat2wasm from WABT 1.0.42.
// usage: node bench/workloads.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WABT } from '../parity/corpus.mjs'
import { encodeScript } from '../parity/golden.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const folder = join(root, 'bench/workloads')
const run = (command, args, cwd = root) => execFileSync(command, args, { cwd, encoding: 'utf8' })

// RFC-0016 has the sizes and the fuel. `known` is a result that does not depend on any engine.
const workloads = [
  { id: 'fib', size: 27, reduced: 10, fuel: 100_000_000, known: 196_418 },
  { id: 'sieve', size: 1_048_576, reduced: 1000, fuel: 100_000_000, known: 82_025 },
  { id: 'loop', size: 10_000_000, reduced: 1000, fuel: 200_000_000 },
  { id: 'tiny', fuel: 100, known: 42 },
  { id: 'calls', size: 1000, reduced: 5, fuel: 1_000_000, type: 'i64', known: 1_000_000n * 499_500n + 65_000n },
]
const TICK = 1_000_000n
const FILE = '\x01'.repeat(64)

// The module of a cold start has 10 KiB, as section 08 of the specification says. Its first function
// returns a constant, and the others are only there to be decoded and validated.
function tiny() {
  const other = (i) => `(func (param i32 i32) (result i32) (local i32)
    (local.set 2 (i32.add (local.get 0) (i32.const ${i})))
    (block (loop (br_if 1 (i32.eqz (local.get 1)))
      (local.set 2 (i32.xor (i32.mul (local.get 2) (i32.const 31)) (local.get 1)))
      (local.set 1 (i32.sub (local.get 1) (i32.const 1))) (br 0)))
    (local.get 2))`
  return `(module (func (export "run") (result i32) (i32.const 42))\n${Array.from({ length: 222 }, (_, i) => other(1000 + i)).join('\n')})\n`
}

// Runs a module in Node.js, with the host that the harness gives it.
function engine(wasm, args) {
  let calls = 0n
  const memory = () => instance.exports.memory.buffer
  const instance = new WebAssembly.Instance(new WebAssembly.Module(wasm), { hematome_v1: {
    clock_now: () => calls++ * TICK,
    fs_read: (path, length, offset, at, room) => {
      assert.deepEqual([Buffer.from(memory(), path, length).toString(), offset, room], ['/data/input', 0n, 64])
      Buffer.from(memory(), at, room).write(FILE, 'latin1')
      return 64n
    },
  } })
  return instance.exports.run(...args)
}

const version = run('wat2wasm', ['--version']).trim()
if (version !== WABT) throw new Error(`wat2wasm: need version ${WABT}, have ${version}`)
run('lake', ['--wfail', 'build', 'hematome-spec'], join(root, 'spec'))
const temporary = mkdtempSync(join(tmpdir(), 'hematome-bench-'))
const list = workloads.map(({ id, size, reduced, fuel, known, type = 'i32' }) => {
  const [source, module] = [join(temporary, 'tiny.wat'), join(folder, `${id}.wasm`)]
  if (id === 'tiny') writeFileSync(source, tiny())
  run('wat2wasm', [id === 'tiny' ? source : join(folder, `${id}.wat`), '-o', module])
  const wasm = readFileSync(module)
  const expected = (n) => engine(wasm, n === undefined ? [] : [n])
  const result = expected(size)
  if (known !== undefined) assert.equal(result, known, id)

  const args = (n) => (n === undefined ? [] : [`i32:${n}`])
  const options = args(reduced).flatMap((a) => ['--arg', a])
  if (id === 'calls') {
    const replies = Array.from({ length: reduced }, (_, i) => [[BigInt(i) * TICK, ''], [64, FILE]]).flat()
    writeFileSync(join(temporary, 'host'), encodeScript({ replies, credential: '' }))
    options.push('--host', join(temporary, 'host'))
  }
  const model = JSON.parse(run(join(root, 'spec/.lake/build/bin/hematome-spec'), ['run', module, ...options, '--fuel', `${fuel}`]))
  assert.equal(model.ending, 0, id)
  const bits = type === 'i64' ? 64 : 32
  assert.equal(BigInt.asIntN(bits, BigInt(model.result)), BigInt(expected(reduced)), `${id}: the model and Node.js differ`)
  return { id, args: args(size), fuel, result: `${type}:${result}`,
    reduced: { args: args(reduced), result: `${type}:${BigInt.asIntN(bits, BigInt(model.result))}`, steps: Number(model.steps), fuel_left: Number(model.fuel) } }
})
rmSync(temporary, { recursive: true })
writeFileSync(join(root, 'bench/workloads.json'), `[\n${list.map((w) => `  ${JSON.stringify(w)}`).join(',\n')}\n]\n`)
console.log(`bench: ${list.length} workloads`)
