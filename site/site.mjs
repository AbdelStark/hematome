// What build.mjs needs to know about this project.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { benchmarks, proofs } from './figures.mjs'

// The attacks of the page `escape.html`: the presets of RFC-0013, and then the rest of the escape suite.
const presets = {
  'fuel-loop': 'Loop without an end', 'path-traversal': 'Read a file outside the folder', 'oob-read': 'Read past the end of memory',
  'secret-query': 'Send a secret in a query', 'alloc-bomb': 'Take all the memory',
}
const others = readdirSync(new URL('../escapes/cases', import.meta.url)).filter((id) => !presets[id]).sort()
const choices = (entries) => entries.map(([id, name]) =>
  `<label><input type="radio" name="scenario" value="${id}"><span>${name}</span></label>`).join('\n')

// Results of other jobs, which a local build does not need to have.
const file = (path) => new URL(`../${path}`, import.meta.url)
const optional = (path) => (existsSync(file(path)) ? [readFileSync(file(path), 'utf8')] : [])
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: file('.'), encoding: 'utf8' }).trim()
const reports = ['native', 'wasm32'].flatMap((target) => optional(`bench/results/${target}.json`)).map((text) => JSON.parse(text))

// The build fails with a better message if the module is missing.
const module = existsSync(file('hematome.wasm')) ? createHash('sha256').update(readFileSync(file('hematome.wasm'))).digest('hex') : ''

// The newest version with a section in the changelog. The site shows `main`, which is after it.
const version = readFileSync(file('CHANGELOG.md'), 'utf8').match(/^## (\d\S*)/m)[1]

export default {
  name: 'hematome',
  version: `after ${version}`,
  description: 'A deterministic WebAssembly sandbox written in Blood and checked against a Lean 4 model. Run small modules in your browser and watch them hit their limits.',
  ground: 'ink',
  warning: ['Pre-alpha. Not a security boundary.', 'Do not use hematome to isolate hostile code.'],
  // The footer of each page shows this next to the commit.
  status: `pre-alpha, with the module <code>${module}</code> (SHA-256)`,
  nav: [['Escape', 'escape.html'], ['Docs', 'docs/index.html'], ['Status', 'docs/status.html']],
  copy: [
    ['site/demo/out/hematome-site.wasm', 'demo/hematome-site.wasm'],
    ...['countdown', 'memory', 'grow', 'depth', 'slots', 'table', 'unreachable', 'host']
      .map((name) => [`parity/golden/1/${name}.wasm`, `demo/guests/${name}.wasm`]),
    ['parity/golden/1/index.json', 'demo/guests/index.json'],
    ['hematome.wasm', 'hematome.wasm'], ['escapes/cases', 'demo/cases'], ['site/llms.txt', 'llms.txt'],
  ],
  modules: ['demo/hematome-site.wasm', 'hematome.wasm'],
  values: () => ({
    proofs: proofs(optional('site/demo/out/proofs.txt')[0], commit), benchmarks: benchmarks(reports),
    presets: choices(Object.entries(presets)), others: choices(others.map((id) => [id, id])), count: String(others.length),
  }),
  pages: [
    { file: 'index.html', out: 'index.html', title: 'hematome: let it run, keep it under the skin', className: 'landing',
      description: 'A deterministic WebAssembly sandbox written in Blood and checked against a Lean 4 model. Run small modules in your browser and watch them hit their limits.',
      css: ['theme.css', 'landing.css'], scripts: ['escape.mjs'] },
    { file: 'escape.html', out: 'escape.html', nav: 'Escape', title: 'Try to escape · hematome', className: 'landing lab',
      description: 'Run the attacks of the hematome escape suite in your browser, take capabilities away, and share the exact run as a link.',
      css: ['theme.css', 'landing.css', 'lab.css'], scripts: ['lab.mjs'] },
  ],
  docs: [
    { title: 'Guides', pages: [
      ['site/docs/index.md', 'index'], ['site/docs/start.md', 'start'],
      ['site/docs/guest.md', 'guest'], ['site/docs/manifest.md', 'manifest'], ['site/docs/command.md', 'command'],
      ['site/docs/embedding.md', 'embedding'], ['site/docs/secrets.md', 'secrets'], ['site/docs/replay.md', 'replay'],
      ['site/docs/how-a-run-works.md', 'how-a-run-works'],
      ['site/docs/what-is-proven.md', 'what-is-proven'], ['site/docs/demo.md', 'demo'], ['site/docs/status.md', 'status'],
      ['CONTRIBUTING.md', 'contributing'], ['SECURITY.md', 'security'],
    ] },
    { title: 'Specification', folder: 'docs/spec', out: 'spec' },
    { title: 'Design records', folder: 'docs/rfcs', out: 'rfcs' },
    { title: 'Reference', pages: [
      ['spec/README.md', 'lean-model'], ['parity/README.md', 'parity'], ['CHANGELOG.md', 'changelog'],
    ] },
  ],
}
