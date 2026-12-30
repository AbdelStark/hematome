# hematome

A capability-safe, deterministic WebAssembly sandbox written in Blood, checked against an executable Lean 4 model.

The project is pre-alpha. The design is specified in [SPEC.md](SPEC.md); the implementation is in progress and tracked in [docs/roadmap/IMPLEMENTATION.md](docs/roadmap/IMPLEMENTATION.md).

## Repository layout

One Blood workspace (`workspace.blood`). Each Blood package is named `hematome.<directory>`.

| Directory | Contents |
|---|---|
| `wasm/` | Binary decoder, validator, flat code |
| `vm/` | Interpreter, memory, tables, fuel, traps |
| `taint/` | Linear types for sensitive bytes, scanner, vault, audit sink |
| `cap/` | Capability services, manifest, policy, in-memory layers |
| `trace/` | Transcript codec, recorder, replayer, fault layers |
| `sandbox/` | Embedding facade; binds guest imports to capabilities |
| `host/` | Live adapters: directories, HTTP, wall clock |
| `cli/` | The `hematome` command |
| `web/` | Exports of `hematome.wasm` for the demo page |
| `bridge/` | Optional adapters for sibling libraries |
| `escapes/` | Adversarial modules and compile-refusal cases |
| `parity/` | Conformance runner, module generator, trace comparison |
| `bench/` | Benchmark harness |
| `tools/` | Repository gates, run with Node.js |
| `docs/` | Specification, RFCs and roadmap |

`wasm`, `vm`, `taint`, `cap`, `trace` and `sandbox` are the core. Their manifests declare `caps: []` and no `ffi`, so they cannot reach the host by themselves. The dependency rules are in [01-architecture](docs/spec/01-architecture.md#package-graph).

## Build

The workspace pins Blood 0.0.27.

```sh
blood toolchain install 0.0.27
blood check
blood test
```
