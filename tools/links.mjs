// Checks that relative links and heading anchors in tracked Markdown files resolve. External URLs
// are not fetched, so the result does not depend on the network.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'
import { pathToFileURL } from 'node:url'

const prose = (text) => text.replace(/^(```|~~~)[\s\S]*?^\1/gm, (block) => block.replace(/[^\n]/g, ''))

/// Anchors that GitHub generates for the headings of a document.
export function anchors(text) {
  const seen = new Map()
  const out = new Set()
  for (const [, title] of prose(text).matchAll(/^#{1,6}\s+(.+?)\s*#*$/gm)) {
    const slug = title.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-')
    const n = seen.get(slug) ?? 0
    seen.set(slug, n + 1)
    out.add(n === 0 ? slug : `${slug}-${n}`)
  }
  return out
}

/// Broken links in `file`. `read` returns the text of a path, `''` for a directory or a file that
/// is not Markdown, or `undefined` when the path does not exist.
export function check(file, text, read) {
  const found = []
  prose(text).split('\n').forEach((line, i) => {
    for (const [, target] of line.replace(/`[^`]*`/g, '').matchAll(/\]\(<?([^)\s>]+)>?[^)]*\)/g)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue
      const [path, anchor] = decodeURI(target).split('#')
      const dest = path === '' ? file : normalize(join(dirname(file), path))
      const body = dest === file ? text : read(dest)
      if (body === undefined) found.push(`${file}:${i + 1}: ${target}: no such file`)
      else if (anchor && !anchors(body).has(anchor)) found.push(`${file}:${i + 1}: ${target}: no such heading`)
    }
  })
  return found
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = execFileSync('git', ['ls-files', '-z', '*.md'], { encoding: 'utf8' }).split('\0').filter(Boolean)
  const read = (p) => (existsSync(p) ? (p.endsWith('.md') ? readFileSync(p, 'utf8') : '') : undefined)
  const found = files.flatMap((f) => check(f, readFileSync(f, 'utf8'), read))
  for (const f of found) console.error(f)
  if (found.length > 0) process.exit(1)
  console.log(`links: ok (${files.length} files)`)
}
