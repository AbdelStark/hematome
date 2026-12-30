# hematome v0.1 Specification

This is the entry point to the canonical specification of hematome, a capability-safe, deterministic WebAssembly sandbox written in Blood with a Lean 4 formal model. The product requirements are in [PRD.md](PRD.md). Where this corpus and the PRD disagree, the corpus governs, and section "Deviations from the PRD" below lists every such case.

## Executive summary

hematome runs an untrusted WebAssembly module and controls everything that module can observe or change. Four mechanisms carry the design:

1. **Capabilities are services.** The guest reaches the host through one versioned import module. Each import maps to a Blood service (`Net`, `Fs`, `Clock`, `Secret`, `Fuel`). An import without an active grant fails validation before the first instruction runs.
2. **Guest data is linear until it is inspected.** Bytes leaving the guest travel as a linear `Tainted` value. Host transports accept only `Cleared`, which only the inspection function can construct. Credentials are linear and never enter guest memory.
3. **Execution is a pure function of recorded inputs.** The module, manifest, arguments, limits and host replies determine every step. A transcript records those replies, so a run replays offline with the same memory hash, results and trap.
4. **A Lean 4 model is the reference.** It proves fuel-bounded termination, memory bounds safety and denied-capability non-interference. The Blood implementation is compared with it step by step. The proofs cover the model, not the Blood code; the comparison is evidence, not proof.

v0.1 targets capability safety, replay, formal clarity and education. It is not a production multi-tenant isolation boundary.

## Corpus index

| Document | Contents |
|---|---|
| [00-overview](docs/spec/00-overview.md) | Thesis, goals, non-goals, success criteria, requirement traceability |
| [01-architecture](docs/spec/01-architecture.md) | Packages, dependency rules, run lifecycle, trust boundaries |
| [02-public-api](docs/spec/02-public-api.md) | Embedding API, guest ABI, CLI, Wasm exports, stability tiers |
| [03-data-model](docs/spec/03-data-model.md) | Types, limits, numeric codes, schemas, named invariants |
| [04-error-model](docs/spec/04-error-model.md) | Error taxonomy, trap semantics, recovery |
| [05-observability](docs/spec/05-observability.md) | Transcript, step trace, run report, redaction rules |
| [06-security](docs/spec/06-security.md) | Threat model, trust boundaries, residual exposure |
| [07-testing-strategy](docs/spec/07-testing-strategy.md) | Test layers, conformance profile, CI gates |
| [08-performance-budget](docs/spec/08-performance-budget.md) | Metrics, provisional targets, measurement protocol |
| [09-release-and-versioning](docs/spec/09-release-and-versioning.md) | Versioned surfaces, milestones, deprecation, toolchain pins |
| [10-glossary](docs/spec/10-glossary.md) | Canonical terms |

## RFC index

| RFC | Decision | Milestone |
|---|---|---|
| [0001](docs/rfcs/RFC-0001-effect-boundary-and-packages.md) | Effects are Blood services; package `caps` enforce the boundary | M1 |
| [0002](docs/rfcs/RFC-0002-wasm-decoder-and-validator.md) | Integer-only Wasm 1.0 profile, one-pass decoder and validator | M2 |
| [0003](docs/rfcs/RFC-0003-interpreter-and-trap-model.md) | Flat pre-resolved code, explicit stacks, traps as data | M2 |
| [0004](docs/rfcs/RFC-0004-fuel-metering.md) | Fuel lives in a machine register and is charged before each effect | M2 |
| [0005](docs/rfcs/RFC-0005-guest-abi.md) | One versioned import module with buffer-passing calls | M3 |
| [0006](docs/rfcs/RFC-0006-capability-manifest-and-policy.md) | JSON manifest, default deny, pure verdicts | M3 |
| [0007](docs/rfcs/RFC-0007-virtual-filesystem.md) | Lexical path rules, no symlink traversal | M3 |
| [0008](docs/rfcs/RFC-0008-secrets-and-signing.md) | Opaque handles, linear vault, signer bridge | M3 |
| [0009](docs/rfcs/RFC-0009-linear-taint-and-scanner.md) | `Tainted` to `Cleared` pipeline and encoding-aware scanner | M3 |
| [0010](docs/rfcs/RFC-0010-transcript-and-replay.md) | Canonical binary transcript, replay without host services | M4 |
| [0011](docs/rfcs/RFC-0011-lean-specification.md) | Lean model structure, theorem statements, axiom allowlist | M1 |
| [0012](docs/rfcs/RFC-0012-differential-parity-and-spec-lock.md) | Step-trace format, golden vectors, fuzzing, read-only spec | M1, M2 |
| [0013](docs/rfcs/RFC-0013-browser-build-and-demo.md) | Import-free `hematome.wasm`, worker protocol, share links, Pages | M5 |
| [0014](docs/rfcs/RFC-0014-embedding-api-and-cli.md) | `Sandbox` API, CLI commands, exit codes | M3, M4 |
| [0015](docs/rfcs/RFC-0015-escape-suite-and-refusal-tests.md) | Adversarial modules and compile-refusal harness | M3 |
| [0016](docs/rfcs/RFC-0016-benchmarks.md) | Benchmark protocol and JSON schema | M5 |

## Deviations from the PRD

Each deviation narrows or clarifies the PRD. None adds product scope.

| PRD text | This specification | Reason |
|---|---|---|
| M2: pass Wasm 1.0 core spec test vectors | Pass every float-free vector; assert that float-bearing modules are rejected ([RFC-0002](docs/rfcs/RFC-0002-wasm-decoder-and-validator.md)) | PRD section 2 scopes the interpreter to integer, control, memory and table instructions |
| Every executed instruction charges the `Fuel` handler | The machine charges a register seeded and settled through the `Fuel` service ([RFC-0004](docs/rfcs/RFC-0004-fuel-metering.md)) | A service call per instruction measured about 5 to 6 times slower in a prototype loop |
| `Fs` rejects symlinks outside root | `Fs` rejects every symlink component ([RFC-0007](docs/rfcs/RFC-0007-virtual-filesystem.md)) | Deciding whether a target is outside the root requires following it |
| Module layout lists ten directories | Adds `sandbox`, `host`, `web`, `parity`, `bridge` ([01-architecture](docs/spec/01-architecture.md#package-graph)) | Exports and OS access need compiler permissions that the zero-FFI core must not hold |
| `caps=<mask>` toggles include `Fuel` | The bit controls the `fuel_remaining` import; metering is always on ([RFC-0013](docs/rfcs/RFC-0013-browser-build-and-demo.md)) | Unmetered `loop {}` would hang the worker |

## Status and change control

This corpus is accepted when its pull request merges. An accepted RFC changes only through a new RFC that supersedes it, or through an erratum that does not alter a decision. Open questions carry an owner and a resolution point inside the RFC that raised them. The implementation plan is in [docs/roadmap/IMPLEMENTATION.md](docs/roadmap/IMPLEMENTATION.md).
