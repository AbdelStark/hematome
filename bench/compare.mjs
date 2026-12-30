// Compares two benchmark reports by the rule of RFC-0016. A change is a warning and never a failure.
// usage: node bench/compare.mjs BASELINE REPORT
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { problems } from './schema.mjs'

const machine = ({ target, runner }) => `${target} on ${runner.cpu}, ${runner.class}`

/// `changes` has a line for each metric whose median moved by more than 10% and whose quartiles do not
/// overlap. Reports of different machines are not compared, and then `different` says why.
export function compare(base, now) {
  if (machine(base) !== machine(now)) return { different: `not comparable: ${machine(base)}, and ${machine(now)}`, changes: [] }
  const changes = []
  for (const b of base.results) {
    const n = now.results.find((r) => r.id === b.id && r.metric === b.metric)
    if (!n) {
      changes.push(`${b.id} ${b.metric}: missing in the new report`)
      continue
    }
    const moved = n.median - b.median
    if (Math.abs(moved) <= Math.abs(b.median) / 10 || (n.q1 <= b.q3 && b.q1 <= n.q3)) continue
    const percent = b.median === 0 ? '' : ` (${moved > 0 ? '+' : ''}${((100 * moved) / Math.abs(b.median)).toFixed(1)}%)`
    changes.push(`${b.id} ${b.metric}: ${b.median} to ${n.median} ${b.unit}${percent}`)
  }
  return { changes }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const reports = process.argv.slice(2, 4).map((file) => {
    const report = JSON.parse(readFileSync(file, 'utf8'))
    const found = problems(report)
    if (found.length > 0) throw new Error(`${file}: ${found[0]}`)
    return report
  })
  const { different, changes } = compare(...reports)
  for (const c of changes) console.log(`${process.env.GITHUB_ACTIONS ? '::warning title=bench::' : ''}${c}`)
  console.log(`bench: ${different ?? `${changes.length} changes against ${reports[0].commit.slice(0, 7)}`}`)
}
