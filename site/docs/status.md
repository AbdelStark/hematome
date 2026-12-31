# Status

As of 2026-12-31. The [changelog](../../CHANGELOG.md) and the [open issues](https://github.com/AbdelStark/hematome/issues) are newer than this page if they differ.

The only version is the pre-alpha `v0.1.0-alpha.0`. The packages have no stable interface.

## Works today

| Part | State |
|---|---|
| `wasm` | Decodes and validates integer WebAssembly and produces flat code |
| `vm` | Runs it with fuel, memory, tables, calls and all limits. 3,334 of the 3,407 retained specification assertions run, and all of those pass |
| `spec` | The Lean model, six theorems and the gates that protect them |
| `cap`, `taint` | The manifest, policies for network, files, clock and secrets, a vault for credentials, and a scanner for leaks |
| `host` | Directories, HTTP and the wall clock |
| `sandbox` | The embedding API: load a module, invoke it, read how it ended |
| `trace` | Transcripts of the host calls of a run. A replay runs the module again from one, without any host service. Fault layers for tests |
| `cli` | `hematome run`, `hematome replay` and `hematome inspect`, with a report for people or as JSON |
| `escapes` | 29 hostile modules, ten kinds of misuse that the compiler refuses, and a script that runs your own module |
| `bench` | Five workloads, a harness for the native build and one for `hematome.wasm`, and [measured baselines](../../docs/spec/08-performance-budget.md#metrics) |
| `parity` | Golden vectors, module generator and trace comparison between the two machines |
| `web` | `hematome.wasm`, which runs and replays modules in sessions with a host in memory. Its import section is empty. [Try to escape](https://abdelstark.github.io/hematome/escape.html) uses it |

The embedding API and the command run modules. Neither is stable, so do not build on them yet.

## Specified, not built

| Part | What it will do | Design |
|---|---|---|
| `bridge` | Signing with sanguine and fault plans from bloodline. Issues [74](https://github.com/AbdelStark/hematome/issues/74) and [75](https://github.com/AbdelStark/hematome/issues/75) say what they wait for | [RFC-0008](../../docs/rfcs/RFC-0008-secrets-and-signing.md), [RFC-0010](../../docs/rfcs/RFC-0010-transcript-and-replay.md) |

The [implementation tracker](../../docs/roadmap/IMPLEMENTATION.md) lists the work items in order.

## Not planned

Floating point, SIMD, threads, garbage collection, JIT compilation, WASI compatibility and isolation between hostile tenants are outside version 0.1. [The overview](../../docs/spec/00-overview.md#non-goals-for-v01) gives the reasons.

## License

hematome is under the [Apache License 2.0](../../LICENSE). [NOTICE](../../NOTICE) lists the third-party material.
