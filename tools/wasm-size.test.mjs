import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { LIMIT, size } from './wasm-size.mjs'

const dir = mkdtempSync(join(tmpdir(), 'wasm-size-'))
after(() => rmSync(dir, { recursive: true }))

function run(name, bytes) {
  const file = join(dir, name)
  const summary = join(dir, `${name}.md`)
  writeFileSync(file, bytes)
  const { status } = spawnSync(process.execPath, [fileURLToPath(new URL('wasm-size.mjs', import.meta.url)), file],
    { env: { ...process.env, GITHUB_STEP_SUMMARY: summary } })
  assert.ok(readFileSync(summary, 'utf8').includes(`${size(file)} bytes`))
  return status
}

test('a module above the limit fails, and its size is in the summary', () => {
  // Random bytes do not compress.
  assert.equal(run('large', randomBytes(LIMIT)), 1)
})

test('the size counts after compression', () => {
  assert.equal(run('small', new Uint8Array(10 * LIMIT)), 0)
})
