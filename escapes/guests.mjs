// Builds guest.wasm of each case from guest.wat. CI runs it and requires that no file changes.
// Needs wat2wasm from WABT.
import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WABT } from '../parity/corpus.mjs'

const cases = fileURLToPath(new URL('cases', import.meta.url))
const version = execFileSync('wat2wasm', ['--version'], { encoding: 'utf8' }).trim()
if (version !== WABT) throw new Error(`wat2wasm: need version ${WABT}, have ${version}`)
for (const id of readdirSync(cases)) {
  execFileSync('wat2wasm', [join(cases, id, 'guest.wat'), '-o', join(cases, id, 'guest.wasm')], { stdio: 'inherit' })
}
