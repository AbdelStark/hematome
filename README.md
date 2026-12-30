<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="branding/logo/lockup-dark.svg">
    <img src="branding/logo/lockup-light.svg" alt="hematome" height="64">
  </picture>
</h1>

A capability-safe, deterministic WebAssembly sandbox written in Blood, checked against an executable Lean 4 model.

hematome runs an untrusted WebAssembly module and controls everything that the module can observe or change. The guest reaches the host only through capabilities that a manifest grants, every run is bounded by fuel, and a recorded run replays offline with the same result.

> [!WARNING]
> The project is pre-alpha and cannot run a module yet. It is not a security boundary: do not use it to isolate hostile code. See [SECURITY.md](SECURITY.md).

- [SPEC.md](SPEC.md): the specification, its RFCs and the deviations from the [product requirements](PRD.md)
- [Website](https://abdelstark.github.io/hematome/): a demo in the browser, guides and the specification
- [IMPLEMENTATION.md](docs/roadmap/IMPLEMENTATION.md): the work items and their order
- [CONTRIBUTING.md](CONTRIBUTING.md): workflow, gates and core rules

## Repository layout

One Blood workspace (`workspace.blood`). Each Blood package is named `hematome.<directory>`.

| Directory | Contents |
|---|---|
| `spec/` | Lean 4 model and its proofs |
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

## License

[Apache License 2.0](LICENSE). [NOTICE](NOTICE) lists the third-party material.
