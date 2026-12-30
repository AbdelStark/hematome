// What build.mjs needs to know about this project.
export default {
  name: 'hematome',
  description: 'A deterministic WebAssembly sandbox written in Blood and checked against a Lean 4 model. Run small modules in your browser and watch them hit their limits.',
  ground: 'ink',
  warning: ['Pre-alpha. Not a security boundary.', 'Do not use hematome to isolate hostile code.'],
  status: 'pre-alpha',
  nav: [['Escape', 'index.html#escape'], ['Docs', 'docs/index.html'], ['Status', 'docs/status.html']],
  copy: [
    ['site/demo/out/hematome-site.wasm', 'demo/hematome-site.wasm'],
    ...['countdown', 'memory', 'grow', 'depth', 'slots', 'table', 'unreachable', 'host']
      .map((name) => [`parity/golden/1/${name}.wasm`, `demo/guests/${name}.wasm`]),
    ['parity/golden/1/index.json', 'demo/guests/index.json'],
  ],
  modules: ['demo/hematome-site.wasm'],
  pages: [
    { file: 'index.html', out: 'index.html', title: 'hematome: let it run, keep it under the skin', className: 'landing',
      description: 'A deterministic WebAssembly sandbox written in Blood and checked against a Lean 4 model. Run small modules in your browser and watch them hit their limits.',
      css: ['theme.css', 'landing.css'], scripts: ['escape.mjs'] },
  ],
  docs: [
    { title: 'Guides', pages: [
      ['site/docs/index.md', 'index'], ['site/docs/start.md', 'start'], ['site/docs/how-a-run-works.md', 'how-a-run-works'],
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
