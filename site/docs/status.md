# Status

As of 2026-12-30. The [changelog](../../CHANGELOG.md) and the [open issues](https://github.com/AbdelStark/hematome/issues) are newer than this page if they differ.

There is no release. The packages have no stable interface.

## Works today

| Part | State |
|---|---|
| `wasm` | Decodes and validates integer WebAssembly and produces flat code |
| `vm` | Runs it with fuel, memory, tables, calls and all limits. 3,334 of the 3,407 retained specification assertions run, and all of those pass |
| `spec` | The Lean model, six theorems and the gates that protect them |
| `parity` | Golden vectors, module generator and trace comparison between the two machines |
| Browser build | The core compiles to WebAssembly with an empty import section |

The interpreter runs modules in the tests and on this site. There is no public interface that you should build on yet.

## Specified, not built

| Part | What it will do | Design |
|---|---|---|
| `cap` | Manifest, network policy, files and clock | [RFC-0006](../../docs/rfcs/RFC-0006-capability-manifest-and-policy.md), [RFC-0007](../../docs/rfcs/RFC-0007-virtual-filesystem.md) |
| `taint` | Secrets that a guest can use and never read | [RFC-0008](../../docs/rfcs/RFC-0008-secrets-and-signing.md), [RFC-0009](../../docs/rfcs/RFC-0009-linear-taint-and-scanner.md) |
| `trace` | Recorded runs and offline replay | [RFC-0010](../../docs/rfcs/RFC-0010-transcript-and-replay.md) |
| `sandbox`, `cli` | The embedding API and the `hematome` command | [RFC-0014](../../docs/rfcs/RFC-0014-embedding-api-and-cli.md) |
| `escapes` | The suite of hostile modules | [RFC-0015](../../docs/rfcs/RFC-0015-escape-suite-and-refusal-tests.md) |
| `bench` | Benchmarks. No speed is claimed until they exist | [RFC-0016](../../docs/rfcs/RFC-0016-benchmarks.md) |

The [implementation tracker](../../docs/roadmap/IMPLEMENTATION.md) lists the work items in order.

## Not planned

Floating point, SIMD, threads, garbage collection, JIT compilation, WASI compatibility and isolation between hostile tenants are outside version 0.1. [The overview](../../docs/spec/00-overview.md#non-goals-for-v01) gives the reasons.

## License

hematome is under the [Apache License 2.0](../../LICENSE). [NOTICE](../../NOTICE) lists the third-party material.
