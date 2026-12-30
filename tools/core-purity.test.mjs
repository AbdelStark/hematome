import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkManifest, checkSource } from './core-purity.mjs'

const core = (src) => checkSource('vm', 'vm/a.blood', src)

const FORBIDDEN = {
  'std.sys': 'fn f() needs { std.sys.Clock } {}',
  'std.os': 'fn f() { std.os.args() }',
  'std.ffi': 'fn f(p: std.ffi.CPtr) {}',
  'std.perf': 'fn f() -> u64 { std.perf.now_ns() }',
  'std.Unsafe': 'fn f() needs { std.Unsafe } {}',
  'extern service': 'extern  service C { fn puts(s: u64) -> i32 = "puts" }',
  '@export': '@export("hm_x") pub fn x() {}',
  f16: 'fn f(x: f16) {}',
  f32: 'fn f(x: f32) {}',
  f64: 'fn f(x: f64) {}',
  'float suffix': 'fn f() -> bool { 0.0f64 > 1.0 }',
  'float conversion': 'fn f(x: u64) { x.to_f64() }',
  'spaces in a path': 'fn f() needs { std . sys . Clock } {}',
  'comment in a path': 'fn f() needs { std.// x\nsys.Clock } {}',
  'interpolated code': 'fn f() -> str { "a // ${std.sys.Clock.now()}" }',
  'code after a string with slashes': 'fn f() { g("//"); std.sys.Clock.now() }',
  'code after a quote character': "fn f(c: u8) -> bool { c == '\"' || std.sys.Clock.now() > 0 }",
  'code after a raw string': 'fn f() { g(r"\\"); std.sys.Clock.now() }',
}
for (const [name, src] of Object.entries(FORBIDDEN)) {
  test(`refuses ${name}`, () => assert.equal(core(src).length, 1))
}

test('accepts clean code', () => {
  assert.deepEqual(core('/// Uses std.sys.Clock? No.\nfn f(x: u64) -> u64 { x } // f64\nfn buf32() {}\n'), [])
})

test('ends on unterminated input', () => {
  for (const src of ["'", '"', 'r"', '"${', '//']) assert.deepEqual(core(src), [])
})

test('reports the line', () => {
  assert.match(core('fn a() {}\n// c\nfn f() needs { std\n  .sys.Clock } {}')[0], /^vm\/a\.blood:3: std\.sys/)
})

test('exempts tests and other packages from the token rules only', () => {
  assert.deepEqual(checkSource('vm', 'vm/a_tests.blood', FORBIDDEN['std.sys']), [])
  assert.deepEqual(checkSource('host', 'host/a.blood', FORBIDDEN['std.sys']), [])
  assert.equal(checkSource('vm', 'vm/a_tests.blood', 'fn f(t: T) { t.peek_uninspected() }').length, 1)
})

test('restricts callers', () => {
  const attach = 'fn f() { hematome.cap.Vault.attach(h) }'
  const peek = 'fn f(t: hematome.taint.Tainted) { t.peek_uninspected() }'
  assert.deepEqual(checkSource('host', 'host/a.blood', attach), [])
  assert.equal(checkSource('cli', 'cli/a.blood', attach).length, 1)
  assert.deepEqual(checkSource('cap', 'cap/a.blood', peek), [])
  assert.equal(checkSource('host', 'host/a.blood', peek).length, 1)
  const machine = 'fn f() { hematome.unmetered.Machine.new(c, l, []) }'
  assert.deepEqual(checkSource('bench', 'bench/a.blood', machine), [])
  for (const pkg of ['sandbox', 'cli']) assert.equal(checkSource(pkg, `${pkg}/a.blood`, machine).length, 1)
  assert.deepEqual(checkSource('taint', 'taint/a.blood', 'pub fn Tainted.peek_uninspected(t: Tainted) -> [u8] from { t } {}'), [])
})

test('checks manifests', () => {
  assert.deepEqual(checkManifest('vm/package.blood', 'Package { name: "hematome.vm", deps: [Dep { name: "hematome.wasm" }], caps: [] }'), [])
  assert.equal(checkManifest('sandbox/package.blood', 'Package { name: "hematome.sandbox", deps: [Dep { name: "hematome.parity" }], caps: [] }').length, 1)
  assert.equal(checkManifest('vm/package.blood', 'Package { name: "hematome.vm" }').length, 1)
  assert.equal(checkManifest('vm/package.blood', 'Package { name: "hematome.vm", caps: [.Fs] }').length, 1)
  assert.equal(checkManifest('vm/package.blood', 'Package { name: "hematome.vm", caps: [], ffi: Ffi {} }').length, 1)
})
