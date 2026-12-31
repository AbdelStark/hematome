// Opens the built site in a browser: each link of the demo, its controls, and an accessibility check of
// each page. site/README.md says what it needs.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { endings } from '../js/endings.mjs'
import { reasons } from '../js/reasons.mjs'
import { browser, serve } from './driver.mjs'

const dist = fileURLToPath(new URL('../dist', import.meta.url))
const cases = new URL('../../escapes/cases/', import.meta.url)
const axe = readFileSync(process.env.AXE ?? 'axe.min.js', 'utf8')
const server = await serve(dist)
const page = await browser(process.env.BROWSER ?? 'chrome').catch((error) => { server.close(); throw error })
after(async () => { await page.close(); server.close() })

// What escape.html shows, once a run has ended and its steps are there.
const shown = () => page.until(`
  const text = (id) => document.getElementById(id).innerText
  const verdict = document.querySelector('#verdict .code').textContent
  if (['not run yet', 'running', 'paused'].includes(verdict)) return false
  if (!document.getElementById('inspect').hidden && !document.querySelector('#log [aria-current]')) return false
  const inspected = !document.getElementById('inspect').hidden
  const facts = Object.fromEntries([...document.querySelectorAll('#facts div')].map((row) => [...row.children].map((c) => c.textContent)))
  const calls = inspected && [...document.querySelectorAll('#calls tr')].map((row) => [...row.cells].map((c) => c.textContent))
  return { verdict, meaning: document.querySelector('#verdict p:last-child').textContent, facts, calls, where: inspected && text('where'),
    inspected, problem: text('problem'), search: location.search }`)
const link = (id, caps = 31, seed = 0) => `escape.html?scenario=${id}&caps=${caps}&seed=${seed}`
const visit = async (path) => { await page.open('about:blank'); await page.open(server.url + path); return shown() }

const number = (text) => Number(text.replaceAll(',', ''))
function check(answer, expected, guest) {
  const [, linked] = /^not linked, code \d+, import (\d+)$/.exec(expected) ?? []
  if (linked) {
    assert.equal(answer.verdict, 'It does not link')
    const { module, name } = WebAssembly.Module.imports(new WebAssembly.Module(guest))[linked]
    assert.ok(answer.meaning.includes(`the module imports "${module}" "${name}"`), answer.meaning)
    assert.equal(answer.inspected, false)
    return
  }
  const [, code, reason, func, op, steps, left] = /^trap (\d+)(?:, reason (\d+))?, function (\d+), op (\d+), steps (\d+), fuel left (\d+)$/.exec(expected)
  assert.equal(answer.verdict, endings[code][0])
  assert.match(answer.where, new RegExp(`^Function ${func}, instruction ${op}: `))
  assert.deepEqual([number(answer.facts.Steps), number(answer.facts['Fuel left'].split(' of ')[0])], [Number(steps), Number(left)])
  if (reason) assert.ok(answer.calls.at(-1)[3].startsWith(`${reasons[reason][0]}. `), answer.calls.at(-1)[3])
}

for (const id of readdirSync(cases)) {
  test(`the link of ${id} gives the ending of the escape suite, twice`, async () => {
    const first = await visit(link(id))
    check(first, JSON.parse(readFileSync(new URL(`${id}/case.json`, cases))).expect, readFileSync(new URL(`${id}/guest.wasm`, cases)))
    assert.deepEqual(await visit(link(id)), first)
    assert.equal('Transcript SHA-256' in first.facts, first.inspected)
  })
}

test('a link with a seed gives one run too', async () => {
  const runs = []
  for (const seed of [7, 7, 8]) runs.push((await visit(link('secret-file-read', 31, seed))).facts['Transcript SHA-256'])
  assert.equal(runs[0], runs[1])
  assert.notEqual(runs[0], runs[2])
})

test('a wrong link runs nothing and names the parameter', async () => {
  for (const [search, name] of [['?scenario=oob-read&caps=32&seed=0', 'caps'], ['?scenario=nothing&caps=31&seed=0', 'scenario'], ['?scenario=oob-read&caps=31', 'seed']]) {
    const answer = await visit(`escape.html${search}`)
    assert.equal(answer.verdict, 'Nothing ran')
    assert.match(answer.problem, new RegExp(`parameter ${name}`))
  }
})

