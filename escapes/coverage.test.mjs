import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')

test('an escape case or a golden vector ends with each trap code', () => {
  const version = /^pub const SPEC_VERSION: u32 = (\d+)$/m.exec(read('../vm/spec_version.blood'))[1]
  const golden = JSON.parse(read(`../parity/golden/${version}/index.json`)).map((v) => v.ending)
  const cases = readdirSync(new URL('cases', import.meta.url)).map((id) => Number(/^trap (\d+)/.exec(JSON.parse(read(`cases/${id}/case.json`)).expect)?.[1]))
  const codes = [...read('../vm/trap.blood').matchAll(/^ +\.\w+ => (\d+)$/gm)].map((m) => Number(m[1]))
  assert.equal(codes.length, 14)
  assert.deepEqual(codes.filter((code) => !golden.includes(code) && !cases.includes(code)), [])
})
