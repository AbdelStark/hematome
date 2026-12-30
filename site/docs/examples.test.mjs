// Runs the examples of the guides. Each page gets an empty directory. A block with `file=NAME` is a
// file in it, and a `console` block is a session in a shell: a command after `$ `, then its output.
// Needs blood, and wat2wasm of WABT 1.0.42.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, delimiter, join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const dir = mkdtempSync(join(tmpdir(), 'guides-'))
after(() => rmSync(dir, { recursive: true }))
mkdirSync(join(dir, 'bin'))
execFileSync('blood', ['build', 'hematome.cli.main', '--release', '-o', join(dir, 'bin/hematome')], { cwd: join(here, '../..'), stdio: ['ignore', 'ignore', 'inherit'] })
const env = { PATH: join(dir, 'bin') + delimiter + process.env.PATH }

// The commands of a session with the output that the page shows.
function steps(session) {
  const found = []
  for (const line of session.split('\n')) {
    if (line.startsWith('$ ')) found.push({ command: line.slice(2), output: '' })
    else found.at(-1).output += `${line}\n`
  }
  return found
}

// The output of each command. They run in one shell, and each sees the exit code of the one before.
function outputs(commands, cwd) {
  const mark = '--- end of a command ---'
  const script = commands.map((c) => `${c}\ncode=$?; echo '${mark}'; (exit $code)`).join('\n')
  const { stdout, error } = spawnSync('sh', ['-c', `exec 2>&1\n${script}`], { cwd, env, encoding: 'utf8' })
  if (error) throw error
  return stdout.split(`${mark}\n`).slice(0, -1)
}

// How many commands each page has, so that none is lost without notice.
const pages = { 'guest.md': 12, 'manifest.md': 26, 'command.md': 10 }
for (const page of readdirSync(here).filter((file) => file.endsWith('.md'))) {
  const blocks = [...readFileSync(join(here, page), 'utf8').matchAll(/^```(\w+)(?: file=([\w.-]+))?\n(.*?)\n```$/gms)]
  const sessions = blocks.filter(([, language]) => language === 'console')
  test(`the examples of ${page} work`, () => {
    const cwd = join(dir, basename(page, '.md'))
    mkdirSync(cwd)
    for (const [, , file, text] of blocks) if (file) writeFileSync(join(cwd, file), `${text}\n`)
    let count = 0
    for (const [, , , session] of sessions) {
      const wanted = steps(session)
      const got = outputs(wanted.map((s) => s.command), cwd)
      assert.deepEqual(wanted.map((s, i) => ({ command: s.command, output: got[i] })), wanted)
      count += wanted.length
    }
    assert.equal(count, pages[page] ?? 0)
  })
}