test('the controls change the run and the link, and the link gives the same run', async () => {
  await visit(link('fuel-loop'))
  await page.click('[value=path-traversal]')
  await page.until("return document.querySelector('#verdict .code').textContent.startsWith('Trap 12')")
  await page.click('[name=caps][value="2"]')
  await page.until("return document.querySelector('#verdict .code').textContent === 'It does not link'")
  const answer = await shown()
  assert.equal(answer.search, '?scenario=path-traversal&caps=29&seed=0')
  assert.deepEqual(await visit(link('path-traversal', 29)), answer)
})

test('the inspector moves by key and by button', async () => {
  await visit(link('fuel-recursion'))
  const current = (wanted) => page.until("return document.querySelector('#log [aria-current]')?.cells[0].textContent === arguments[0]", wanted)
  await current('end')
  await page.type('#step', '\uE012')
  await current('1,000')
  await page.click('#back')
  await current('999')
  await page.type('#step', '\uE011')
  await current('1')
  await page.click('#forward')
  await current('2')
})

test('an own module runs without a request, and its names are text', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'own-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const file = (name, bytes) => { writeFileSync(join(dir, name), Uint8Array.from(bytes)); return join(dir, name) }
  const header = [0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]
  const name = (text) => [text.length, ...new TextEncoder().encode(text)]
  // `run` returns 42.
  const good = file('good.wasm', [...header, 1, 5, 1, 0x60, 0, 1, 0x7f, 3, 2, 1, 0, 7, 7, 1, ...name('run'), 0, 0, 10, 6, 1, 4, 0, 0x41, 42, 0x0b])
  const markup = '<img src=x onerror=document.title=1>'
  const imports = [1, ...name(markup), ...name('f'), 0, 0]
  const bad = file('bad.wasm', [...header, 1, 4, 1, 0x60, 0, 0, 2, imports.length, ...imports])
  const large = file('large.wasm', new Uint8Array(8 * 1024 * 1024 + 1))

  await visit(link('fuel-loop'))
  await page.click('[value=own]')
  await page.until("return document.querySelector('#verdict p:last-child').textContent === 'Choose a file.'")
  const before = server.requests.length
  await page.type('#file', good)
  await page.until("return document.querySelector('#verdict .code').textContent === 'It returned'")
  const answer = await shown()
  assert.deepEqual([answer.facts.Result, answer.search], ['i32 42', ''])
  assert.equal(await page.js("return document.getElementById('shared').checkVisibility()"), false)
  await page.type('#file', bad)
  await page.until("return document.querySelector('#verdict .code').textContent === 'It does not link'")
  assert.ok((await shown()).meaning.includes(markup))
  assert.equal(await page.js("return document.querySelectorAll('main img').length"), 0)
  await page.type('#file', large)
  await page.until("return document.querySelector('#verdict p:last-child').textContent.includes('8,388,609 bytes')")
  assert.deepEqual(server.requests.slice(before), [])
})

test('the drawing on the front page equals the trace of the model', async () => {
  await page.open(server.url)
  await page.click('#run')
  await page.until("return document.getElementById('hash').textContent.includes('It equals the trace of the Lean model')")
})

test('the front page works with the keyboard, and does not move for a visitor who asked for that', async () => {
  await page.open(server.url)
  await page.js("window.moves = 0; const animate = Element.prototype.animate; Element.prototype.animate = function (...args) { window.moves += 1; return animate.apply(this, args) }")
  // The second attempt reads past the end of memory.
  await page.type('#attempts input:checked', '\uE015')
  await page.type('#run', '\uE007')
  await page.until("return document.getElementById('ending').textContent.includes('MemoryOutOfBounds')")
  const last = await page.js("return document.getElementById('step').value")
  await page.type('#step', '\uE012')
  assert.equal(await page.js("return document.getElementById('step').value"), String(Number(last) - 1))
  assert.equal(await page.js('return window.moves + document.getAnimations().length'), 0)
})

test('no page breaks a rule of accessibility that a program can check, or loads anything from elsewhere', async () => {
  const pages = readdirSync(dist, { recursive: true }).filter((file) => file.endsWith('.html')).map((file) => file.replaceAll('\\', '/'))
  assert.ok(pages.length > 40, `${pages.length} pages`)
  const found = []
  const elsewhere = []
  for (const path of pages) {
    await (path === 'escape.html' ? visit(link('secret-query')) : page.open(server.url + path))
    elsewhere.push(...await page.js("return performance.getEntriesByType('resource').map((r) => r.name).filter((name) => new URL(name).origin !== location.origin)"))
    await page.js(axe)
    const violations = await page.js("return axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }).then((r) => r.violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}: ${n.failureSummary}`)))")
    found.push(...violations.map((v) => `${path}: ${v}`))
  }
  assert.deepEqual([found, elsewhere], [[], []])
})
