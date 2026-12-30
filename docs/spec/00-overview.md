# 00. Overview

## Thesis

Untrusted plugins need a host that can state, before execution, everything the plugin may touch, and can show, after execution, everything it did touch. hematome provides both. Its claim is specific: **the type system of the host language carries the capability boundary, and an executable formal model checks the machine underneath it.**

Conventional Wasm hosts register callbacks that close over ambient host state. Nothing in the callback's type says which credentials or files it can reach. In hematome a host operation declares the services it needs, the compiler refuses undeclared ones, and guest-originated bytes cannot reach a transport without passing inspection.

## Audience

- Developers who run agent tools, user scripts or webhook plugins and want an auditable permission model.
- Engineers studying effect-typed capability design or Lean-backed interpreters.
- Contributors who optimize the interpreter and need a mechanical check that behavior did not change.

## The three hardest problems

1. **Keeping the Blood interpreter equal to the Lean model while it gets faster.** No extractor connects them. [RFC-0012](../rfcs/RFC-0012-differential-parity-and-spec-lock.md) defines a complete per-step delta format and locks the model during optimization.
2. **Making secrecy claims that hold.** A scanner cannot recognize every encoding of a secret. The design therefore keeps secrets out of the guest entirely and treats scanning as a second layer. [06-security](06-security.md#residual-exposure) states what remains exposed.
3. **Building on a pre-alpha compiler.** Blood documents that its ownership checker "still accepts some unsafe programs". Compile-time guarantees are therefore paired with runtime checks, and compiler refusals are themselves tested ([RFC-0015](../rfcs/RFC-0015-escape-suite-and-refusal-tests.md)).

## Goals

| ID | Goal | PRD source |
|---|---|---|
| G1 | A guest can invoke only host operations granted by its manifest | FR1 |
| G2 | Execution always halts, at the same instruction on every target | FR2 |
| G3 | Guest accesses stay inside the guest's own memory and tables | FR3 |
| G4 | Credential bytes never enter guest memory; outbound data is inspected | FR4 |
| G5 | A recorded run replays bit-exactly, offline, on native and browser targets | FR5 |
| G6 | The core packages use neither `std.Unsafe` nor foreign code | FR6 |
| G7 | The model's safety theorems are machine-checked without `sorry` | FR7 |
| G8 | Optimizations cannot silently change semantics | FR8 |
| G9 | Benchmarks and the public site are reproducible build outputs | FR9 |

## Non-goals for v0.1

| Non-goal | Reason |
|---|---|
| JIT or ahead-of-time compilation, SIMD, threads, Wasm GC | PRD out of scope; each widens the trusted base |
| Floating-point instructions | Outside the PRD instruction scope. NaN bit patterns are nondeterministic in the Wasm specification and would weaken G5 |
| Microarchitectural side-channel isolation | PRD out of scope; an in-process interpreter cannot provide it |
| Compiling Blood source in the browser | PRD out of scope |
| WASI compatibility | Not requested. WASI's ambient descriptors conflict with per-call grants |
| Production multi-tenant isolation | PRD section 1; the compiler is pre-alpha |

## Success criteria

v0.1 ships when all of these hold on one commit:

1. `lake build` in `spec/` succeeds, and the axiom gate passes for the theorems in [RFC-0011](../rfcs/RFC-0011-lean-specification.md).
2. The conformance profile in [07-testing-strategy](07-testing-strategy.md#conformance-profile) passes on native and on `wasm32-unknown-unknown`.
3. Blood and Lean step traces are byte-identical on all golden vectors and on the CI fuzz budget.
4. Every compile-refusal case is refused with its expected diagnostic code.
5. Every module in the escape suite ends in its expected trap, and no canary secret appears in guest memory, the transcript or logs.
6. Transcripts recorded on one target replay on the other with an equal outcome record.
7. The site is deployed by CI from gated artifacts, and every preset scenario works from a share link.

## Requirement traceability

| PRD requirement | Specified in | Milestone |
|---|---|---|
| FR1 default-deny capability purity | RFC-0001, RFC-0005, RFC-0006 | M3 |
| FR2 deterministic fuel exhaustion | RFC-0004 | M2 |
| FR3 memory and table isolation | RFC-0002, RFC-0003 | M2 |
| FR4 opaque secrets and linear taint | RFC-0008, RFC-0009 | M3 |
| FR5 bit-exact replay | RFC-0010 | M4 |
| FR6 zero-unsafe core | RFC-0001 | M1 onward |
| FR7 proofs and differential parity | RFC-0011, RFC-0012 | M1, M2 |
| FR8 agentic change isolation | RFC-0012 | M1 onward |
| FR9 benchmarks and Pages deployment | RFC-0013, RFC-0016 | M5 |
