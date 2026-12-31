// The choice of an own module on escape.html. Build hematome.wasm first; see CONTRIBUTING.md.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { host } from './js/host.mjs'
import { MAX_BYTES, caseOf, manifest, readModule } from './js/own.mjs'
import { ALL, capabilities, configOf } from './js/scenario.mjs'

const root = new URL('../', import.meta.url)
const module = new WebAssembly.Module(readFileSync(new URL('hematome.wasm', root)))
const attack = (id) => new Uint8Array(readFileSync(new URL(`escapes/cases/${id}/guest.wasm`, root)))

async function run(guest, { entry = 'run', args = '', caps = ALL, seed = 0n } = {}) {
  let receive
  const answer = new Promise((resolve) => { receive = host((m) => { if (m.type === 'done' || m.type === 'failed') resolve(m) }) })
  receive({ id: 0, type: 'load', module })
  receive({ id: 1, type: 'run', guest, config: JSON.stringify(configOf(caseOf(entry, args), manifest, caps, seed)) })
  return answer
}

test('a file over the limit is refused before anything reads it', async () => {
  let reads = 0
  const file = (size) => ({ size, arrayBuffer: async () => { reads++; return new ArrayBuffer(size) } })
  await assert.rejects(readModule(file(MAX_BYTES + 1)), /8,388,609 bytes\. hematome takes modules of up to 8,388,608\./)
  assert.equal(reads, 0)
  assert.equal((await readModule(file(MAX_BYTES))).length, MAX_BYTES)
})

test('the limit is the one of the decoder', async () => {
  assert.match((await run(new Uint8Array(MAX_BYTES))).message, /at byte 0: BadMagic\. The file is not a WebAssembly binary$/)
  assert.match((await run(new Uint8Array(MAX_BYTES + 1))).message, /at byte 0: Limit$/)
})

test('a module that does not run says why and where', async () => {
  const float = new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 1, 5, 1, 0x60, 1, 0x7d, 0])
  const guest = attack('fuel-loop')
  for (const [answer, kind, message] of [
    [await run(float), 'module', 'the module is malformed at byte 13: UnsupportedFloat. hematome runs integer WebAssembly only'],
    [await run(new Uint8Array()), 'module', 'the module is malformed at byte 0: UnexpectedEnd'],
    [await run(guest, { entry: 'walk' }), 'entry', 'the module exports no function walk'],
    [await run(guest, { args: 'i32:1' }), 'entry', 'the function run takes other arguments'],
    [await run(guest, { args: '1' }), 'config', 'not an argument: 1'],
  ]) assert.deepEqual([answer.type, answer.kind, answer.message], ['failed', kind, message])
})

test('each capability of the page can be granted, and no switch breaks the config', async () => {
  assert.deepEqual(capabilities.map((c) => c.section).sort(), Object.keys(manifest).filter((k) => k !== 'schema' && k !== 'limits').sort())
  for (let caps = 0; caps <= ALL; caps++) assert.equal((await run(attack('oob-read'), { caps, seed: 7n })).report.ending.code, 4, `${caps}`)
})

test('a module has the limits that the specification gives the demo', async () => {
  const [, fuel, pages] = readFileSync(new URL('docs/spec/03-data-model.md', root), 'utf8').match(/The browser demo uses ([\d,]+) fuel and (\d+) pages/)
  const { report } = await run(attack('oob-read'))
  assert.equal(report.fuel.limit, Number(fuel.replaceAll(',', '')))
  assert.equal(manifest.limits.max_memory_pages, Number(pages))
})

test('arguments are a list, with or without spaces', () => {
  assert.deepEqual(caseOf('run', ' i32:20,i64:-5 , ').args, ['i32:20', 'i64:-5'])
  assert.deepEqual(caseOf('run', '').args, [])
})

test('only the page itself loads files, and only from the site', () => {
  const network = /\bfetch\(|XMLHttpRequest|WebSocket|WebTransport|EventSource|sendBeacon|RTCPeerConnection|importScripts|localStorage|sessionStorage|indexedDB/
  const scripts = readdirSync(new URL('js', import.meta.url)).filter((file) => network.test(readFileSync(new URL(`js/${file}`, import.meta.url), 'utf8')))
  assert.deepEqual(scripts, ['escape.mjs', 'guest.mjs', 'lab.mjs'])
  // The first two are the front page. The paths of the third have nothing from an own module.
  const lab = readFileSync(new URL('js/lab.mjs', import.meta.url), 'utf8')
  assert.equal(lab.match(/\bfetch\(/g).length, 1)
  assert.deepEqual([...lab.matchAll(/(?<!const )\bload\(([^)]*)\)/g)].map((m) => m[1]), ['`demo/cases/${id}/case.json`', '`demo/cases/${id}/manifest.json`', '`demo/cases/${id}/guest.wasm`', "'hematome.wasm'"])
})
