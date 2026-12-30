// Fetches the WebAssembly 1.0 test corpus, converts it with WABT, and sorts its assertions into the
// classes of docs/spec/07-testing-strategy.md#conformance-profile. Fails if the number in any class
// differs from corpus.json. Also converts the supplements, which must be free of floats. Needs wast2json and wasm-objdump on the PATH.
// usage: node parity/corpus.mjs [--update]
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const COMMIT = '977f97014c962f7bd1291fcc6d28b41a924882bf' // tag wg-1.0
export const WABT = '1.0.42'
// Everything that came after 1.0. Importing and exporting mutable globals is part of 1.0.
const FEATURES = ['exceptions', 'saturating-float-to-int', 'sign-extension', 'simd', 'multi-value', 'tail-call',
  'bulk-memory', 'reference-types', 'annotations', 'memory64', 'multi-memory', 'extended-const', 'relaxed-simd']
  .map((f) => `--disable-${f}`)

const root = fileURLToPath(new URL('..', import.meta.url))
const manifestFile = fileURLToPath(new URL('corpus.json', import.meta.url))

/// Output of a command. A crash is an error too, or a module that crashes a tool would look float-free.
function output(command, args, cwd) {
  const r = spawnSync(command, args, { cwd, encoding: 'utf8', maxBuffer: 2 ** 30 })
  if (r.status !== 0) throw new Error(`${command}: ${r.error ?? r.signal ?? r.stderr}`)
  return r.stdout
}

/// WABT no longer reads the assertions for NaN results. The type of the expected NaN does not matter,
/// because the module of such an assertion contains floats.
export const modernize = (script) => script.replace(/^\(assert_return_(?:canonical|arithmetic)_nan (\(.*\))\)/gm,
  '(assert_return $1 (f32.const nan:canonical))')

/// The modules among `files` that contain a float type or opcode.
function floatBearing(files, dir) {
  if (files.length === 0) return new Set()
  const [, ...dumps] = output('wasm-objdump', ['-x', '-d', ...files], dir).split(/^(?=\S+\.wasm:\tfile format)/m)
  if (dumps.length !== files.length) throw new Error(`wasm-objdump: ${dumps.length} of ${files.length} modules`)
  return new Set(files.filter((_, i) => {
    // Without contents of data segments and names, which can hold any text.
    const text = dumps[i].replace(/^ +- [0-9a-f]+: .*$|"[^"\n]*"|<.*>|<- .*$/gm, '')
    return /(?<![0-9a-f])f(32|64)/.test(text)
  }))
}

/// Converts the script `text` to `name.json` and modules in `dir`, and returns its commands. Each one
/// except `register` has a class: `retained`, `float` or `text`.
export function convert(name, text, dir) {
  writeFileSync(join(dir, `${name}.wast`), modernize(text), 'latin1')
  // `--no-check` only skips the types of expected results, where the NaN above would be refused.
  output('wast2json', [...FEATURES, '--no-check', `${name}.wast`, '-o', `${name}.json`], dir)
  const script = JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8'))
  // A malformed module has to be refused whatever it contains, and cannot be dumped.
  const floats = floatBearing(script.commands.filter((c) => c.filename && c.type !== 'assert_malformed').map((c) => c.filename), dir)
  const named = {}
  let current
  for (const c of script.commands) {
    if (c.type === 'register') continue
    if (c.module_type === 'text') c.class = 'text'
    else if (c.filename) c.class = floats.has(c.filename) ? 'float' : 'retained'
    else c.class = c.action.module ? named[c.action.module] : current
    if (c.type === 'module') {
      current = c.class
      if (c.name) named[c.name] = c.class
    }
  }
  writeFileSync(join(dir, `${name}.json`), JSON.stringify(script))
  return script.commands
}

/// Assertions in each class, and modules that are instantiated.
export function count(commands) {
  const n = { retained: 0, float: 0, text: 0, modules: 0, float_modules: 0 }
  for (const c of commands) {
    if (c.type.startsWith('assert_')) n[c.class] += 1
    if (c.type === 'module') n[c.class === 'float' ? 'float_modules' : 'modules'] += 1
  }
  return n
}

/// Converts the scripts of `supplement/` to `dir` and returns their commands by name.
export function convertSupplements(dir) {
  const source = fileURLToPath(new URL('supplement/', import.meta.url))
  return Object.fromEntries(readdirSync(source).sort().map((f) => {
    const name = f.slice(0, -'.wast'.length)
    const commands = convert(name, readFileSync(join(source, f), 'latin1'), dir)
    const other = commands.find((c) => c.class !== 'retained')
    if (other) throw new Error(`${f}:${other.line}: a supplement must not have floats or quoted text`)
    return [name, commands]
  }))
}

export const add = (a, b) => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v + b[k]]))

/// One line for each script whose counts differ, also if only one side has it.
export const differences = (want, have) => [...new Set([...Object.keys(want), ...Object.keys(have)])].sort()
  .filter((f) => JSON.stringify(want[f]) !== JSON.stringify(have[f]))
  .map((f) => `${f}: want ${JSON.stringify(want[f])}, have ${JSON.stringify(have[f])}`)

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const version = output('wast2json', ['--version']).trim()
  if (version !== WABT) throw new Error(`wast2json: need version ${WABT}, have ${version}`)
  const cache = join(root, '.cache', 'corpus')
  execFileSync(join(root, 'tools/fetch.sh'), [`https://github.com/WebAssembly/spec/archive/${COMMIT}.tar.gz`, cache])
  const [source, dir, supplement] = ['source', 'converted', 'supplement'].map((d) => join(cache, d))
  for (const d of [source, dir, supplement]) {
    rmSync(d, { recursive: true, force: true })
    mkdirSync(d)
  }
  output('tar', ['-xzf', join(cache, `${COMMIT}.tar.gz`), '-C', source, '--strip-components', '3', `spec-${COMMIT}/test/core`])
  const files = {}
  for (const f of readdirSync(source).filter((f) => f.endsWith('.wast')).sort()) {
    const name = f.slice(0, -'.wast'.length)
    files[name] = count(convert(name, readFileSync(join(source, f), 'latin1'), dir))
  }
  convertSupplements(supplement)
  const total = Object.values(files).reduce(add)
  if (process.argv[2] === '--update') {
    const lines = Object.entries({ total, ...files }).map(([f, n]) => `  ${JSON.stringify(f)}: ${JSON.stringify(n)}`)
    writeFileSync(manifestFile, `{\n${lines.join(',\n')}\n}\n`)
  }
  const changes = differences(JSON.parse(readFileSync(manifestFile, 'utf8')), { total, ...files })
  if (changes.length > 0) {
    console.error(`The corpus does not have the classes that parity/corpus.json records:\n  ${changes.join('\n  ')}`)
    process.exit(1)
  }
  console.log(`corpus: ok (${total.retained} retained, ${total.float} float-bearing, ${total.text} text-only)`)
}
