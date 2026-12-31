# RFC-0001: Effect Boundary and Package Structure

- Status: Accepted
- Authors: AbdelStark
- Created: 2026-12-30
- Target milestone: M1

## Summary

Each capability in the PRD is a Blood service, and each handler is a Blood layer. Core packages declare an empty capability list and no foreign-function entry, so the compiler enforces purity. Operating-system access and Wasm exports live in separate adapter packages.

## Motivation

PRD section 2 maps every guest host call to "a typed Blood algebraic effect", and FR6 forbids `std.Unsafe` and C bindings in the validator, interpreter, policy engine, taint tracker and replayer. The PRD writes effects as `/ {Net}`. Blood 0.0.27 has no such syntax: it has `service`, `layer`, `provide` and `needs`. The mapping needs one definition so that every package uses it the same way.

Scenario: a contributor adds a debug line to the policy engine that reads the clock. The build must fail, not the review.

## Goals

- A core package cannot obtain a host service, foreign symbol or unsafe operation by itself.
- The services a function may use are visible in its signature.
- A run's behavior is selected by layers, without flags inside the core.

## Non-Goals

- Limiting what the embedder's own code can do.
- Sandboxing hematome itself at the OS level.

## Proposed Design

### Mapping

| PRD term | Blood construct | Location |
|---|---|---|
| Effect `Net`, `Fs`, `Clock`, `Secret`, `Fuel` | `pub service` of the same name | `cap/` |
| Handler | `pub layer Service.Name` | `cap/`, `trace/`, `host/` |
| Effect row `/ {Net}` | `needs { hematome.cap.Net }` | signatures |
| Pure function | No `needs` row | signatures |
| Typed effect error | `fails { E }` | signatures |

### Two tiers of service

A guest-facing service accepts uninspected data. A host-facing service accepts only inspected data.

```blood
namespace hematome.cap

pub service Net {
    fn send(call: u64, move request: hematome.taint.Tainted, max_reply: u32) -> Vec<u8> fails { CapError };
}

pub service NetTransport {
    fn send(move request: hematome.taint.Cleared, max_reply: u32) -> Vec<u8> fails { CapError };
}

pub layer Net.Policed(manifest: view Manifest): Net needs { NetTransport, hematome.taint.Vault, hematome.taint.Audit } { .. }
```

The other pairs work in the same way:

| Guest-facing | Operations | Host-facing |
|---|---|---|
| `Fs` | `read`, `write`, `stat`, `list`, each with a `Tainted` path; `write` also has `Tainted` data | `FsStore` ([RFC-0007](RFC-0007-virtual-filesystem.md#store-service)) |
| `Clock` | `now(call: u64) -> u64` | `ClockSource`, with `now() -> u64` |
| `Secret` | `open` with a `Tainted` name, which returns the handle, and `sign` with a `Tainted` message | `Signer` ([RFC-0008](RFC-0008-secrets-and-signing.md#signer)) |

`cap/guest.blood` and `cap/store.blood` have the full signatures. `call` is the number of the host call in the run. Each guest-facing operation takes it, because an audit event contains it and a layer cannot count the calls of other services.

`CapError` is either `Denied` with a `Reason`, or one of the other guest error codes of [section 03](../spec/03-data-model.md#guest-error-codes). The guest-facing service returns the reason, and its caller decides about the effect of the denial.

The policed layer is the only bridge between the tiers. Two services are needed because a wrapping layer must keep the operation signature of the service it wraps, while the bridge changes the argument type.

### Package manifests

Every core package has this shape:

```blood
Package { name: "hematome.vm", deps: [Dep { name: "hematome.wasm" }], caps: [] }
```

There is no `ffi` field. The compiler then refuses `provide { std.Unsafe }` and `provide { std.sys.Clock.Live }` with `service_wiring`. Foreign symbols are refused where they take effect: `blood check` rejects any call through an `extern service`, and `blood build` rejects a package that names a C symbol in an `extern service` or `@export` without declaring it. A declaration that nothing uses passes `blood check`. Outside the core, the `ffi` field appears in `host` and `cli` (for `std.os.Libc`), in `web` (for exports named `hm_*`), in `site/demo` (`hmsite_*`), and in `parity` and `escapes` (`hmtest_*`, which only their tests of the Wasm target use).

### The hole that `caps` leaves

`caps` does not restrict a service passed in by a caller. A core function that declared `needs { std.sys.Fs }` would compile. `std.perf` leaves a second hole: `std.perf.now_ns()` and `std.perf.thread_id()` read ambient state and need no service at all.

The `core-purity` gate therefore checks source text as well. Core non-test files contain no `std.sys`, `std.os`, `std.ffi`, `std.perf` or `std.Unsafe` path, no `extern service` or `@export`, and no `f16`, `f32` or `f64`. Core manifests contain `caps: []` and no `ffi`. The gate ignores comments, reads code inside string interpolation, and joins paths that are split by whitespace, because the compiler accepts `std . sys`. The script is `tools/core-purity.mjs`.

### Failure modes

| Failure | Response |
|---|---|
| Core code uses a host service | Compiler refusal, or gate failure if passed through `needs` |
| Two layers provide one service | Compiler refusal `ambiguous_provider` |
| A layer's dependency is missing | Compiler refusal `missing_provider` |

### Evidence

A prototype on Blood 0.0.27 confirmed that: a package with `caps: []` is refused `std.Unsafe` and the live clock; a wrapping recorder layer observes calls made through a base layer; a layer can own mutable state through `std.sync.Mutex`; a service operation can take a linear value by `move`; and the `Tainted` to `Cleared` bridge compiles and rejects bypasses.

## Alternatives Considered

- **One struct of closures per capability.** This is the conventional host design. Rejected: Blood cannot store capturing closures, and the type would not name the captured authority.
- **A single `Host` service with an operation enum.** It gives the interpreter one call target. Rejected at the embedding boundary, because a program could no longer state that it needs `Clock` but not `Net`. The interpreter does use a private single-method service internally ([RFC-0003](RFC-0003-interpreter-and-trap-model.md#host-calls)).
- **Everything in one package.** Rejected: capability lists and `ffi` apply per package, so the exports would grant FFI to the interpreter.

## Drawbacks

- Fifteen directories is a lot of structure for a small codebase.
- The text gate duplicates part of what the compiler checks. It also reports a forbidden name inside a plain string.
- Service syntax may change before Blood 1.0.

## Migration / Rollout

Greenfield. The workspace, manifests and purity gate land before any implementation so that no violation is ever grandfathered.

## Testing Strategy

- Refusal cases: provide `std.Unsafe` in a core-shaped package; provide the live clock; pass `Tainted` to `NetTransport`.
- A test that wires `NetTransport.Mock`, `Net.Policed` and `Recorder.Memory` and asserts that a denied request never reaches the mock and still appears in the record.
- A self-test for the purity gate: a fixture file with each forbidden token must fail it.

## Open Questions

None.

## References

- PRD sections 2 and 3 (FR1, FR6)
- [01-architecture](../spec/01-architecture.md)
- [RFC-0009](RFC-0009-linear-taint-and-scanner.md)
