import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { convert, count, differences } from './corpus.mjs'

const dir = mkdtempSync(join(tmpdir(), 'hematome-corpus-'))
after(() => rmSync(dir, { recursive: true }))

test('commands get the class of the module they are about', () => {
  const commands = convert('mixed', `
(module $int (func (export "f32.name") (result i32) (i32.const 1)) (memory 1) (data (i32.const 0) "f32 f64"))
(assert_return (invoke "f32.name") (i32.const 1))
(module $float (func (export "nan") (param f64) (result f64) (local.get 0)))
(assert_return (invoke "nan" (f64.const 1)) (f64.const 1))
(assert_return_canonical_nan (invoke "nan" (f64.const nan)))
(assert_return (invoke $int "f32.name") (i32.const 1))
(register "int" $int)
(module (import "int" "f32.name" (func (result i32))))
(module (func (drop (i32.trunc_f32_s (unreachable)))))
(module (func (block (result f32) (unreachable)) (drop)))
(assert_invalid (module (func (result i32))) "type mismatch")
(assert_invalid (module (global f32 (local.get 0))) "constant expression required")
(assert_malformed (module binary "\\00asm\\01\\00\\00\\00\\01\\7d") "unexpected end")
(assert_malformed (module quote "(func (result f32)") "unexpected end")
`, dir)
  assert.deepEqual(commands.map((c) => c.class), ['retained', 'retained', 'float', 'float', 'float', 'retained',
    undefined, 'retained', 'float', 'float', 'retained', 'float', 'retained', 'text'])
  assert.deepEqual(count(commands), { retained: 4, float: 3, text: 1, modules: 2, float_modules: 3 })
})

test('a script that cannot be converted is an error', () => {
  assert.throws(() => convert('broken', '(module', dir), /wast2json: .*broken\.wast/s)
})

test('a supplement replaces a script that the corpus does not cover', () => {
  const corpus = JSON.parse(readFileSync(new URL('corpus.json', import.meta.url), 'utf8'))
  for (const file of readdirSync(new URL('supplement', import.meta.url))) {
    assert.equal(corpus[file.replace('.wast', '')]?.retained, 0, file)
    assert.ok(readFileSync(new URL(`supplement/${file}`, import.meta.url), 'utf8').includes(file), `${file} names the script`)
  }
})

test('every difference from the manifest is named', () => {
  const n = { retained: 1, float: 0, text: 0, modules: 1, float_modules: 0 }
  assert.deepEqual(differences({ a: n, b: n }, { a: n, b: n }), [])
  assert.deepEqual(differences({ a: n, b: n, c: n }, { a: n, b: { ...n, retained: 0 }, d: n }).map((l) => l[0]), ['b', 'c', 'd'])
})
