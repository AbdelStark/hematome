// Runs the escape cases in the machine as WebAssembly, and requires the lines of the native command,
// as bytes, and that every case holds. usage: node escapes/wasm.mjs
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { build, root } from '../parity/wasm/machine.mjs'

const output = build('escapes')
const cases = join(root, 'escapes/cases')
const names = readdirSync(cases).sort()
const lines = names.map((name) => {
  const read = (file) => readFileSync(join(cases, name, file))
  return output('hmtest_case', Buffer.from(name), read('case.json'), read('guest.wasm'), read('manifest.json'), randomBytes(16 * 32))
})
const wasm = Buffer.concat(lines)
const failed = lines.filter((l) => !l.toString().startsWith('held ')).length
const native = spawnSync('blood', ['run', 'escapes'], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] })
if (native.status !== 0 || failed > 0 || !native.stdout.equals(Buffer.concat([wasm, Buffer.from(`${names.length} cases, 0 failed\n`)]))) {
  console.error(`native:\n${native.stdout}\nwasm:\n${wasm}`)
  process.exit(1)
}
console.log(`escapes: ${names.length} cases hold, and the endings are equal`)
