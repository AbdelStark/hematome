// The landing page: runs a guest in the worker and draws its step trace.
// docs/rfcs/RFC-0012-differential-parity-and-spec-lock.md defines the trace format.
const $ = (id) => document.getElementById(id)
const limits = { memory: 256, slots: 65536, depth: 1024 }
const maxFuel = 1000000

const endings = {
  0: ['It returned', 'The guest finished inside its limits.'],
  1: ['Trap 1, Unreachable', 'The guest ran an instruction that always stops it.'],
  2: ['Trap 2, IntegerDivideByZero', 'The guest divided by zero.'],
  3: ['Trap 3, IntegerOverflow', 'The result does not fit.'],
  4: ['Trap 4, MemoryOutOfBounds', 'The address is outside its memory. Nothing was touched.'],
  5: ['Trap 5, TableOutOfBounds', 'The table has no such entry.'],
  6: ['Trap 6, UninitializedElement', 'The table entry is empty.'],
  7: ['Trap 7, IndirectCallTypeMismatch', 'The function has another type, so it was not called.'],
  8: ['Trap 8, OutOfFuel', 'The budget is spent. No loop is free.'],
  9: ['Trap 9, CallDepthExceeded', 'One call too deep. The host stack did not grow at all.'],
  10: ['Trap 10, ValueStackExceeded', 'The next function would not fit on the value stack.'],
  11: ['Trap 11, MemoryLimitExceeded', 'It asked for more pages than its limit.'],
  12: ['Trap 12, CapabilityDenied', 'It called the host, and nobody granted that.'],
  13: ['Trap 13, ExfiltrationBlocked', 'Secret material was found in the request.'],
  14: ['Trap 14, HostCallLimit', 'Too many host calls.'],
}
const relations = ['eq', 'ne', 'lt_s', 'lt_u', 'gt_s', 'gt_u', 'le_s', 'le_u', 'ge_s', 'ge_u']
const operators = ['clz', 'ctz', 'popcnt', 'add', 'sub', 'mul', 'div_s', 'div_u', 'rem_s', 'rem_u', 'and', 'or', 'xor', 'shl', 'shr_s', 'shr_u', 'rotl', 'rotr']
const loads = ['i32.load', 'i64.load', '', '', 'i32.load8_s', 'i32.load8_u', 'i32.load16_s', 'i32.load16_u', 'i64.load8_s', 'i64.load8_u', 'i64.load16_s', 'i64.load16_u', 'i64.load32_s', 'i64.load32_u', 'i32.store', 'i64.store', '', '', 'i32.store8', 'i32.store16', 'i64.store8', 'i64.store16', 'i64.store32']
const plain = { 0x00: 'unreachable', 0x01: 'nop', 0x0c: 'br', 0x0d: 'br_if', 0x0e: 'br_table', 0x0f: 'return', 0x10: 'call', 0x11: 'call_indirect', 0x1a: 'drop', 0x1b: 'select', 0x20: 'local.get', 0x21: 'local.set', 0x22: 'local.tee', 0x23: 'global.get', 0x24: 'global.set', 0x3f: 'memory.size', 0x40: 'memory.grow', 0x41: 'i32.const', 0x42: 'i64.const', 0x45: 'i32.eqz', 0x50: 'i64.eqz', 0xa7: 'i32.wrap_i64', 0xac: 'i64.extend_i32_s', 0xad: 'i64.extend_i32_u',
  // The flat code has these two in place of if and else.
  0x104: 'if', 0x105: 'else' }
function opcode(code) {
  if (plain[code]) return plain[code]
  if (code >= 0x28 && code <= 0x3e) return loads[code - 0x28]
  if (code >= 0x46 && code <= 0x4f) return `i32.${relations[code - 0x46]}`
  if (code >= 0x51 && code <= 0x5a) return `i64.${relations[code - 0x51]}`
  if (code >= 0x67 && code <= 0x78) return `i32.${operators[code - 0x67]}`
  if (code >= 0x79 && code <= 0x8a) return `i64.${operators[code - 0x79]}`
  return `op ${code}`
}

function parse(trace) {
  const view = new DataView(trace.buffer)
  const steps = []
  let pages = 0
  for (let at = 40; at < trace.length; at += 64) {
    const kind = view.getBigUint64(at, true)
    if (kind === 0xfffffffffffffffen) continue
    const step = {
      func: view.getUint32(at + 8, true), op: view.getUint32(at + 12, true), code: view.getUint16(at + 16, true),
      wrote: view.getUint16(at + 18, true), slots: view.getUint32(at + 20, true), fuel: Number(view.getBigUint64(at + 24, true)),
      value: view.getBigUint64(at + 32, true), at: view.getBigUint64(at + 40, true), written: view.getBigUint64(at + 48, true),
      width: view.getUint32(at + 56, true), depth: view.getUint32(at + 60, true),
    }
    if (kind === 0xffffffffffffffffn) return { steps, end: { ...step, ending: step.code, result: step.value, pages: Number(step.at) } }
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
    row.append(text('i', '', name), text('dt', label), text('dd', `${number(value)} of ${number(limit)}`))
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
      const wrote = { 0: '', 1: `memory[${s.at}] = ${s.written}`, 2: `local ${s.at} = ${s.written}`, 3: `global ${s.at} = ${s.written}`, 4: `${s.at} pages`, 5: `reply at ${s.at}` }[s.wrote]
      row.append(text('td', number(i + 1)), text('td', opcode(s.code)), text('td', `${s.value}`), text('td', wrote), text('td', number(s.fuel)))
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
