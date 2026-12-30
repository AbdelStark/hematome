// The page escape.html: runs a scenario in the worker. A guest can choose names and other text, so
// everything goes into the page as text.
import { endings } from './endings.mjs'
import { hide, inspect } from './inspector.mjs'
import { caseOf, manifest as ownManifest, readModule } from './own.mjs'
import { Runner } from './runner.mjs'
import { ALL, configOf, linkOf, parseLink, parseSeed } from './scenario.mjs'

const $ = (id) => document.getElementById(id)
const form = $('form')
// The choice of the visitor's own module, which has no link.
const OWN = 'own'
const known = [...form.elements.scenario].map((input) => input.value).filter((id) => id !== OWN)
const number = (n) => n.toLocaleString('en')
const text = (tag, content, className) => {
  const node = document.createElement(tag)
  node.textContent = content
  if (className) node.className = className
  return node
}
const say = (code, meaning) => $('verdict').replaceChildren(text('p', code, 'code'), text('p', meaning))
const facts = (rows) => $('facts').replaceChildren(...rows.map(([name, value]) => {
  const row = document.createElement('div')
  row.append(text('dt', name), text('dd', value))
  return row
}))

const load = async (path) => {
  const response = await fetch(path)
  if (!response.ok) throw new Error(`${path} did not load`)
  return response
}
const files = new Map()
function scenario(id) {
  if (!files.has(id)) {
    const loaded = Promise.all([load(`demo/cases/${id}/case.json`).then((r) => r.json()), load(`demo/cases/${id}/manifest.json`).then((r) => r.json()),
      load(`demo/cases/${id}/guest.wasm`).then((r) => r.arrayBuffer()).then((b) => new Uint8Array(b))])
    loaded.catch(() => files.delete(id))
    files.set(id, loaded)
  }
  return files.get(id)
}

// What the form says, or undefined if the seed is wrong.
function state() {
  const seed = parseSeed($('seed').value.trim())
  $('problem').textContent = seed === undefined ? 'The seed is a whole number from 0 to 18446744073709551615.' : ''
  if (seed === undefined) return undefined
  const caps = [...form.elements.caps].reduce((mask, box) => mask | (box.checked ? Number(box.value) : 0), 0)
  return { scenario: form.elements.scenario.value, caps, seed }
}

function fillIn({ scenario: id, caps, seed }) {
  form.elements.scenario.value = id
  for (const box of form.elements.caps) box.checked = (caps & Number(box.value)) !== 0
  $('seed').value = seed
  if (form.elements.scenario.value === id && $('others').querySelector(':checked')) $('others').open = true
}

const refusals = { module: 'It does not load', link: 'It does not link', entry: 'It does not start', config: 'It does not start' }
let runner
let latest = 0
function busy(on) {
  $('pause').disabled = $('stop').disabled = !on
  $('pause').textContent = 'Pause'
}

function show(answer, seed) {
  if (answer.type === 'failed') {
    facts([])
    if (refusals[answer.kind]) return say(refusals[answer.kind], `Nothing ran: ${answer.message}.${answer.message.endsWith('UnsupportedFloat') ? ' hematome has no floating-point numbers.' : ''}`)
    if (answer.kind === 'stopped') return say('Stopped', 'You stopped the run.')
    return say(`No result: ${answer.kind}`, answer.message)
  }
  const r = answer.report
  const [name, meaning] = endings[r.ending.kind === 'trapped' ? r.ending.code : 0]
  say(name, r.ending.kind !== 'trapped' && seed !== 0n ? 'The guest finished. A host call failed, as the seed planned, so it got nothing.' : meaning)
  facts([
    ...(r.ending.values ?? []).map((v) => ['Result', `${v.type} ${v.value}`]),
    ['Steps', number(r.steps)],
    ['Fuel left', `${number(r.fuel.left)} of ${number(r.fuel.limit)}`],
    ['Memory', r.memory.pages === 1 ? '1 page' : `${r.memory.pages} pages`],
    ['Host calls', `${r.host_calls.allowed} allowed, ${r.host_calls.denied} denied`],
    ['Transcript SHA-256', r.transcript_sha256],
  ])
}

async function run() {
  const now = state()
  if (!now) return
  const own = now.scenario === OWN
  $('own').hidden = $('unshared').hidden = !own
  $('shared').hidden = own
  $('about-title').textContent = own ? 'What it may do' : 'What it tries'
  const link = own ? location.pathname : linkOf(now)
  history.replaceState(null, '', link)
  $('link').href = link
  $('link').textContent = $('link').href
  $('copied').textContent = ''
  const turn = ++latest
  try {
    runner ??= WebAssembly.compileStreaming(load('hematome.wasm')).then((module) => new Runner(module))
    const r = await runner
    if (turn !== latest) return
    // A new choice ends the run that is still going.
    if (r.active) r.close()
    busy(false)
    const [about, manifest, read] = own ? [caseOf($('entry').value.trim(), $('args').value), ownManifest] : await scenario(now.scenario)
    if (turn !== latest) return
    $('about').textContent = about.about.replaceAll('`', '')
    let guest = read
    if (own) {
      facts([])
      hide()
      say('Nothing ran', 'Choose a file.')
      const [file] = $('file').files
      if (!file) return
      try {
        guest = await readModule(file)
      } catch (error) {
        if (turn === latest) say('Nothing ran', error.message)
        return
      }
      if (turn !== latest) return
    }
    say('running', 'The guest has not ended yet.')
    facts([])
    hide()
    busy(true)
    let paused = false
    const config = configOf(about, manifest, now.caps, now.seed)
    const answer = await r.run(guest, config, (m) => {
      if (m.type !== 'progress') return
      facts([['Steps', `at most ${number(m.steps)}`]])
      // A screen reader reads the verdict each time that it changes.
      if (m.paused !== paused) {
        paused = m.paused
        say(paused ? 'paused' : 'running', 'The guest has not ended yet.')
      }
    })
    if (turn !== latest) return
    busy(false)
    show(answer, now.seed)
    if (answer.type === 'done') inspect(answer, guest, async (first, count) => {
      let trace
      const again = await r.run(guest, { ...config, trace_first: first, trace_count: count }, (m) => { if (m.type === 'trace') trace = m.trace })
      if (again.type !== 'done') throw new Error(again.message)
      return trace
    })
  } catch (error) {
    if (turn !== latest) return
    busy(false)
    runner = undefined
    $('problem').textContent = `The demo did not start: ${error.message}. The documentation still works.`
  }
}

form.addEventListener('submit', (event) => { event.preventDefault(); run() })
form.addEventListener('change', run)
$('pause').addEventListener('click', async () => {
  const on = $('pause').textContent === 'Pause'
  $('pause').textContent = on ? 'Go on' : 'Pause'
  ;(await runner).pause(on)
})
$('stop').addEventListener('click', async () => (await runner).stop())
$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('link').href)
    $('copied').textContent = 'Copied.'
  } catch {
    $('copied').textContent = 'The browser did not allow that. Copy the address instead.'
  }
})

let wrong
try {
  fillIn(location.search ? parseLink(location.search, known) : { scenario: 'fuel-loop', caps: ALL, seed: 0n })
} catch (error) {
  wrong = error.message
}
if (wrong) {
  fillIn({ scenario: 'fuel-loop', caps: ALL, seed: 0n })
  say('Nothing ran', 'The link is not one that this page makes.')
  $('problem').textContent = wrong
} else run()
