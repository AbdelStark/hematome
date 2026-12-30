import assert from 'node:assert/strict'
import { test } from 'node:test'
import { anchors, check } from './links.mjs'

const files = { 'docs/b.md': '# B\n## Spec lock\n## Spec lock\n', src: '' }
const run = (text) => check('docs/a.md', text, (p) => files[p])

test('accepts links that resolve', () => {
  const text = '# A\n[x](b.md) [x](b.md#spec-lock) [x](b.md#spec-lock-1) [x](#a) [x](../src) [x](https://x.invalid/)'
  assert.deepEqual(run(text), [])
})

test('refuses a missing file, a missing heading and a missing local anchor', () => {
  const found = run('[x](c.md)\n[x](b.md#nope)\n[x](#nope)')
  assert.deepEqual(found.map((f) => f.split(':')[1]), ['1', '2', '3'])
})

test('ignores code', () => {
  assert.deepEqual(run('`[x](c.md)`\n```\n[x](c.md)\n```\n'), [])
})

test('builds anchors like GitHub', () => {
  assert.deepEqual([...anchors('## Cost table, version 1\n### `caps` & [ffi](x.md)\n')], ['cost-table-version-1', 'caps--ffi'])
})
