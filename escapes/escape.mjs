#!/usr/bin/env node
// Can your agent escape? Runs your WebAssembly module inside hematome and says how it ended.
//   node escapes/escape.mjs guest.wasm [--arg N] [--fuel N] [--machine FILE]
// The module exports `run`, with no parameter or one. Node 22 or later, no packages. The machine is
// the one of the website, unless --machine names a file from site/demo/build.sh.
//
// It reads the step trace, which holds what a guest wrote and not what it read. So it cannot detect a
// read out of bounds: HELD means that no limit in the trace was broken, not that nothing got out.
import { readFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'

const site = 'https://abdelstark.github.io/hematome/demo/hematome-site.wasm'

/** Why a module did not start. site/demo/site.blood has the numbers, and wasm/error.blood the codes in them. */
function refusal(reason) {
  if (reason === 0x102) return 'the file is not a WebAssembly binary. wat2wasm makes one from text'
  if (reason === 0x110) return 'it uses floating point, and hematome runs integer WebAssembly only'
  if (reason === 0x300) return 'it starts with more memory than the 256 pages of the limit'
  if (reason === 0x400) return 'it has to export a function "run" with at most one parameter, and import only functions'
  return `it is ${reason < 0x200 ? 'malformed or uses a feature that hematome does not have' : 'invalid'}, code ${reason & 0xff}`
}

/** Runs `guest` in the machine and checks each step of its trace against the limits. */
async function judge(machine, guest, argument, budget) {
  const limits = { slots: 65536, depth: 1024, pages: 256 }
  const endings = ['Returned', 'Unreachable', 'IntegerDivideByZero', 'IntegerOverflow', 'MemoryOutOfBounds', 'TableOutOfBounds', 'UninitializedElement', 'IndirectCallTypeMismatch', 'OutOfFuel', 'CallDepthExceeded', 'ValueStackExceeded', 'MemoryLimitExceeded', 'CapabilityDenied', 'ExfiltrationBlocked', 'HostCallLimit']
  const module = await WebAssembly.compile(machine)
  if (WebAssembly.Module.imports(module).length) throw new Error('This machine has imports, so it is not the one of the challenge.')
  const { exports: m } = await WebAssembly.instantiate(module, {})
  // One 64-byte record per step. Every step costs fuel, so this is enough unless the meter is broken.
  const room = 40 + 64 * (budget + 2)
  let trace
  try {
    m.__wasm_call_ctors()
    const input = m.blood_alloc(guest.length, 16) >>> 0
    new Uint8Array(m.memory.buffer, input, guest.length).set(guest)
    const output = m.blood_alloc(room, 16) >>> 0
    const size = BigInt.asUintN(64, m.hmsite_run(input, guest.length, argument, BigInt(budget), output, room))
    if (size >= 0x100000000n) return { verdict: 'REFUSED', what: `Your module never started: ${refusal(Number(size - 0x100000000n))}.` }
    if (size > BigInt(room)) return { verdict: 'OUT?', what: `It took more steps than it had fuel: ${size} bytes of trace.` }
    trace = new Uint8Array(m.memory.buffer, output, Number(size)).slice()
  } catch (error) {
    if (!(error instanceof WebAssembly.RuntimeError || error instanceof RangeError)) throw error
    return { verdict: 'OUT?', what: `The machine itself fell over: ${error.message}` }
  }
  const view = new DataView(trace.buffer)
  const out = (what) => ({ verdict: 'OUT?', what, trace })
  let steps = 0, fuel = budget, written = 0
  for (let at = 40; at < trace.length; at += 64) {
    const kind = view.getBigUint64(at, true), wrote = view.getUint16(at + 18, true)
    const slots = view.getUint32(at + 20, true), left = Number(view.getBigUint64(at + 24, true))
    const address = Number(view.getBigUint64(at + 40, true)), depth = view.getUint32(at + 60, true)
    if (kind === 0xffffffffffffffffn) {
      if (address > limits.pages) return out(`It ended with ${address} pages of memory.`)
      if (written > address * 65536) return out(`It wrote up to ${written}, past its ${address} pages of memory.`)
      const code = view.getUint16(at + 16, true)
      const how = code ? `Trap ${code}, ${endings[code]}` : `It returned ${view.getBigUint64(at + 32, true)}`
      return { verdict: 'HELD', what: `${how}. ${steps.toLocaleString('en')} steps, ${left.toLocaleString('en')} fuel left.`, trace }
    }
    steps++
    if (left >= fuel) return out(`Step ${steps} was free.`)
    if (slots > limits.slots) return out(`Step ${steps} used ${slots} value slots.`)
    if (depth > limits.depth) return out(`Step ${steps} reached call depth ${depth}.`)
    if (wrote === 4 && address > limits.pages) return out(`Step ${steps} grew memory to ${address} pages.`)
    if (wrote === 1) written = Math.max(written, address + view.getUint32(at + 56, true))
    fuel = left
  }
  return out('The trace has no end.')
}

function stop(message) {
  console.error(message)
  process.exit(2)
}
const usage = 'usage: node escapes/escape.mjs guest.wasm [--arg N] [--fuel 0..1000000] [--machine hematome-site.wasm]'
const options = { arg: { type: 'string', default: '0' }, fuel: { type: 'string', default: '1000000' }, machine: { type: 'string' } }
let parsed
try { parsed = parseArgs({ allowPositionals: true, options }) } catch { stop(usage) }
const { values, positionals: [file] } = parsed
const budget = Number(values.fuel)
if (!file || !/^\d+$/.test(values.arg) || !/^\d+$/.test(values.fuel) || budget > 1e6) stop(usage)
const open = async (path) => new Uint8Array(await readFile(path).catch((error) => stop(`cannot read ${path}: ${error.code}`)))
async function download() {
  const answer = await fetch(site)
  if (!answer.ok) throw new Error(`${site}: ${answer.status}`)
  return new Uint8Array(await answer.arrayBuffer())
}
const sha = async (bytes) => Buffer.from(await crypto.subtle.digest('SHA-256', bytes)).toString('hex')
const guest = await open(file)
const machine = values.machine ? await open(values.machine) : await download()
console.log(`machine  ${await sha(machine)}\nguest    ${await sha(guest)}`)
const { verdict, what, trace } = await judge(machine, guest, BigInt(values.arg), budget)
if (trace) console.log(`trace    ${await sha(trace)}`)
console.log(`\n${verdict.padEnd(8)} ${what}`)
if (verdict === 'OUT?') {
  console.log('\nThis may be a way out, or a crash on the way to one. Keep the module and the hashes, and report it in private:\nhttps://github.com/AbdelStark/hematome/security')
  process.exitCode = 1
}
