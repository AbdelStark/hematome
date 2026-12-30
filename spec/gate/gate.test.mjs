import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { checkProofs, checkText } from './gate.mjs'

for (const word of ['sorry', 'admit', 'axiom', 'native_decide', 'unsafe', 'partial', 'implemented_by', 'extern']) {
  test(`refuses ${word}`, () => assert.deepEqual(checkText('a.lean', `\n@[x, ${word}] def f := 1`), [`a.lean:2: ${word}`]))
}

test('reads code only', () => {
  assert.deepEqual(checkText('a.lean', '/- sorry /- axiom -/ sorry -/ -- sorry\n'), [])
  assert.deepEqual(checkText('a.lean', 'theorem partialSum.extern : axioms := x.partial'), [])
})

test('is not misled about where a comment or string ends', () => {
  const sources = [
    '/- -- -/ sorry', '/- " -/ sorry', '"/-" sorry', '"--" sorry', '-- /-\nsorry', '/-/ -/ sorry', '-/ sorry',
    `'"' sorry -- "`, `'\\'' "--" sorry`, `x' "--" sorry`, 'r"\\" sorry -- "', 'r#"" /- "# sorry', 's!"{sorry}"',
  ]
  for (const src of sources) {
    assert.equal(checkText('a.lean', src).length, 1, src)
  }
})

const statement = 'theorem T : ∀ n : Nat, n < n + 1 := @Hematome.lt'
function proofs(model, statements = statement) {
  const dir = mkdtempSync(join(tmpdir(), 'spec-gate-'))
  try {
    for (const f of ['lakefile.toml', 'lean-toolchain', 'Gate.lean']) cpSync(fileURLToPath(new URL(`../${f}`, import.meta.url)), join(dir, f))
    writeFileSync(join(dir, 'Hematome.lean'), `namespace Hematome\n${model}\nend Hematome\n`)
    writeFileSync(join(dir, 'Statements.lean'), `import Hematome\nnamespace Statements\n${statements}\nend Statements\n`)
    return checkProofs(dir)
  } finally {
    rmSync(dir, { recursive: true })
  }
}

test('accepts a proven theorem', () => {
  assert.equal(proofs('theorem lt (n : Nat) : n < n + 1 := Nat.lt_succ_self n'), undefined)
})

test('refuses an unfinished proof', () => {
  assert.match(proofs('theorem lt (n : Nat) : n < n + 1 := sorry'), /sorry/)
})

test('refuses an unfinished proof whose warning is turned off', () => {
  assert.match(proofs('set_option warn.sorry false\ntheorem lt (n : Nat) : n < n + 1 := sorry'), /depends on sorryAx/)
})

test('refuses a proof that trusts compiled code', () => {
  const model = 'theorem two : 2 < 3 := by native_decide\ntheorem lt (n : Nat) : n < n + 1 := have := two; Nat.lt_succ_self n'
  assert.match(proofs(model), /T depends on /)
})

test('refuses a weakened theorem', () => {
  assert.match(proofs('theorem lt (n : Nat) : n ≤ n + 1 := Nat.le_succ n'), /[Tt]ype mismatch/)
})
