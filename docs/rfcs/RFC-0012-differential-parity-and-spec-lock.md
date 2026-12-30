# RFC-0012: Differential Parity and Spec Lock

- Status: Accepted
- Authors: AbdelStark
- Created: 2026-12-30
- Target milestone: M1, M2

## Summary

Blood and Lean each emit one fixed-size record per step. The record contains everything the step changed, so equal traces imply equal states. Golden vectors and generated modules are compared byte for byte in CI. A pull request may not change the model and the implementation together.

## Motivation

FR8 requires `spec/` to be "locked read-only during Blood interpreter optimization passes" and requires byte-for-byte equality on golden vectors and fuzz modules. PRD section 6 names drift as a key risk, because no tool extracts Lean from Blood.

## Goals

- The first differing instruction is reported, not only that a run differs.
- An optimizer cannot make parity pass by editing the reference.
- A deliberate semantic change has a clear path.

## Non-Goals

- Proving equivalence.
- Tracing production runs.

## Proposed Design

### Step trace format

All integers are little-endian. The file starts with `"HMST"`, `u16` version 1, `u16` cost-table version, and the module's SHA-256. Then follows one 64-byte record per step:

| Offset | Type | Field |
|---|---|---|
| 0 | u64 | Step number, from 0 |
| 8 | u32 | Function index |
| 12 | u32 | Op index |
| 16 | u16 | Opcode |
| 18 | u16 | Write kind: 0 none, 1 memory, 2 local, 3 global, 4 memory grow, 5 host reply |
| 20 | u32 | Slot height after the step |
| 24 | u64 | Fuel after the step |
| 32 | u64 | Top slot after the step; 0 when the frame has no operands |
| 40 | u64 | Write address, local index, global index, or page count |
| 48 | u64 | Value written; for kind 5, the first 8 bytes of the SHA-256 of the written bytes |
| 56 | u32 | Write width in bytes; for kind 5, the reply length |
| 60 | u32 | Frame depth after the step |

Fields that the table leaves open:

