// Records the escape cases, the example and runs with faults on native code and as WebAssembly, requires the same
// transcripts as bytes, and replays those of each target on the other. usage: node escapes/replay.mjs
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { blood, build, root } from '../parity/wasm/machine.mjs'

const output = build('escapes')
const cases = join(root, 'escapes/cases')

// The example is a program with its module and its manifest in the source.
const source = readFileSync(join(root, 'examples/embed.blood'), 'utf8')
const module = Buffer.from(source.match(/ PLUGIN: .*= \[([^\]]*)\]/)[1].trim().split(/[\s,]+/).map(Number))
const manifest = Buffer.from(JSON.parse(source.match(/ MANIFEST: str = (".*")/)[1]))

const dir = mkdtempSync(join(tmpdir(), 'hematome-replay-'))

/// The transcripts that WebAssembly makes. Its clock is wrong by `skew`.
const record = (names, skew) => names.map((name) => {
  if (name.startsWith('faults-')) return output('hmtest_faults', readFileSync(join(dir, `${name}.wasm`)), name.slice(7))
  if (name.startsWith('example')) return output('hmtest_example', module, manifest, name === 'example' ? 1 : 0, skew)
  const read = (file) => readFileSync(join(cases, name, file))
  return output('hmtest_record', read('case.json'), read('guest.wasm'), read('manifest.json'), skew)
})

try {
  writeFileSync(join(dir, 'example.wasm'), module)
  writeFileSync(join(dir, 'example.json'), manifest)
  blood('run', 'escapes', '--', 'record', dir)
  const names = readdirSync(dir).filter((f) => f.endsWith('.wasm')).map((f) => f.slice(0, -5)).sort()
  const read = (name, type) => readFileSync(join(dir, `${name}.${type}`))
  const native = names.map((name) => read(name, 'hmtr'))
  const wasm = record(names, 0)
  const different = (other) => names.filter((_, i) => !native[i].equals(other[i]))
  const problems = different(wasm).map((name) => `${name}: the transcripts are different`)

  // A module that does not load has no transcript.
  const ran = names.filter((_, i) => native[i].length > 0)
  const onWasm = ran.map((name) => output('hmtest_replay', read(name, 'wasm'), read(name, 'hmtr')))
  names.forEach((name, i) => writeFileSync(join(dir, `${name}.hmtr`), wasm[i]))
  blood('run', 'escapes', '--', 'replay', dir)
  ran.forEach((name, i) => {
    const onNative = read(name, 'outcome')
    if (!onNative.equals(onWasm[i])) problems.push(`${name}: native: ${onNative}, wasm: ${onWasm[i]}`)
    if (!onNative.toString().startsWith('Outcome') || onNative.includes('Diverged')) problems.push(`${name}: ${onNative}`)
  })

  // The comparison must see a clock that is wrong on one target. A replay cannot, because it takes the
  // time from the transcript.
  const planted = different(record(names, 1))
  if (ran.length === 0 || planted.length === 0) problems.push('a wrong clock is not found')
  if (problems.length > 0) {
    console.error(problems.join('\n'))
    process.exitCode = 1
  } else {
    console.log(`replay: ${ran.length} transcripts are equal, and each target replays those of the other`)
    console.log(`replay: a wrong clock is found in ${planted.join(', ')}`)
  }
} finally {
  rmSync(dir, { recursive: true })
}
