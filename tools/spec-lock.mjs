// Fails if one change touches both the reference model and the implementation that follows it.
// See RFC-0012. usage: node tools/spec-lock.mjs BASE
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { CORE } from './core-purity.mjs'

/// The locked and the implementation paths of a change that has both, or `undefined`.
export function violation(paths) {
  const spec = paths.filter((p) => p.startsWith('spec/') || p.startsWith('parity/golden/'))
  const core = paths.filter((p) => CORE.includes(p.split('/')[0]))
  return spec.length > 0 && core.length > 0 ? { spec, core } : undefined
}

/// Paths that differ between the merge base with `base` and HEAD. A rename counts as both paths.
export const changed = (base, cwd = '.') =>
  execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', `${base}...HEAD`], { cwd, encoding: 'utf8' })
    .split('\0').filter(Boolean)

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const both = violation(changed(process.argv[2]))
  if (both) {
    console.error(`This pull request changes the reference model and the implementation together.

Model:
  ${both.spec.join('\n  ')}
Implementation:
  ${both.core.join('\n  ')}

Split it in two:
  1. Change the model, the proofs, spec/VERSION and the golden vectors. The implementation keeps its pinned version.
  2. After that is merged, move the pin in vm/spec_version.blood and make parity pass.
There is no override. CONTRIBUTING.md describes the process.`)
    process.exit(1)
  }
  console.log('spec-lock: ok')
}
