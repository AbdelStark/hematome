// The planted bugs still apply to the sources. usage: node --test parity/mutants.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { MUTANTS, plant } from './mutants.mjs'

test('each of the 20 planted bugs changes its file', () => {
  assert.equal(new Set(MUTANTS.map(([name]) => name)).size, 20)
  for (const mutant of MUTANTS) {
    const source = readFileSync(new URL(`../${mutant[1]}`, import.meta.url), 'utf8')
    assert.notEqual(plant(mutant, source), source)
  }
})

test('a planted bug whose text is gone is an error', () => {
  assert.throws(() => plant(['x', 'vm/a.blood', 'gone', ''], 'other'), /does not occur once/)
  assert.throws(() => plant(['x', 'vm/a.blood', 'a', ''], 'a a'), /does not occur once/)
})
