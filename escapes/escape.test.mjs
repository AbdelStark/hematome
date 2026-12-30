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
  assert.match(stdout, /^REFUSED /m)
})

test('a call without a guest prints the usage', () => {
  const { status, stderr } = spawnSync(process.execPath, [path('escape.mjs')], { encoding: 'utf8' })
  assert.equal(status, 2)
  assert.match(stderr, /^usage:/)
})
