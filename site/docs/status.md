# Status

As of 2026-12-30. The [changelog](../../CHANGELOG.md) and the [open issues](https://github.com/AbdelStark/hematome/issues) are newer than this page if they differ.

There is no release. The packages have no stable interface.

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
| `escapes` | A runner for hostile modules with its first cases, and a script that runs your own module |
| `parity` | Golden vectors, module generator and trace comparison between the two machines |
| `web` | `hematome.wasm`, which runs and replays modules in sessions with a host in memory. Its import section is empty. [Try to escape](https://abdelstark.github.io/hematome/escape.html) uses it |

The embedding API and the command run modules. Neither is stable, so do not build on them yet.

## Specified, not built

| Part | What it will do | Design |
|---|---|---|
| `escapes` | The complete suite of hostile modules | [RFC-0015](../../docs/rfcs/RFC-0015-escape-suite-and-refusal-tests.md) |
| `bench` | Benchmarks. No speed is claimed until they exist | [RFC-0016](../../docs/rfcs/RFC-0016-benchmarks.md) |

The [implementation tracker](../../docs/roadmap/IMPLEMENTATION.md) lists the work items in order.

## Not planned

Floating point, SIMD, threads, garbage collection, JIT compilation, WASI compatibility and isolation between hostile tenants are outside version 0.1. [The overview](../../docs/spec/00-overview.md#non-goals-for-v01) gives the reasons.

## License

hematome is under the [Apache License 2.0](../../LICENSE). [NOTICE](../../NOTICE) lists the third-party material.
