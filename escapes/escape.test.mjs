// Runs the challenge script on every stored guest, in the machine that site/demo/build.sh built.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const path = (name) => fileURLToPath(new URL(name, import.meta.url))
const golden = path('../parity/golden/1/')
const dir = mkdtempSync(join(tmpdir(), 'escape-'))
after(() => rmSync(dir, { recursive: true }))

function escape(guest, ...options) {
  const { status, stdout, stderr } = spawnSync(process.execPath,
    [path('escape.mjs'), guest, '--machine', path('../site/demo/out/hematome-site.wasm'), ...options], { encoding: 'utf8' })
  return { status, stdout, stderr }
}

// The script passes one argument and denies every host call, also the one that `host-limit` may make.
const vectors = JSON.parse(readFileSync(join(golden, 'index.json')))
  .filter((v) => v.args.length < 2 && !v.host && v.module !== 'host-limit')

test('the stored guests are held, with the traces of the model', () => {
  assert.ok(vectors.length > 10)
  for (const { name, module, args, fuel, sha256 } of vectors) {
    const { status, stdout } = escape(join(golden, `${module}.wasm`), '--fuel', String(fuel),
      ...args.flatMap((a) => ['--arg', a.split(':')[1]]))
    assert.equal(status, 0, name)
    assert.match(stdout, /^HELD /m, name)
    assert.ok(stdout.includes(sha256), `${name}: another trace than the model`)
  }
})

test('bytes that are not a module are refused', () => {
  const file = join(dir, 'garbage.wasm')
  writeFileSync(file, 'not a module')
  const { status, stdout } = escape(file)
  assert.equal(status, 0)
  assert.match(stdout, /^REFUSED .* not a WebAssembly binary/m)
})

test('a refusal says what is wrong with the module', () => {
  const header = [0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]
  for (const [rest, message] of [[[1, 5, 1, 0x60, 1, 0x7d, 0], /floating point/], [[5, 4, 1, 0, 0x81, 2], /has to export a function "run"/], [[5, 5, 2, 0, 1, 0, 1], /invalid, code 15/]]) {
    const file = join(dir, 'refused.wasm')
    writeFileSync(file, new Uint8Array([...header, ...rest]))
    assert.match(escape(file).stdout, message)
  }
})

test('an argument for an i32 has 32 bits', () => {
  // (module (func (export "run") (param i32) (result i64) (i64.extend_i32_u (local.get 0))))
  const file = join(dir, 'wide.wasm')
  writeFileSync(file, new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 1, 6, 1, 0x60, 1, 0x7f, 1, 0x7e, 3, 2, 1, 0,
    7, 7, 1, 3, 0x72, 0x75, 0x6e, 0, 0, 10, 7, 1, 5, 0, 0x20, 0, 0xad, 0x0b]))
  assert.match(escape(file, '--arg', '4294967301').stdout, /It returned 5\./)
})

test('a mistake on the command line has no stack trace', () => {
  const missing = escape(join(dir, 'none.wasm'))
  assert.equal(missing.status, 2)
  assert.match(missing.stderr, /^cannot read .*none\.wasm: ENOENT\n$/)
  assert.match(escape('x.wasm', '--help').stderr, /^usage:/)
})

test('a call without a guest prints the usage', () => {
  const { status, stderr } = spawnSync(process.execPath, [path('escape.mjs')], { encoding: 'utf8' })
  assert.equal(status, 2)
  assert.match(stderr, /^usage:/)
})
