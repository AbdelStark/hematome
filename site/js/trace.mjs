// Step traces, in the format of docs/rfcs/RFC-0012-differential-parity-and-spec-lock.md#step-trace-format.
const relations = ['eq', 'ne', 'lt_s', 'lt_u', 'gt_s', 'gt_u', 'le_s', 'le_u', 'ge_s', 'ge_u']
const operators = ['clz', 'ctz', 'popcnt', 'add', 'sub', 'mul', 'div_s', 'div_u', 'rem_s', 'rem_u', 'and', 'or', 'xor', 'shl', 'shr_s', 'shr_u', 'rotl', 'rotr']
const loads = ['i32.load', 'i64.load', '', '', 'i32.load8_s', 'i32.load8_u', 'i32.load16_s', 'i32.load16_u', 'i64.load8_s', 'i64.load8_u', 'i64.load16_s', 'i64.load16_u', 'i64.load32_s', 'i64.load32_u', 'i32.store', 'i64.store', '', '', 'i32.store8', 'i32.store16', 'i64.store8', 'i64.store16', 'i64.store32']
const plain = { 0x00: 'unreachable', 0x01: 'nop', 0x0c: 'br', 0x0d: 'br_if', 0x0e: 'br_table', 0x0f: 'return', 0x10: 'call', 0x11: 'call_indirect', 0x1a: 'drop', 0x1b: 'select', 0x20: 'local.get', 0x21: 'local.set', 0x22: 'local.tee', 0x23: 'global.get', 0x24: 'global.set', 0x3f: 'memory.size', 0x40: 'memory.grow', 0x41: 'i32.const', 0x42: 'i64.const', 0x45: 'i32.eqz', 0x50: 'i64.eqz', 0xa7: 'i32.wrap_i64', 0xac: 'i64.extend_i32_s', 0xad: 'i64.extend_i32_u',
  // The flat code has these two in place of if and else.
  0x104: 'if', 0x105: 'else' }
export function opcode(code) {
  if (plain[code]) return plain[code]
  if (code >= 0x28 && code <= 0x3e) return loads[code - 0x28]
  if (code >= 0x46 && code <= 0x4f) return `i32.${relations[code - 0x46]}`
  if (code >= 0x51 && code <= 0x5a) return `i64.${relations[code - 0x51]}`
  if (code >= 0x67 && code <= 0x78) return `i32.${operators[code - 0x67]}`
  if (code >= 0x79 && code <= 0x8a) return `i64.${operators[code - 0x79]}`
  return `op ${code}`
}

const HEADER = 40
const RECORD = 64

// The records of steps and the final one, without those of states.
export function records(trace) {
  const view = new DataView(trace.buffer, trace.byteOffset, trace.byteLength)
  const found = []
  for (let at = HEADER; at < trace.length; at += RECORD) {
    const number = view.getBigUint64(at, true)
    if (number === 0xfffffffffffffffen) continue
    found.push({
      number, func: view.getUint32(at + 8, true), op: view.getUint32(at + 12, true), code: view.getUint16(at + 16, true),
      wrote: view.getUint16(at + 18, true), slots: view.getUint32(at + 20, true), fuel: Number(view.getBigUint64(at + 24, true)),
      value: view.getBigUint64(at + 32, true), at: view.getBigUint64(at + 40, true), written: view.getBigUint64(at + 48, true),
      width: view.getUint32(at + 56, true), depth: view.getUint32(at + 60, true),
    })
  }
  return found
}

// What a step wrote.
export const effect = (s) => ['', `memory[${s.at}] = ${s.written}`, `local ${s.at} = ${s.written}`, `global ${s.at} = ${s.written}`, `${s.at} pages`, `reply at ${s.at}`][s.wrote]

// How many steps to fetch on each side, so that a move by a few steps needs no new run.
const MARGIN = 64

// The steps of a run that has ended. It keeps only the ones around the last question. For others it
// runs the guest again, which is exact, because a run is deterministic.
export class Steps {
  #rerun
  #first = 0
  #kept = []

  // `rerun(first, count)` runs the guest again and gives the trace with only those steps.
  constructor(total, rerun) {
    this.total = total
    this.#rerun = rerun
  }

  // The steps from `first`, at most `count`. They are numbered from 0.
  async window(first, count) {
    const end = Math.min(first + count, this.total)
    if (first < this.#first || end > this.#first + this.#kept.length) {
      const from = Math.max(0, first - MARGIN)
      this.#kept = records(await this.#rerun(from, count + 2 * MARGIN))
      this.#first = from
    }
    return this.#kept.slice(first - this.#first, end - this.#first)
  }
}
