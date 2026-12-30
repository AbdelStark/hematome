// Runs the conformance scripts, the golden vectors and generated modules in the machine as WebAssembly,
// and compares the outputs with those of the native machine as bytes. The scripts come from
// `node parity/corpus.mjs`. usage: node parity/wasm/run.mjs [SEEDS]
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { blood, build, root } from './machine.mjs'

const seeds = Number(process.argv[2] ?? 500)
const output = build('parity')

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
