// The landing page: runs a guest in the worker and draws its step trace.
// docs/rfcs/RFC-0012-differential-parity-and-spec-lock.md defines the trace format.
import { endings } from './endings.mjs'
import { effect, opcode, records } from './trace.mjs'

const $ = (id) => document.getElementById(id)
const limits = { memory: 256, slots: 65536, depth: 1024 }
const maxFuel = 1000000

function parse(trace) {
  const steps = []
  let pages = 0
  for (const step of records(trace)) {
    if (step.number === 0xffffffffffffffffn) return { steps, end: { ...step, ending: step.code, result: step.value, pages: Number(step.at) } }
    if (step.wrote === 4) pages = Number(step.at)
    steps.push({ ...step, grown: pages })
  }
  throw new Error('the trace has no end')
}

const worker = new Worker(new URL('guest.mjs', import.meta.url), { type: 'module' })
const waiting = new Map()
let calls = 0
worker.onmessage = ({ data }) => { waiting.get(data.id)?.(data); waiting.delete(data.id) }
worker.onerror = () => { $('problem').textContent = 'The worker did not start. This browser may be too old for the demo.' }

const vectors = await (await fetch('demo/guests/index.json')).json()
const guests = new Map()
async function guest(name) {
  if (!guests.has(name)) guests.set(name, new Uint8Array(await (await fetch(`demo/guests/${name}.wasm`)).arrayBuffer()))
  return guests.get(name)
}

let run
const svg = (name, attributes) => {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name)
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value)
  return node
}
const text = (tag, content, className) => {
  const node = document.createElement(tag)
  node.textContent = content
  if (className) node.className = className
  return node
}
const number = (n) => n.toLocaleString('en')
const orbit = 262
const wall = 236

function show(index) {
  const { steps, end, fuel, startPages, places } = run
  const last = index >= steps.length
  const now = last ? end : steps[index]
  const before = steps[Math.min(index, steps.length - 1)]
  const pages = last ? end.pages : now.grown || startPages
  const used = [
    ['fuel', 'Fuel spent', fuel - now.fuel, fuel],
    ['memory', 'Memory pages', pages, limits.memory],
    ['slots', 'Value slots', now.slots, limits.slots],
    ['depth', 'Call depth', last ? before?.depth ?? 0 : now.depth, limits.depth],
  ]
  // As in the mark, a smaller disc sits further towards the lower right.
  $('bruise').replaceChildren(...used.map(([name, , value, limit]) => [name, wall * Math.log1p(value) / Math.log1p(limit)])
    .filter(([, r]) => r > 0).sort((a, b) => b[1] - a[1])
    .flatMap(([name, r]) => [[name, r], ...(name === 'fuel' ? [.8, .6, .4, .2].map((part) => ['band', r * part]) : [])])
    .map(([name, r]) => svg('circle', { class: `disc ${name}`, r: r.toFixed(1), cx: ((wall - r) * .3).toFixed(1), cy: ((wall - r) * .3).toFixed(1) })))
  $('gauges').replaceChildren(...used.map(([name, label, value, limit]) => {
    const row = document.createElement('div')
    row.className = name
    row.append(text('dt', label), text('dd', `${number(value)} of ${number(limit)}`))
    return row
  }))
  const place = places.get(`${now.func}:${now.op}`) ?? 0
  const angle = 2 * Math.PI * place / places.size - Math.PI / 2
  $('live').setAttribute('cx', (orbit * Math.cos(angle)).toFixed(1))
  $('live').setAttribute('cy', (orbit * Math.sin(angle)).toFixed(1))

  const [name, meaning] = endings[end.ending]
  if (last) $('ending').replaceChildren(text('p', name, 'code'), text('p', meaning))
  else $('ending').replaceChildren(text('p', `step ${number(index + 1)}`, 'code'), text('p', opcode(now.code)))

  const first = Math.max(0, Math.min(index - 3, steps.length - 6))
  const rows = []
  for (let i = first; i < Math.min(first + 7, steps.length + 1); i++) {
    const row = document.createElement('tr')
    if (i === index) row.setAttribute('aria-current', 'step')
    if (i === steps.length) {
      row.className = 'stop'
      const cell = text('td', `${name}, at function ${end.func}, op ${end.op}, with ${number(end.fuel)} fuel left${end.ending ? '' : `. Result ${end.result}`}`)
      cell.colSpan = 4
      row.append(text('td', 'end'), cell)
    } else {
      const s = steps[i]
      row.append(text('td', number(i + 1)), text('td', opcode(s.code)), text('td', `${s.value}`), text('td', effect(s)), text('td', number(s.fuel)))
    }
    rows.push(row)
  }
  $('log').replaceChildren(...rows)
  $('step').value = index
  $('step').setAttribute('aria-valuetext', last ? name : `Step ${index + 1}, ${opcode(now.code)}`)
}

