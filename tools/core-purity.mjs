// Core packages must not reach the operating system or use floating point. The compiler enforces
// most of this through `caps: []`; this gate covers what it accepts. See RFC-0001.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export const CORE = ['wasm', 'vm', 'taint', 'cap', 'trace', 'sandbox']

const FORBIDDEN = [
  [/(?<![\w.])std\.(sys|os|ffi|perf)\b/g, 'ambient system access'],
  [/(?<![\w.])std\.Unsafe\b/g, 'unsafe code'],
  [/\bextern\s+service\b|@export\b/g, 'foreign function'],
  [/(?<![A-Za-z])f(16|32|64)(?![A-Za-z0-9])/g, 'floating point'],
]

// Names that open a deliberate hole. The declaring line itself starts with `fn`.
const RESTRICTED = [
  { call: /(?<!\bfn )\bVault\.attach\b/g, name: 'Vault.attach', only: 'host' },
  { call: /(?<!\bfn Tainted\.)\bpeek_uninspected\b/g, name: 'Tainted.peek_uninspected', only: 'cap' },
  // The machine without charges for fuel.
  { call: /\bhematome\.unmetered\b/g, name: 'hematome.unmetered', only: 'bench' },
]

/// Blanks out comments and character literals, and keeps string text because strings can hold
/// interpolated code. Line breaks survive, so offsets still map to lines.
export function strip(src) {
  let out = ''
  let i = 0
  // Each entry is an open string delimiter, or the brace depth of an open interpolation.
  const open = []
  const keep = (n) => { out += src.slice(i, i + n); i += n }
  const blank = (n) => { out += src.slice(i, i + n).replace(/[^\n]/g, ' '); i += n }
  while (i < src.length) {
    const top = open.at(-1)
    if (typeof top === 'string') {
      if (src[i] === '\\') keep(2)
      else if (src.startsWith('${', i)) { open.push(0); keep(2) }
      else if (src.startsWith(top, i)) { open.pop(); keep(top.length) }
      else keep(1)
      continue
    }
    const raw = /^r(#*)"/.exec(src.slice(i, i + 16))
    if (raw && !/\w/.test(src[i - 1] ?? '')) {
      const end = src.indexOf('"' + raw[1], i + raw[0].length)
      keep((end < 0 ? src.length : end + 1 + raw[1].length) - i)
    } else if (src.startsWith('//', i)) {
      const end = src.indexOf('\n', i)
      blank((end < 0 ? src.length : end) - i)
    } else if (src[i] === "'") {
      const end = src.indexOf("'", i + (src[i + 1] === '\\' ? 3 : 2))
      blank((end < 0 ? src.length : end + 1) - i)
    } else if (src[i] === '"') {
      const quote = src.startsWith('"""', i) ? '"""' : '"'
      open.push(quote)
      keep(quote.length)
    } else {
      if (open.length > 0 && src[i] === '{') open[open.length - 1] += 1
      if (open.length > 0 && src[i] === '}') {
        if (top === 0) open.pop()
        else open[open.length - 1] -= 1
      }
      keep(1)
    }
  }
  return out
}

/// Problems in one source file. `pkg` is the package directory.
export function checkSource(pkg, file, src) {
  const text = strip(src)
  // The compiler accepts whitespace around the dots of a path, so join paths before matching.
  const lines = []
  let joined = ''
  let line = 1
  for (const part of text.split(/(\s*\.\s*)/)) {
    const piece = /^\s*\.\s*$/.test(part) ? '.' : part
    for (const c of piece) { joined += c; lines.push(line); if (c === '\n') line += 1 }
    if (piece !== part) line += part.split('\n').length - 1
  }
  const found = []
  const scan = (pattern, message) => {
    for (const m of joined.matchAll(pattern)) found.push(`${file}:${lines[m.index]}: ${m[0]}: ${message}`)
  }
  if (CORE.includes(pkg) && !file.endsWith('_tests.blood')) for (const [p, why] of FORBIDDEN) scan(p, `${why} in a core package`)
  for (const r of RESTRICTED) if (pkg !== r.only) scan(r.call, `only ${r.only} may use ${r.name}`)
  return found
}

/// Problems in the manifest of a core package.
export function checkManifest(file, src) {
  const text = strip(src)
  const found = []
  if (!/\bcaps\s*:\s*\[\s*\]/.test(text)) found.push(`${file}: a core package must declare \`caps: []\``)
  for (const [, name] of text.matchAll(/\bname\s*:\s*"([^"]*)"/g)) {
    if (!CORE.some((c) => name === `hematome.${c}`)) found.push(`${file}: a core package must not depend on ${name}`)
  }
  if (/\b(ffi|allow_ffi)\s*:/.test(text)) found.push(`${file}: a core package must not declare foreign functions`)
  return found
}

export function checkRepository(root) {
  const found = []
  const packages = readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
    .map((d) => d.name)
  for (const pkg of packages) {
    const files = readdirSync(join(root, pkg), { recursive: true }).filter((f) => f.endsWith('.blood'))
    for (const f of files) {
      const src = readFileSync(join(root, pkg, f), 'utf8')
      if (f === 'package.blood') { if (CORE.includes(pkg)) found.push(...checkManifest(`${pkg}/${f}`, src)) }
      else found.push(...checkSource(pkg, `${pkg}/${f}`, src))
    }
  }
  for (const pkg of CORE) if (!packages.includes(pkg)) found.push(`${pkg}: core package is missing`)
  return found
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const found = checkRepository(process.argv[2] ?? '.')
  for (const f of found) console.error(f)
  if (found.length > 0) process.exit(1)
  console.log('core-purity: ok')
}