- The opcode is the one in the module. The branch that `if` becomes is `0x104`, and the jump that `else` becomes is `0x105` ([RFC-0002](RFC-0002-wasm-decoder-and-validator.md#flat-code)).
- A stored value is cut to the width of the store. Width is 0 for kinds 0, 2, 3 and 4, and the value is 0 for kind 4.
- `memory.grow` has kind 4 if it succeeds, even by 0 pages, and the page count is the new one. A host call has kind 5 if it wrote at least one byte to guest memory. Otherwise both have kind 0 and zeros.

Neither the trapping instruction nor the final `return` emits a step record. The steps of a start function come first, and numbering continues. The file ends with a 64-byte final record: step number `0xFFFFFFFFFFFFFFFF`, function and op index of the ending, ending code as `u16`, `u16` zero, slot height, fuel, the first result or 0, page count as `u64`, and the first 16 bytes of the SHA-256 of memory.

**Why this is complete.** The initial state is a function of the module and arguments. Each flat-code instruction pushes at most one value, writes at most one local, global or memory range, and moves control to a position visible in the next record. A push is visible in the top slot. Values that a branch keeps are at most one and are visible in the same way. Values below the top were pushed by earlier recorded steps. So if two traces are equal up to step n and both implementations follow their own records, their states are equal at n, by induction. The memory hash in the final record catches the remaining case: an implementation that changes state without recording it. In fuzz mode, both sides also write state records, which bound how long such a change can stay unseen.

The function and op index in the final record are those of the instruction that returned or trapped. If a segment does not fit, no instruction ran and both are 0. The ending is 0 for a return.

**State records.** A trace can be written with state hashes. A 64-byte state record then follows every step record whose step number plus one is a multiple of 4,096:

| Offset | Type | Field |
|---|---|---|
| 0 | u64 | `0xFFFFFFFFFFFFFFFE` |
| 8 | u64 | Completed steps |
| 16 | 24 bytes | First 24 bytes of the SHA-256 of memory |
| 40 | 24 bytes | First 24 bytes of the SHA-256 of the slots in use, from the bottom, each as u64 |

Fuzz runs use state hashes, and golden vectors do not. Without them, the trace is the same except that the state records are missing.

**In Blood.** The interpreter loop is generic over a private trait that observes completed steps. The implementation for untraced runs is empty, so the normal loop compiles to the same code as without it. `vm` offers the traced one next to `Machine.initialize` and `Machine.invoke`:

```blood
namespace hematome.vm

pub fn Trace.new(module: [u8], state_hashes: bool) -> Trace
pub fn Machine.initialize_traced(
    mut m: Machine, code: hematome.wasm.Validated, mut trace: Trace
) -> Stop needs { HostBus }
pub fn Machine.invoke_traced(
    mut m: Machine, code: hematome.wasm.Validated, func: u32, args: [u64], mut trace: Trace
) -> Stop needs { HostBus }
pub fn Machine.resume_traced(mut m: Machine, code: hematome.wasm.Validated, mut trace: Trace) -> Stop needs { HostBus }
pub fn Trace.finish(move t: Trace, m: Machine, code: hematome.wasm.Validated, stop: Stop) -> Vec<u8>
```

`resume_traced` goes on after a [pause](RFC-0003-interpreter-and-trap-model.md#slices).

These functions are for `parity`. The inspector of the demo page needs only a few steps, so `Trace.window(module, first, count)` keeps no others, and `Trace.bytes` gives the header and the step records. `Run.observe` in `sandbox` passes such a trace to a run. `invoke` does not trace.

### Host scripts

A host script replaces the host in parity runs. It contains `"HMHS"`, `u16` version 1, a credential as `u32` length and bytes, and then one entry per reply until the end of the file: the result as `u64`, and the reply bytes as `u32` length and bytes.

The n-th host call receives the n-th reply, whatever it asks for. `fuel_remaining` does not use up a reply. A call after the last reply ends the run with `CapabilityDenied`. If the credential is not empty and a request or reply contains its bytes, the run ends with `ExfiltrationBlocked`. So every trap code can appear in a golden vector without a manifest.

### Golden vectors

`parity/golden/<spec-version>/` holds, for each vector, the `.wasm` file, its arguments and host script, and the SHA-256 of its trace. Traces of at most 4,096 steps are stored in full, so that a failure can be read without running Lean. There is at least one vector for each opcode and each trap code.

`node parity/golden.mjs` rewrites the directory of the version in `spec/VERSION` from the Lean executable. It refuses to run if `spec/` has uncommitted changes. The modules come from `parity/vectors/`, and `index.json` lists the vectors. The implementation is compared with the directory of the version that it pins.

### Generated modules

The generator lives in `parity/` and takes a 64-bit seed. `blood run parity -- fuzz` compares the modules of a range of seeds. It has three modes:

| Mode | Share | Purpose |
|---|---|---|
| Typed | 70% | Valid modules built by a type-directed generator with loops, calls, tables and memory edges |
| Mutated | 20% | Valid modules with 1 to 8 changed bytes |
| Structured invalid | 10% | One deliberate type, index or section error |

Fuel per module is 20,000. For invalid modules the comparison covers the decision and the error class (decode, validation, float), not the exact offset, because the two decoders may notice a problem at different bytes.

The generator reports opcode and trap coverage. CI fails if any opcode or any trap reachable without a host call is absent from the nightly run, so the generator cannot become ineffective silently.

### Comparison

`blood run parity -- diff A B` prints the first differing record with decoded fields, the instruction, and the five records before it. The exit code is 0 for equal traces, 1 for a difference, and 2 for a file that is not a trace. A failing seed is minimized by removing functions, then instructions, while the difference persists.

### Spec lock

The rule: **one pull request changes either `spec/` and `parity/golden/`, or the packages `wasm`, `vm`, `cap`, `taint`, `trace` and `sandbox`, never both.** CI computes this from the changed paths. There is no override label.

A semantic change therefore takes two pull requests:

1. The spec change updates the model, proofs, `spec/VERSION` and a new golden directory. Blood still pins the previous version in `vm/spec_version.blood`, and parity runs against that version, built from its tag `spec-vN`.
2. The implementation change moves the pin and makes parity pass.

`CODEOWNERS` requires a maintainer's review for `spec/`. Automated contributors work only on the second kind of change.

### Failure modes

| Failure | Response |
|---|---|
| Traces differ | CI fails with the decoded first difference and the seed |
| Lean executable crashes | CI fails; it is never treated as agreement |
| Both sides have the same bug | Parity cannot see it; conformance vectors are the independent check |

## Alternatives Considered

- **Compare only final results.** Cheap. Rejected: FR8 asks for instruction-level traces, and cancelling errors would pass.
- **Hash the full state at each step.** Its meaning is obvious. Rejected: cost is proportional to memory size at every step, and a hash does not say what differs.
- **An override label for mixed changes.** Practical. Rejected: the lock matters most when someone is in a hurry.
- **Use an established fuzzer's module generator.** Rejected as the main source: its output uses features outside the profile, and it would add a Rust toolchain. It may be used by hand to widen coverage.

## Drawbacks

- Semantic changes take two reviews.
- Nightly fuzzing depends on the speed of the Lean model.
- 64 bytes per step limits trace length; one million steps give 64 MB.

## Migration / Rollout

The format and the Lean emitter are part of M1. The Blood emitter, the generator and the gate arrive with M2. The path gate is active from the first commit that contains `spec/`.

## Testing Strategy

- Mutation check: 20 planted interpreter bugs, such as an off-by-one bound or a signed comparison swapped for unsigned, must each be caught within the per-pull-request budget.
- Codec round trip in both languages against one shared fixture.
- Path-gate tests with a spec-only, an implementation-only and a mixed change.
- The generator is deterministic: one seed gives identical bytes on native and Wasm targets.

## Open Questions

None.

## References

- PRD FR8; section 6, spec-to-implementation drift
- [RFC-0011](RFC-0011-lean-specification.md)
- [07-testing-strategy](../spec/07-testing-strategy.md#parity)
