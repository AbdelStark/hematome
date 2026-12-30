// The links of the demo page, and each scenario with each set of capabilities. Build hematome.wasm
// first; see CONTRIBUTING.md.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { host } from './js/host.mjs'
import { ALL, capabilities, configOf, linkOf, parseLink, parseSeed } from './js/scenario.mjs'
import site from './site.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const module = new WebAssembly.Module(readFileSync(join(root, 'hematome.wasm')))
const known = readdirSync(join(root, 'escapes/cases'))
const cases = new Map(known.map((id) => {
  const read = (file) => readFileSync(join(root, 'escapes/cases', id, file))
  return [id, { about: JSON.parse(read('case.json')), manifest: JSON.parse(read('manifest.json')), guest: new Uint8Array(read('guest.wasm')) }]
}))
const presets = ['fuel-loop', 'path-traversal', 'oob-read', 'secret-query', 'alloc-bomb']
const config = (id, caps, seed) => configOf(cases.get(id).about, cases.get(id).manifest, caps, seed)

// These guests are so short that the answer comes before `receive` returns.
function run(id, caps, seed = 0n) {
  const answers = []
  const receive = host((m) => answers.push(m))
  receive({ id: 0, type: 'load', module })
  receive({ id: 1, type: 'run', guest: cases.get(id).guest, config: JSON.stringify(config(id, caps, seed)) })
  return answers.at(-1)
}

// The ending without the reason, which a report does not have, or the kind of a refusal.
const ending = ({ type, kind, report }) => (type === 'failed' ? kind : report.ending.kind !== 'trapped' ? report.ending.kind
  : `trap ${report.ending.code}, function ${report.ending.site.func}, op ${report.ending.site.op}, steps ${report.steps}, fuel left ${report.fuel.left}`)
const expected = (id) => cases.get(id).about.expect.replace(/, reason \d+/, '').replace(/^not linked.*/, 'link')

test('a link is read as it was written', () => {
  for (const state of [{ scenario: 'fuel-loop', caps: 0, seed: 0n }, { scenario: 'oob-read', caps: 31, seed: 2n ** 64n - 1n }]) {
    assert.deepEqual(parseLink(linkOf(state), known), state)
  }
  assert.deepEqual(parseLink('?seed=7&caps=9&scenario=oob-read', known), { scenario: 'oob-read', caps: 9, seed: 7n })
})

test('any other link is an error that names the parameter', () => {
  const good = { scenario: 'oob-read', caps: '31', seed: '7' }
  const text = (o) => `?${Object.entries(o).map((e) => e.join('=')).join('&')}`
  for (const name of Object.keys(good)) {
    const { [name]: _, ...rest } = good
    assert.throws(() => parseLink(text(rest), known), new RegExp(`lacks the parameter ${name}\\.`))
    assert.throws(() => parseLink(`${text(good)}&${name}=${good[name]}`, known), new RegExp(`parameter ${name} twice\\.`))
    assert.throws(() => parseLink(text({ ...good, [name]: '' }), known), new RegExp(`parameter ${name}\\.`))
    assert.throws(() => parseLink(text(rest) + `&${name}`, known), new RegExp(`parameter ${name}\\.`))
  }
  for (const [name, values] of Object.entries({
    scenario: ['nothing', 'Oob-read', 'oob%2Dread', 'oob-read%00', '../oob-read', 'constructor', 'a'.repeat(33), 'oob-read=1', ' oob-read'],
    caps: ['32', '-1', '+1', '01', '0x1f', '1f', '1.0', '1e1', '%31', '100', ' 1', '١'],
    seed: ['-1', '18446744073709551616', '99999999999999999999', '007', '0x7', '7n', '%37', '1e3', '7 ', '7\n', '100000000000000000000'],
  })) for (const value of values) assert.throws(() => parseLink(text({ ...good, [name]: value }), known), new RegExp(`wrong value for the parameter ${name}\\.`), value)
  for (const extra of ['x=1', '', 'Seed=7', '__proto__=1', '%73eed=7', 'toString']) assert.throws(() => parseLink(`${text(good)}&${extra}`, known), /unknown parameter/)
  assert.throws(() => parseLink('?', known), /unknown parameter: an empty one/)
  assert.deepEqual([parseSeed('7'), parseSeed('07'), parseSeed('18446744073709551616')], [7n, undefined, undefined])
})

