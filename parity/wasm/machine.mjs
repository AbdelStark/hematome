// Builds a package of the workspace as WebAssembly and calls its `hmtest_*` exports in Node.js.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { imports } from '../../tools/wasm-imports.mjs'

export const root = fileURLToPath(new URL('../..', import.meta.url))
export const blood = (...args) => execFileSync('blood', args, { cwd: root, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'inherit'] })

/// Returns a function that calls an export by name and gives the bytes that it writes.
export function build(name) {
  const file = join(root, `.cache/${name}.wasm`)
  mkdirSync(dirname(file), { recursive: true })
  blood('build', `hematome.${name}`, '--target', 'wasm32-unknown-unknown', '--emit', 'cdylib', '--release', '-o', file)
  const bytes = readFileSync(file)
  if (imports(bytes).length > 0) throw new Error(`the module has imports: ${imports(bytes)}`)
  const module = new WebAssembly.Module(bytes)

  /// Each call has a new instance, because a trap would leave an old one unusable. Byte arrays become a
  /// pointer and a length.
  return (name, ...args) => {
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
}
