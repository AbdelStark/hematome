// The proof status and the benchmark figures of the front page, as HTML without scripts or inline style.
import { problems } from '../bench/schema.mjs'
import { escape } from './markdown.mjs'

/// `output` is the commit of a run of spec/gate/gate.mjs, and then what the gate printed.
export function proofs(output, commit) {
  const [of, ...lines] = (output ?? '').split('\n')
  if (of !== commit || !/axioms: ok \(\d+ theorems\)/.test(lines.join('\n'))) return '<p>This page was built without a result of the proof gate for its commit.</p>'
  return `<p>For the commit of this page, Lean checked the six theorems of the project, these four among them, and the lemmas and examples that go with them. No proof uses <code>sorry</code> or an axiom outside the three standard ones of Lean.</p>`
}

const round = (n) => (Math.abs(n) >= 100 ? Math.round(n) : Number(n.toPrecision(3))).toLocaleString('en-US')
/// How a metric is shown: its name, the unit on the page, and how many of the units in the report make one.
const FIGURES = [
  ['cold_start', 'Cold start of a 10 KiB module', 'µs', 1000],
  ['metering_overhead', 'Extra time for counting fuel', '%', 1],
  ['memory_per_instance', 'Memory of the host for each instance', 'KiB', 1024],
  ['transcript_per_1000_calls', 'Transcript of 1,000 host calls', 'KiB', 1024],
  ['module_gzip', 'Size of hematome.wasm after gzip', 'KiB', 1024],
]
const GUESTS = { fib: 'Recursive calls', sieve: 'Loads and stores', loop: 'Integer loop' }
const TARGETS = { native: 'Native build', wasm32: 'WebAssembly build, in Node.js' }

function figure(report, most) {
  const million = (n) => round(n / 1e6)
  const percent = (n) => `${(100 * n / most).toFixed(2)}%`
  const speeds = report.results.filter((r) => r.metric === 'instructions_per_second')
  const rows = speeds.map((r) => {
    const range = `${million(r.q1)} to ${million(r.q3)}`
    return `<tr><th scope="row">${GUESTS[r.id] ?? r.id} <code>${r.id}</code></th>
<td class="plot"><svg aria-hidden="true"><title>${r.id}: median ${million(r.median)}, quartiles ${range}</title><rect class="bar" y="25%" width="${percent(r.median)}" height="50%" rx="4"/><rect class="bar" y="25%" width="4" height="50%"/><line class="gap" x1="${percent(r.q1)}" x2="${percent(r.q3)}" y1="50%" y2="50%"/><line class="range" x1="${percent(r.q1)}" x2="${percent(r.q3)}" y1="50%" y2="50%"/></svg></td>
<td>${million(r.median)}</td><td>${range}</td></tr>`
  })
  const others = FIGURES.flatMap(([metric, name, unit, per]) => report.results.filter((r) => r.metric === metric).map((r) => {
    const [q1, median, q3] = [r.q1, r.median, r.q3].map((n) => round(n / per))
    return `<div><dt>${name}</dt><dd><b>${median} ${unit}</b> ${r.samples === 1 ? 'the same in each run' : `quartiles ${q1} to ${q3}`}</dd></div>`
  }))
  const { cpu, cores } = report.runner
  const { blood, clang, node } = report.toolchain
  return `<h3>${TARGETS[report.target]}</h3>
${rows.length ? `<div class="table" tabindex="0" role="region" aria-label="Speed, ${TARGETS[report.target]}"><table class="speed">
<caption>Million guest instructions in a second. The bar is the median, and the line spans the quartiles.</caption>
<thead><tr><th scope="col">Guest</th><td class="plot"></td><th scope="col">Median</th><th scope="col">Quartiles</th></tr></thead>
<tbody>${rows.join('\n')}</tbody></table></div>` : ''}
${others.length ? `<dl class="costs">${others.join('\n')}</dl>` : ''}
<p class="quiet small">${escape(cpu)}, ${cores} cores, runner class ${escape(report.runner.class)}, on ${report.created.slice(0, 10)}, commit ${report.commit.slice(0, 7)}, Blood ${blood}, Clang ${escape(clang)}${node ? `, Node.js ${node}` : ''}.</p>`
}

/// The figures of all reports. All bars have the same scale. A malformed report is an error, and without
/// a report there is a message.
export function benchmarks(reports) {
  for (const r of reports) {
    const found = problems(r)
    if (found.length) throw new Error(`a benchmark report is malformed: ${found[0]}`)
  }
  if (!reports.length) return '<p>No measurement is published yet, so there are no numbers here.</p>'
  const most = Math.max(...reports.flatMap((r) => r.results).filter((r) => r.metric === 'instructions_per_second').map((r) => Math.max(r.q3, r.median)))
  return reports.map((r) => figure(r, most)).join('\n')
}
