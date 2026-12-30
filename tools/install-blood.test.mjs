import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const tool = (name) => fileURLToPath(new URL(name, import.meta.url))

test('a wrong archive is refused and removed before it is unpacked', () => {
  const dir = mkdtempSync(join(tmpdir(), 'install-blood-'))
  try {
    // An archive that is already present skips the download, as with a poisoned cache.
    const names = readFileSync(tool('blood.sha256'), 'utf8').trim().split('\n').map((l) => l.split(/\s+/)[1])
    execFileSync('tar', ['-czf', join(dir, 'fake'), '-C', tool('.'), 'blood.sha256'])
    for (const n of names) writeFileSync(join(dir, n), readFileSync(join(dir, 'fake')))
    const run = spawnSync(tool('install-blood.sh'), [dir], { encoding: 'utf8' })
    assert.equal(run.status, 1)
    assert.match(run.stderr, /checksum mismatch/)
    assert.equal(existsSync(join(dir, 'toolchain')), false)
    assert.equal(names.filter((n) => !existsSync(join(dir, n))).length, 1)
  } finally {
    rmSync(dir, { recursive: true })
  }
})
