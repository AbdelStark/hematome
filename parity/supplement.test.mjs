// Runs the supplements in the Lean model, which has a new instance for each call.
// usage: (cd spec && lake build hematome-spec) && node --test parity/supplement.test.mjs
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { convertSupplements } from './corpus.mjs'

const file = (path) => fileURLToPath(new URL(path, import.meta.url))
const dir = mkdtempSync(join(tmpdir(), 'hematome-supplement-'))
after(() => rmSync(dir, { recursive: true }))

function spec(...args) {
  const { status, stdout, stderr } = spawnSync(file('../spec/.lake/build/bin/hematome-spec'), args, { encoding: 'utf8' })
  assert.ok(status === 0 || status === 3, `hematome-spec ${args.join(' ')}: ${stderr}`)
  return JSON.parse(stdout)
}

const corpus = JSON.parse(readFileSync(file('corpus.json'), 'utf8'))
for (const [name, commands] of Object.entries(convertSupplements(dir))) {
  test(`${name}: the model agrees`, () => {
    assert.equal(corpus[name].retained, 0, 'the corpus covers this file itself')
    assert.ok(readFileSync(file(`supplement/${name}.wast`), 'utf8').includes(`${name}.wast`), 'names the file that it replaces')
    let module
    for (const c of commands) {
      const at = `${name}.wast:${c.line}`
      if (c.type === 'module') module = join(dir, c.filename)
      else if (c.type === 'assert_invalid') assert.equal(spec('check', join(dir, c.filename)).class, 'invalid', at)
      else {
        const args = c.action.args.flatMap((a) => ['--arg', `${a.type}:${a.value}`])
        const { ending, result } = spec('run', module, '--entry', c.action.field, ...args)
        if (c.type === 'assert_return') assert.deepEqual([ending, result], [0, c.expected[0]?.value ?? null], at)
        else assert.deepEqual([c.type, c.text, ending], ['assert_trap', 'unreachable', 1], at)
      }
    }
  })
}
