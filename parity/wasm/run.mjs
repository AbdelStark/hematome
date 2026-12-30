// Runs the conformance scripts, the golden vectors and generated modules in the machine as WebAssembly,
// and compares the outputs with those of the native machine as bytes. The scripts come from
// `node parity/corpus.mjs`. usage: node parity/wasm/run.mjs [SEEDS]
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { imports } from '../../tools/wasm-imports.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))
const seeds = Number(process.argv[2] ?? 500)
const blood = (...args) => execFileSync('blood', args, { cwd: root, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'inherit'] })

const file = join(root, '.cache/parity.wasm')
mkdirSync(dirname(file), { recursive: true })
blood('build', 'hematome.parity', '--target', 'wasm32-unknown-unknown', '--emit', 'cdylib', '--release', '-o', file)
const bytes = readFileSync(file)
if (imports(bytes).length > 0) throw new Error(`the module has imports: ${imports(bytes)}`)
const module = new WebAssembly.Module(bytes)

/// Calls an export in a new instance, because a trap would leave an old one unusable. Byte arrays
/// become a pointer and a length.
function output(name, ...args) {
  const wasm = new WebAssembly.Instance(module, {}).exports
  wasm.__wasm_call_ctors()
  const buffer = (length) => [wasm.blood_alloc(Math.max(length, 1), 16) >>> 0, length]
  const out = buffer(1 << 16)
  const flat = args.flatMap((a) => {
    if (!(a instanceof Uint8Array)) return [BigInt(a)]
    const at = buffer(a.length)
    new Uint8Array(wasm.memory.buffer, ...at).set(a)
    return at
  })
  try {
    const length = Number(wasm[name](...flat, ...out))
    if (length > out[1]) throw new Error(`the output has ${length} bytes`)
    return Buffer.from(new Uint8Array(wasm.memory.buffer, out[0], length))
  } catch (e) {
    return Buffer.from(`${name}: ${e.message}\n`)
  }
}

const read = (...path) => readFileSync(join(...path))
const lines = []
const skipped = read(root, 'parity/skipped.json')
for (const dir of ['converted', 'supplement'].map((d) => join(root, '.cache/corpus', d))) {
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const json = read(dir, f)
    const modules = JSON.parse(json).commands.filter((c) => c.filename && c.class !== 'text').flatMap((c) => {
      const contents = read(dir, c.filename)
      return [Buffer.from(new Uint32Array([contents.length]).buffer), contents]
    })
    lines.push(output('hmtest_script', Buffer.from(f.replace(/\.json$/, '')), json, Buffer.concat(modules), skipped))
  }
}
// The version that the machine pins, as in the native command.
const goldenDir = join(root, 'parity/golden', /^pub const SPEC_VERSION: u32 = (\d+)$/m.exec(read(root, 'vm/spec_version.blood'))[1])
const index = read(goldenDir, 'index.json')
JSON.parse(index).forEach((v, n) => {
  const script = v.host ? read(goldenDir, `${v.name}.hmhs`) : Buffer.alloc(0)
  lines.push(output('hmtest_golden', index, n, read(goldenDir, `${v.module}.wasm`), script))
})
for (let seed = 0; seed < seeds; seed++) lines.push(output('hmtest_seed', seed))

const native = blood('run', '--release', 'parity', '--', 'outputs', String(seeds))
const wasm = Buffer.concat(lines)
if (!native.equals(wasm)) {
  const [a, b] = [native, wasm].map((o) => o.toString().split('\n'))
  const different = a.flatMap((line, n) => (line === b[n] ? [] : [`native: ${line}\nwasm:   ${b[n]}`]))
  console.error(different.slice(0, 10).join('\n'))
  console.error(`wasm: ${different.length} of ${a.length - 1} outputs differ`)
  process.exit(1)
}
const count = (kind) => lines.filter((l) => l.toString().startsWith(`${kind} `)).length
console.log(`wasm: ${count('conformance')} scripts, ${count('golden')} vectors and ${count('seed')} modules are equal`)
