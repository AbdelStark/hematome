// Proof gates of RFC-0011: forbidden words, a build without warnings, and the axioms of the
// protected theorems. usage: node spec/gate/gate.mjs [DIR]
import { spawnSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

// The first four would leave a claim unproven. The others could make the executable differ from
// the definition that the theorems are about.
const FORBIDDEN = /(?<![\w.'])(sorry|admit|axiom|native_decide|unsafe|partial|implemented_by|extern)(?![\w'])/g

/// Blanks out comments, which nest. String text stays, because `s!"{..}"` contains code.
export function strip(src) {
  const token = /--[^\n]*|\/-|r(#*)"[\s\S]*?"\1|"(?:\\[\s\S]|[^"\\])*"|(?<![\w'])'(?:\\[^']+|\\'|[^\\'])'|[\s\S]/gy
  let out = ''
  for (let m; (m = token.exec(src)); ) {
    if (m[0] === '/-') {
      const edge = /\/-|-\//g
      edge.lastIndex = token.lastIndex
      for (let depth = 1; depth > 0; ) {
        const e = edge.exec(src)
        if (!e) { edge.lastIndex = src.length; break }
        depth += e[0] === '/-' ? 1 : -1
      }
      token.lastIndex = edge.lastIndex
    } else if (!m[0].startsWith('--')) {
      out += m[0]
      continue
    }
    out += src.slice(m.index, token.lastIndex).replace(/[^\n]/g, ' ')
  }
  return out
}

export function checkText(file, src) {
  const text = strip(src)
  return [...text.matchAll(FORBIDDEN)].map((m) => `${file}:${text.slice(0, m.index).split('\n').length}: ${m[1]}`)
}

/// Output of the first Lean command that fails, or `undefined`.
export function checkProofs(dir) {
  for (const args of [['build', '--wfail'], ['env', 'lean', 'Gate.lean']]) {
    const run = spawnSync('lake', args, { cwd: dir, encoding: 'utf8' })
    if (run.error) throw run.error
    if (run.status !== 0) return run.stdout + run.stderr
    if (args[0] === 'env') process.stdout.write(run.stdout)
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2] ?? fileURLToPath(new URL('..', import.meta.url))
  const files = readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.lean') && !f.startsWith('.lake'))
  const words = files.flatMap((f) => checkText(f, readFileSync(join(dir, f), 'utf8')))
  const proofs = checkProofs(dir)
  for (const w of words) console.error(w)
  if (proofs) console.error(proofs)
  if (words.length > 0 || proofs) process.exit(1)
}
