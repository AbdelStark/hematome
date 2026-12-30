// Fails if a WebAssembly module imports anything (INV-WEB-1): without imports it can compute but
// not act. usage: node tools/wasm-imports.mjs FILE
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const imports = (bytes) =>
  WebAssembly.Module.imports(new WebAssembly.Module(bytes)).map((i) => `${i.module}.${i.name} (${i.kind})`)

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const found = imports(readFileSync(process.argv[2]))
  for (const i of found) console.error(`import: ${i}`)
  if (found.length > 0) process.exit(1)
  console.log('wasm-imports: ok')
}
