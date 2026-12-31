// Runs the examples of the guides. Each page gets a directory of its own. A block with `file=NAME` is a
// file in it, and a `console` block is a session in a shell: a command after `$ `, then its output. A
// page with files in `guide/` has them as a package beside those of hematome, and the compiler has to
// refuse each block with `refused=CODE` in that package for the reason CODE.
// Needs blood, and wat2wasm of WABT 1.0.42.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, delimiter, join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const root = join(here, '../..')
const core = ['wasm', 'vm', 'taint', 'cap', 'trace', 'sandbox']
const dir = mkdtempSync(join(tmpdir(), 'guides-'))
after(() => rmSync(dir, { recursive: true }))
mkdirSync(join(dir, 'bin'))
execFileSync('blood', ['build', 'hematome.cli.main', '--release', '-o', join(dir, 'bin/hematome')], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] })
const env = { ...process.env, PATH: join(dir, 'bin') + delimiter + process.env.PATH }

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

test('the sessions of the README work', () => {
  const cwd = join(dir, 'readme')
  mkdirSync(cwd)
  for (const [from, to] of [[join(root, 'escapes'), 'escapes'], [join(root, 'parity'), 'parity'], [join(dir, 'bin/hematome'), 'hematome']]) symlinkSync(from, join(cwd, to))
  const wanted = [...readFileSync(join(root, 'README.md'), 'utf8').matchAll(/^```console\n(.*?)\n```$/gms)].flatMap(([, text]) => steps(text))
  const got = outputs(wanted.map((s) => s.command), cwd)
  assert.deepEqual(wanted.map((s, i) => ({ command: s.command, output: got[i] })), wanted)
  assert.equal(wanted.length, 3)
})

// How many commands each page has, so that none is lost without notice.
const pages = { 'guest.md': 12, 'manifest.md': 26, 'command.md': 10, 'embedding.md': 2, 'secrets.md': 1, 'replay.md': 6 }
const misuses = { 'secrets.md': 6 }
for (const page of readdirSync(here).filter((file) => file.endsWith('.md'))) {
  const blocks = [...readFileSync(join(here, page), 'utf8').matchAll(/^```(\w+)(?: (file|refused)=([\w./-]+))?\n(.*?)\n```$/gms)]
    .map(([, language, kind, name, text]) => ({ language, kind, name, text }))
  const sessions = blocks.filter((b) => b.language === 'console')
  test(`the examples of ${page} work`, () => {
    const cwd = join(dir, basename(page, '.md'))
    mkdirSync(join(cwd, 'guide'), { recursive: true })
    for (const b of blocks) if (b.kind === 'file') writeFileSync(join(cwd, b.name), `${b.text}\n`)
    if (blocks.some((b) => b.name === 'guide/package.blood')) {
      for (const name of core) cpSync(join(root, name), join(cwd, name), { recursive: true, filter: (path) => !path.endsWith('_tests.blood') })
      writeFileSync(join(cwd, 'workspace.blood'), `Workspace { members: ${JSON.stringify([...core, 'guide'])}, toolchain: "0.0.27" }\n`)
    }
    let count = 0
    for (const session of sessions) {
      const wanted = steps(session.text)
      const got = outputs(wanted.map((s) => s.command), cwd)
      assert.deepEqual(wanted.map((s, i) => ({ command: s.command, output: got[i] })), wanted)
      count += wanted.length
    }
    assert.equal(count, pages[page] ?? 0)
    const refused = blocks.filter((b) => b.kind === 'refused')
    for (const b of refused) {
      writeFileSync(join(cwd, 'guide/misuse.blood'), `namespace guide\n\n${b.text}\n`)
      const { stdout } = spawnSync('blood', ['--json', 'check', '--all-errors'], { cwd, env, encoding: 'utf8' })
      const found = JSON.parse(stdout).diagnostics.map((text) => /^\[\w+\] rejected (\w+): .* at guide\/misuse\.blood:/.exec(text)?.[1] ?? text)
      assert.deepEqual(found, [b.name], b.text)
    }
    assert.equal(refused.length, misuses[page] ?? 0)
  })
}