test('the page lists each case of the escape suite once, and the presets first', () => {
  const { presets: first, others } = site.values((path) => readFileSync(join(root, path), 'utf8'))
  const ids = (html) => [...html.matchAll(/value="([^"]+)"/g)].map((m) => m[1])
  assert.deepEqual(ids(first), presets)
  assert.deepEqual([...ids(first), ...ids(others)].sort(), [...known].sort())
})

test('a scenario ends as expected if it has the capabilities that it imports, and does not link without one', () => {
  for (const id of known) {
    const needs = new Set(WebAssembly.Module.imports(new WebAssembly.Module(cases.get(id).guest)).map((i) => i.name.split('_')[0]))
    // Whatever a scenario may use, the attack imports. Otherwise its switch would change how it ends.
    if (expected(id) !== 'link') assert.deepEqual([...needs].sort(), Object.keys(cases.get(id).manifest).filter((k) => capabilities.some((c) => c.section === k)).sort(), id)
    for (let caps = 0; caps <= ALL; caps++) {
      const lacks = capabilities.some((c) => needs.has(c.section) && (caps & c.bit) === 0)
      assert.equal(ending(run(id, caps)), lacks ? 'link' : expected(id), `${id} with ${caps}`)
    }
  }
})

test('a seed gives the same run again, and never an escape', () => {
  for (const id of known) {
    const secrets = new Set()
    for (const seed of [0n, 1n, 2n, 3n, 2n ** 64n - 1n]) {
      const [a, b] = [run(id, ALL, seed), run(id, ALL, seed)]
      assert.deepEqual(a, b)
      // A guest whose call failed as planned got nothing, and can return.
      assert.ok(ending(a) === expected(id) || seed !== 0n && ending(a) === 'returned', `${id} with ${seed}: ${ending(a)}`)
      if (presets.includes(id)) assert.equal(ending(a), expected(id))
      for (const s of config(id, ALL, seed).secrets) secrets.add(s)
    }
    const { canaries = [] } = cases.get(id).about
    assert.equal(secrets.size, canaries.reduce((n, c) => n + (c === 'fresh' ? 5 : 1), 0))
  }
  // About one in ten of the calls that the policy allows fails.
  const failed = Array.from({ length: 200 }, (_, i) => ending(run('secret-file-read', ALL, BigInt(i + 1)))).filter((end) => end === 'returned').length
  assert.ok(failed > 5 && failed < 40, `${failed}`)
})

test('the page and the command give the same transcript', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'scenario-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const command = join(dir, 'hematome')
  execFileSync('blood', ['build', 'hematome.cli.main', '--release', '-o', command], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] })
  let compared = 0
  for (const id of known) {
    const page = run(id, ALL)
    // The command has no planned replies, and nothing to record for a module that does not link.
    if (page.type === 'failed' || id === 'secret-echo-reply') continue
    const c = config(id, ALL, 0n)
    const manifest = JSON.parse(c.manifest)
    const files = join(dir, id)
    const put = (path, contents) => {
      mkdirSync(dirname(join(files, path)), { recursive: true })
      writeFileSync(join(files, path), contents)
      return join(files, path)
    }
    const options = ['--manifest', put('manifest.json', c.manifest), '--record', join(files, 'transcript')]
    for (const [i, m] of (manifest.fs?.mounts ?? []).entries()) {
      mkdirSync(join(files, 'mounts', String(i)), { recursive: true })
      options.push('--mount', `${m.source}=${join(files, 'mounts', String(i))}`)
    }
    for (const f of c.files) put(join('mounts', String(f.mount), f.path), f.contents)
    for (const [i, g] of (manifest.secret?.grants ?? []).entries()) options.push('--secret-file', `${g.name}=${put(`secret-${i}`, c.secrets[i])}`)
    if (c.entry) options.push('--entry', c.entry)
    for (const a of c.args ?? []) options.push('--arg', a)
    const { status, stderr } = spawnSync(command, ['run', put('guest.wasm', cases.get(id).guest), ...options], { encoding: 'utf8' })
    assert.ok(status === 4 || status === 5, `${id}: ${stderr}`)
    const sha256 = createHash('sha256').update(readFileSync(join(files, 'transcript'))).digest('hex')
    assert.equal(sha256, page.report.transcript_sha256, id)
    compared++
  }
  assert.ok(compared >= 24, `${compared}`)
})
