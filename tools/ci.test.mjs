import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const workflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8')
const jobs = new Map(workflow.split('\njobs:\n')[1].split(/^(?=  [\w-]+:$)/m).filter((text) => /^  [\w-]+:/.test(text)).map((text) => [text.match(/[\w-]+/)[0], text]))
const deploy = jobs.get('deploy')

test('the site is published only after every gate', () => {
  const needs = deploy.match(/^    needs: \[(.*)\]$/m)[1].split(', ')
  // The spec lock compares a pull request with its base, so it has nothing to say on main.
  assert.deepEqual(needs.sort(), [...jobs.keys()].filter((name) => !['deploy', 'spec-lock'].includes(name)).sort())
})

test('only main is published, and only that job may write', () => {
  assert.match(deploy, /^    if: github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'$/m)
  assert.deepEqual(deploy.match(/permissions:\n((?: {6}.*\n)*)/)[1].trim().split(/\n\s+/), ['pages: write', 'id-token: write'])
  assert.equal(workflow.match(/: write$/gm).length, 2)
})

test('the site has the module that was tested', () => {
  assert.match(jobs.get('wasm-build'), /upload-artifact@.*\n\s+with:\n\s+name: hematome\.wasm\n/)
  assert.match(jobs.get('site'), /download-artifact@.*\n\s+with:\n\s+name: hematome\.wasm\n/)
  assert.doesNotMatch(jobs.get('site'), /blood build/)
})

test('the release checklist has the jobs for each success criterion', () => {
  const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
  const criteria = read('docs/spec/00-overview.md').split('## Success criteria')[1].split('\n## ')[0].match(/^\d+(?=\. )/gm)
  const rows = [...read('.github/release-checklist.md').matchAll(/^\| (\d+)\. .* \| (.*) \|$/gm)]
  assert.deepEqual(rows.map((row) => row[1]), criteria)
  for (const [, number, names] of rows) for (const [, name] of names.matchAll(/`(.*?)`/g)) assert.ok(jobs.has(name), `${number}: ${name}`)
})
