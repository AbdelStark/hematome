# Contributing

## Run the gates

CI runs these commands on Linux x86-64 and macOS arm64. They need Blood 0.0.27, a C compiler (Clang 16 or later on Linux) and Node.js 22 or later.

```sh
blood check
blood lint
blood test
node tools/core-purity.mjs
node --test 'tools/*.test.mjs'
```

CI installs the compiler with `tools/install-blood.sh`, which refuses an archive that does not match `tools/blood.sha256`.

## Core rules

`wasm`, `vm`, `taint`, `cap`, `trace` and `sandbox` are the core. They run the same way everywhere and cannot reach the host by themselves. [RFC-0001](docs/rfcs/RFC-0001-effect-boundary-and-packages.md#the-hole-that-caps-leaves) gives the reasons. In these packages:

- The manifest has `caps: []` and no `ffi`.
- Code outside `*_tests.blood` does not name `std.sys`, `std.os`, `std.ffi`, `std.perf` or `std.Unsafe`, does not declare foreign functions, and does not use `f16`, `f32` or `f64`.

Two functions open a deliberate hole, and the gate limits their callers in every package, tests included:

| Function | Only used in |
|---|---|
| `Vault.attach` | `host` |
| `Tainted.peek_uninspected` | `cap` |
