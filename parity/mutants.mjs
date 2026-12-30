// Plants one bug at a time in a copy of the repository, and requires that the parity gate fails.
// usage: node parity/mutants.mjs [NAME...]
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const MODEL = 'spec/.lake/build/bin/hematome-spec'

/// Name, file, and the text that the bug replaces, which occurs once in the file.
export const MUTANTS = [
  ['i32.lt_s compares unsigned', 'vm/numeric.blood', '0x48 => a.to_i32() < b.to_i32()', '0x48 => a < b'],
  ['i32.le_s excludes equal', 'vm/numeric.blood', '0x4C => a.to_i32() <= b.to_i32()', '0x4C => a.to_i32() < b.to_i32()'],
  ['i64.gt_u compares signed', 'vm/numeric.blood', '0x56 => a > b', '0x56 => a.to_i64() > b.to_i64()'],
  ['i32.shr_s shifts in zeros', 'vm/numeric.blood', '0x75 => (a.to_i32() >> n.to_i32()).to_u32()', '0x75 => a >> n'],
  ['i64 shift counts are modulo 32', 'vm/numeric.blood', 'let n = b & 63', 'let n = b & 31'],
  ['i32.rem_s traps for MIN / -1', 'vm/numeric.blood', '0x6F => if b == 0xFFFFFFFF { 0 }',
    '0x6F => if a == 0x80000000 && b == 0xFFFFFFFF { fail Trap.IntegerOverflow } else if b == 0xFFFFFFFF { 0 }'],
  ['i64.div_s wraps for MIN / -1', 'vm/numeric.blood',
    'if a == 0x8000000000000000 && b == 0xFFFFFFFFFFFFFFFF { fail Trap.IntegerOverflow }',
    'if a == 0x8000000000000000 && b == 0xFFFFFFFFFFFFFFFF { return a }'],
  ['i64.extend_i32_s does not extend the sign', 'vm/numeric.blood', '0xAC => a.to_u32().to_i32().to_i64().to_u64()', '0xAC => a'],
  ['i32.load8_s does not extend the sign', 'vm/memory.blood', '0x2C => raw.to_u8().to_i8().to_i32().to_u32().to_u64()', '0x2C => raw'],
  ['i64.store32 writes 8 bytes', 'vm/memory.blood',
    '0x29 | 0x37 => 8\n        0x28 | 0x34 | 0x35 | 0x36 | 0x3E => 4', '0x29 | 0x37 | 0x3E => 8\n        0x28 | 0x34 | 0x35 | 0x36 => 4'],
  ['the last byte of the memory is out of bounds', 'vm/memory.blood',
    'if at + width.to_u64() <= m.bytes.len()', 'if at + width.to_u64() < m.bytes.len()'],
  ['addresses wrap at 32 bits', 'vm/memory.blood',
    'let at = base.to_u64() + offset.to_u64()', 'let at = std.u32.wrapping_add(base, offset).to_u64()'],
  ['memory.grow cannot reach the maximum', 'vm/memory.blood', 'if pages > m.max {', 'if pages >= m.max {'],
  ['the price of locals rounds down', 'vm/cost.blood', '(locals.to_u64() + 7) / 8', 'locals.to_u64() / 8'],
  ['locals are not zeroed', 'vm/machine.blood', 'for i in m.top..m.top + locals { slots[i] = 0 }', ''],
  ['one frame more than the limit', 'vm/machine.blood',
    'm.frames.len() >= m.limits.max_call_depth.to_u64()', 'm.frames.len() > m.limits.max_call_depth.to_u64()'],
  ['call_indirect does not check the type', 'vm/machine.blood',
    'if code.signatures()[func] != code.types()[type] { fail Trap.IndirectCallTypeMismatch }', ''],
  ['br_table uses the default for the last entry', 'vm/machine.blood',
    'std.num.min(slots[sp], i.imm)', '(if slots[sp] + 1 >= i.imm { i.imm } else { slots[sp] })'],
  ['a branch over one operand loses its value', 'vm/machine.blood', 'if keep && count != 0 {', 'if keep && count > 1 {'],
  ['a call that cannot be paid for costs its step', 'vm/machine.blood',
    'if t == .OutOfFuel { fuel += STEP_COST }\n                            fail t', 'fail t'],
]

/// The file with the bug.
export function plant([name, file, from, to], source) {
  if (source.split(from).length !== 2) throw new Error(`${name}: the text to replace does not occur once in ${file}`)
  return source.replace(from, () => to)
}

/// Whether the machine differs from the model or crashes, and how. Any other failure is an error.
function parity(dir, ...args) {
  const run = spawnSync('blood', ['run', '--release', 'parity', '--', ...args], { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 28 })
  if (run.status === 0) return
  const different = run.stdout.match(/^\w+: .*?([1-9]\d*) different/m)
  if (different) return `${different[1]} different`
  if (run.stderr.includes('blood trap:')) return 'the machine crashed'
  throw new Error(`parity ${args.join(' ')} failed:\n${run.stdout}${run.stderr}`)
}

const gate = (dir) => [parity(dir, 'golden'), parity(dir, 'fuzz', '--count', '2000')]

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const names = process.argv.slice(2)
  const dir = join(root, '.cache/mutants')
  rmSync(dir, { recursive: true, force: true })
  for (const file of [...execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean), MODEL]) {
    mkdirSync(dirname(join(dir, file)), { recursive: true })
    cpSync(join(root, file), join(dir, file))
  }
  // Otherwise a failure says nothing about the bug.
  if (gate(dir).some(Boolean)) throw new Error('parity fails without a bug')
  let missed = 0
  for (const mutant of MUTANTS.filter(([name]) => names.length === 0 || names.includes(name))) {
    const [name, file] = mutant
    const path = join(dir, file)
    const source = readFileSync(path, 'utf8')
    writeFileSync(path, plant(mutant, source))
    execFileSync('blood', ['check'], { cwd: dir, stdio: ['ignore', 'ignore', 'inherit'] })
    const [golden, fuzz] = gate(dir)
    writeFileSync(path, source)
    if (!golden && !fuzz) missed += 1
    console.log(`${golden || fuzz ? 'caught' : 'MISSED'}: ${name}. golden: ${golden ?? '-'}, fuzz: ${fuzz ?? '-'}`)
  }
  rmSync(dir, { recursive: true, force: true })
  console.log(`mutants: ${missed} missed`)
  process.exitCode = missed === 0 ? 0 : 1
}