async function start({ quiet } = {}) {
  const chosen = document.querySelector('[name=attempt]:checked').value
  const vector = vectors.find((v) => v.name === chosen)
  $('problem').textContent = ''
  const [argument, fuel] = [$('argument').value.trim(), $('fuel').value.trim()]
  if (!/^\d{1,10}$/.test(argument) || Number(argument) > 0xffffffff) return void ($('problem').textContent = 'The argument is a whole number from 0 to 4294967295.')
  if (!/^\d{1,7}$/.test(fuel) || Number(fuel) > maxFuel) return void ($('problem').textContent = `Fuel is a whole number from 0 to ${number(maxFuel)}.`)
  const bytes = await guest(vector.module)
  const id = ++calls
  const answer = new Promise((resolve) => waiting.set(id, resolve))
  worker.postMessage({ id, guest: bytes, argument: BigInt(argument), fuel: Number(fuel) })
  const { trace, sha256, problem } = await answer
  if (id !== calls) return
  if (problem) return void ($('problem').textContent = `This run failed: ${problem}.`)
  const { steps, end } = parse(trace)
  const seen = [...new Set([...steps, end].map((s) => `${s.func}:${s.op}`))].map((k) => k.split(':').map(Number)).sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const places = new Map(seen.map(([f, o], i) => [`${f}:${o}`, i]))
  // memory.grow returns the old size, which is the size at the start if it is the first one.
  run = { steps, end, fuel: Number(fuel), places, startPages: Number(steps.find((s) => s.wrote === 4)?.value ?? end.pages) }
  $('ticks').replaceChildren(...seen.map((_, i) => {
    const a = 2 * Math.PI * i / seen.length - Math.PI / 2
    return svg('line', { class: 'tick', x1: (255 * Math.cos(a)).toFixed(1), y1: (255 * Math.sin(a)).toFixed(1), x2: (269 * Math.cos(a)).toFixed(1), y2: (269 * Math.sin(a)).toFixed(1) })
  }))
  $('step').max = steps.length
  show(steps.length)
  const original = vector.fuel === Number(fuel) && (vector.args.length === 0 || vector.args[0] === `i32:${argument}`)
  $('hash').textContent = !original ? `Trace SHA-256 ${sha256}. The model has no recorded trace for these inputs.`
    : sha256 === vector.sha256 ? `Trace SHA-256 ${sha256}. It equals the trace of the Lean model, vector ${vector.name}.`
      : `Trace SHA-256 ${sha256}. It differs from the trace of the Lean model, ${vector.sha256}. Please report this.`
  if (!quiet && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const [x, y] = [$('live').cx.baseVal.value * .035, $('live').cy.baseVal.value * .035]
    $('live').animate([{ transform: 'none' }, { transform: `translate(${x}px, ${y}px)`, offset: .3 }, { transform: 'none' }], { duration: 480, easing: 'ease-out' })
  }
}

function choose() {
  const vector = vectors.find((v) => v.name === document.querySelector('[name=attempt]:checked').value)
  $('argument').value = vector.args[0]?.split(':')[1] ?? '0'
  $('argument').disabled = vector.args.length === 0
  $('fuel').value = vector.fuel
}
$('attempts').addEventListener('change', () => { choose(); start() })
$('run').addEventListener('click', () => start())
for (const field of [$('argument'), $('fuel')]) field.addEventListener('keydown', (e) => { if (e.key === 'Enter') start() })
const move = (by) => run && show(Math.max(0, Math.min(run.steps.length, Number($('step').value) + by)))
$('step').addEventListener('input', () => move(0))
$('back').addEventListener('click', () => move(-1))
$('forward').addEventListener('click', () => move(1))
choose()
start({ quiet: true })
