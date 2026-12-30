// Measures hematome.wasm in Node.js with the workloads of the native harness, and prints a report of the
// same format. Build hematome.wasm first; see CONTRIBUTING.md. usage: node bench/wasm/run.mjs
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { cpus, totalmem } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { size } from '../../tools/wasm-size.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))
const file = join(root, 'hematome.wasm')
const read = (path) => readFileSync(join(root, 'bench', path))
export const workloads = JSON.parse(read('workloads.json'))

const [ENDED, REPORT, TRANSCRIPT, ERROR] = [2, 0, 1, 3]
const ALL_STEPS = 2n ** 64n - 1n

/// The exports of hematome.wasm for one workload, which stays in its memory.
export function machine(w, args = w.args) {
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(file)), {}).exports
  wasm.__wasm_call_ctors()
  const put = (bytes) => {
    const at = wasm.blood_alloc(bytes.length, 16) >>> 0
    new Uint8Array(wasm.memory.buffer, at, bytes.length).set(bytes)
    return [at, bytes.length]
  }
  const manifest = JSON.stringify({ ...JSON.parse(read('workloads/manifest.json')), limits: { fuel: w.fuel } })
  const guest = put(read(`workloads/${w.id}.wasm`))
  const config = put(Buffer.from(JSON.stringify({ manifest, args, files: [{ mount: 0, path: 'input', contents: '\x01'.repeat(64) }] })))
  const contents = (session, what) => {
    const out = put(Buffer.alloc(Number(wasm.hm_read(session, what, 0, 0)) || 1))
    const length = Number(wasm.hm_read(session, what, ...out))
    return Buffer.from(new Uint8Array(wasm.memory.buffer, out[0], length))
  }
  return {
    /// Milliseconds for the load and for the run, and what `result` has. Any other result is an error.
    run(result = w.result) {
      const start = performance.now()
      const session = wasm.hm_open(...guest, ...config)
      const opened = performance.now()
      const status = wasm.hm_step(session, ALL_STEPS)
      const ended = performance.now()
      if (status !== ENDED) throw new Error(`${w.id}: ${contents(session, ERROR)}`)
      const report = JSON.parse(contents(session, REPORT))
      const transcript = w.id === 'calls' ? contents(session, TRANSCRIPT).length : 0
      wasm.hm_close(session)
      const [type, value] = result.split(':')
      const values = JSON.stringify(report.ending.values)
      if (values !== JSON.stringify([{ type, value: Number(value) }])) throw new Error(`${w.id} gives ${JSON.stringify(report.ending)} and not ${result}`)
      return { load: opened - start, run: ended - opened, report, transcript }
    },
  }
}

/// The quartile `q` of integers, as in `stats.blood`.
export function quartile(samples, q) {
  const sorted = samples.toSorted((a, b) => a - b)
  const at = q * (sorted.length - 1)
  const low = Math.floor(at / 4)
  return at % 4 === 0 ? sorted[low] : sorted[low] + Math.trunc(((sorted[low + 1] - sorted[low]) * (at % 4)) / 4)
}

function metric(id, name, unit, warmup, fuel, samples) {
  const [q1, median, q3] = [1, 2, 3].map((q) => quartile(samples.map(Math.trunc), q))
  return { id, metric: name, unit, warmup, samples: samples.length, median, q1, q3, fuel }
}

function measure(w) {
  const m = machine(w)
  const samples = (warmup, count, of) => Array.from({ length: warmup + count }, () => of(m.run())).slice(warmup)
  if (w.id === 'tiny') return metric(w.id, 'cold_start', 'ns', 100, w.fuel, samples(100, 1000, (r) => (r.load + r.run) * 1e6))
  if (w.id === 'calls') return metric(w.id, 'transcript_per_1000_calls', 'bytes', 0, w.fuel, samples(0, 1, (r) => (r.transcript * 1000) / r.report.host_calls.total))
  return metric(w.id, 'instructions_per_second', '1/s', 5, w.fuel, samples(5, 30, (r) => (r.report.steps * 1000) / r.run))
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const output = (command, ...args) => execFileSync(command, args, { cwd: root, encoding: 'utf8' }).trim()
  const version = (text) => text.match(/\d+\.\d+\.\d+/)[0]
  if (output('git', 'status', '--porcelain')) console.error('bench: there are changes that are not committed, so the report names a commit that it does not belong to')
  const report = {
    schema: 'hematome.bench/1', commit: output('git', 'rev-parse', 'HEAD'), created: new Date().toISOString(),
    toolchain: { blood: version(output('blood', '--version')), clang: version(output(process.env.BLOOD_CC ?? 'clang', '--version')), node: process.versions.node },
    runner: { class: process.env.BENCH_RUNNER ?? 'local', cpu: cpus()[0].model, cores: cpus().length, memory_bytes: totalmem() },
    target: 'wasm32',
    results: [...workloads.map(measure), metric('hematome.wasm', 'module_gzip', 'bytes', 0, 0, [size(file)])],
  }
  console.log(JSON.stringify(report, null, 2))
}
