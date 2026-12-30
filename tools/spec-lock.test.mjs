import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { changed, violation } from './spec-lock.mjs'

test('accepts a change to one side', () => {
  assert.equal(violation(['spec/Hematome.lean', 'parity/golden/v1/a.trace', 'docs/a.md', 'parity/parity.blood']), undefined)
  assert.equal(violation(['vm/vm.blood', 'sandbox/sandbox.blood', 'parity/parity.blood', 'README.md']), undefined)
  assert.equal(violation(['spec/README.md', 'host/host.blood', 'vmx/a', 'docs/spec/01-architecture.md']), undefined)
})

test('refuses a mixed change', () => {
  assert.deepEqual(violation(['spec/VERSION', 'vm/vm.blood', 'README.md']), { spec: ['spec/VERSION'], core: ['vm/vm.blood'] })
  assert.ok(violation(['parity/golden/v1/a.trace', 'trace/trace.blood']))
})

test('a rename out of spec/ counts as a change to it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'spec-lock-'))
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: dir })
  try {
    git('init', '-q', '-b', 'main')
    for (const d of ['spec', 'vm']) mkdirSync(join(dir, d))
    writeFileSync(join(dir, 'spec/a.lean'), 'content that is long enough to be detected as a rename\n')
    git('add', '.')
    git('commit', '-qm', 'base')
    git('checkout', '-qb', 'topic')
    git('mv', 'spec/a.lean', 'vm/a.blood')
    git('commit', '-qm', 'move')
    assert.deepEqual(changed('main', dir), ['spec/a.lean', 'vm/a.blood'])
    assert.ok(violation(changed('main', dir)))
  } finally {
    rmSync(dir, { recursive: true })
  }
})
