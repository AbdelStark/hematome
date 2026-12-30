// Checks that the compiler refuses each misuse in refusals/ for the expected reason. See README.md.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'

const cases = new URL('refusals/', import.meta.url).pathname
const root = new URL('../', import.meta.url).pathname
const read = (id, file) => readFileSync(join(cases, id, file), 'utf8')

// A workspace with the packages that the cases use. A refused member of the main one would break it.
const dir = mkdtempSync(join(tmpdir(), 'refusals-'))
after(() => rmSync(dir, { recursive: true }))
for (const name of ['taint', 'cap']) cpSync(join(root, name), join(dir, name), { recursive: true, filter: path => !path.endsWith('_tests.blood') })
cpSync(join(cases, 'package.blood'), join(dir, 'case/package.blood'))
writeFileSync(join(dir, 'workspace.blood'), 'Workspace { members: ["taint", "cap", "case"] }\n')

/** What the compiler refuses in `source`, as `code line`. Anything else that it reports is an error. */
function refusals(source) {
  writeFileSync(join(dir, 'case/case.blood'), source)
  const run = spawnSync('blood', ['--json', 'check', '--all-errors'], { cwd: dir, encoding: 'utf8' })
  if (run.error) throw run.error
  const result = JSON.parse(run.stdout)
  const found = (result.diagnostics ?? []).map(text => {
    const match = /^\[\w+\] rejected (\w+): .* at case\/case\.blood:(\d+):\d+/.exec(text)
    assert.ok(match, `not a refusal of the case: ${text}`)
    return `${match[1]} ${match[2]}`
  })
  assert.equal(result.ok, found.length === 0, run.stdout + run.stderr)
  assert.equal(run.status, result.ok ? 0 : 1, run.stderr)
  return found
}

const expectRefusal = (source, expected) => assert.deepEqual(refusals(source), [expected.trim()])

for (const id of readdirSync(cases, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name)) {
  test(id, () => {
    expectRefusal(read(id, 'misuse.blood'), read(id, 'expect'))
    assert.deepEqual(refusals(read(id, 'ok.blood')), [])
  })
}

test('the harness fails if a case is not refused as expected', () => {
  const [misuse, ok, expected] = ['misuse.blood', 'ok.blood', 'expect'].map(file => read('credential-dropped', file))
  const [code, line] = expected.trim().split(' ')
  assert.throws(() => expectRefusal(ok, expected), 'a correct package')
  assert.throws(() => expectRefusal(`${misuse}\npub fn {\n`, expected), 'a syntax error')
  assert.throws(() => expectRefusal(misuse, `${code} ${Number(line) + 1}`), 'another line')
  assert.throws(() => expectRefusal(misuse, `use_after_move ${line}`), 'another code')
  assert.throws(() => expectRefusal(`${misuse}\npub fn more() -> u8 { "text" }\n`, expected), 'a second refusal')
})
