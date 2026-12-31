# 01. Architecture

## Package graph

The repository is one Blood workspace plus one Lean project. Package names are `hematome.<dir>`.

| Directory | Responsibility | Depends on | Blood `caps` | FFI |
|---|---|---|---|---|
| `wasm/` | Binary decoder, validator, pre-resolved code | none | `[]` | no |
| `vm/` | Interpreter, memory, tables, fuel register, traps | `wasm` | `[]` | no |
| `taint/` | `Credential`, `Tainted`, `Cleared`, scanner, vault, audit sink | none | `[]` | no |
| `cap/` | Capability services, manifest, policy, in-memory layers | `taint` | `[]` | no |
| `trace/` | Transcript codec, recorder, fault layers | `vm`, `cap`, `taint` | `[]` | no |
| `sandbox/` | Embedding facade and replay; binds guest imports to `cap` services | all above | `[]` | no |
| `host/` | Live adapters: directory-backed `Fs`, HTTP transport, OS clock | `cap`, `taint`, `http`, `tls`, `sandbox` and `vm` (test) | `[.Fs, .Net, .Clock, .Random, .Process, .Scheduler]` | `std.os.Libc` only |
| `cli/` | `hematome run`, `inspect`, `replay` | `wasm`, `vm`, `taint`, `cap`, `trace`, `sandbox`, `host` | `[.Fs, .Net, .Clock, .Random, .Stdio, .Env, .Process, .Scheduler]` | `std.os.Libc` only |
| `web/` | `@export` surface of `hematome.wasm`, with a host in memory | `wasm`, `vm`, `taint`, `cap`, `trace`, `sandbox` | `[]` | exports only |
| `bridge/` | Optional signer and fault-plan adapters for sibling libraries | `cap`, `trace` | `[]` | no |
| `escapes/` | Adversarial modules and refusal cases, cross-target replay | `vm`, `taint`, `cap`, `trace`, `sandbox` | `[.Fs, .Stdio, .Env, .Random]` | exports only |
| `parity/` | Conformance runner, module generator, trace comparison | `wasm`, `vm`, `sandbox` | `[.Fs, .Stdio, .Env, .Process]` | exports only |
| `examples/` | A program that embeds hematome | `sandbox`, `vm`, `cap`, `taint` | `[.Stdio]` | no |
| `bench/` | Benchmark harness and JSON reporter | `wasm`, `vm`, `cap`, `sandbox`, `bench/unmetered` | `[.Fs, .Stdio, .Env, .Process, .Clock]` | no |
| `bench/unmetered/` | Generated copy of `vm` without charges for fuel, only for `bench` | `wasm` | `[]` | no |
| `spec/` | Lean 4 model, proofs, trace emitter | none | n/a | n/a |
| `site/` | Static site and browser demo | build outputs | n/a | n/a |

`wasm`, `vm`, `taint`, `cap`, `trace` and `sandbox` form the **core**. The core declares `caps: []` and no `ffi` field, so the compiler refuses `std.Unsafe`, foreign symbols and every host service inside it.

`sandbox`, `host`, `web`, `parity`, `bridge` and `examples` are not in the PRD layout. `host` and `web` are separate because `std.os.Libc` calls and `@export` functions require an `ffi` manifest entry, and giving that entry to a core package would void G6.

### Dependency rules

- The graph above is acyclic. `vm` does not know about capabilities; it calls a `HostBus` service that `sandbox` implements.
- No core package depends on a third-party or first-party library package. The core uses only `std`.
- `host` is the only package that performs I/O on behalf of a guest.

A Blood manifest `caps` list limits what a package may provide itself. It does not limit services that a caller passes in. Reviewers must therefore check `needs` rows on public core functions; the only services a core function may need are defined in core packages.

## Run lifecycle

```
bytes ──decode──▶ Module ──validate──▶ Validated ──link(manifest)──▶ Instance ──invoke──▶ Outcome
                                                                       │  ▲
                                                             host call │  │ reply
                                                                       ▼  │
                      HostBus(record) ─▶ Policed(policy, inspect) ─▶ transport or in-memory layer
```

1. **Decode.** `wasm.decode` parses bytes under structural limits.
2. **Validate.** `wasm.validate` type-checks the module and emits flat code with resolved branch targets.
3. **Link.** `sandbox` matches each import with the guest ABI table and the manifest. An unknown, mistyped or ungranted import is a `LoadError.Link`. No guest instruction has run at this point (INV-CAP-1).
4. **Instantiate.** Memory, table and globals are allocated under the run limits. Data and element segments are bounds-checked before any is copied. The start function, if present, runs on the same fuel budget.
5. **Invoke.** The interpreter runs the named export until it returns or traps.
6. **Settle.** The vault scrubs its credentials, the transcript is sealed, and the caller receives an `Outcome`.

The diagram and the list describe the same sequence.

## Host call path

A host import runs these stages in order:

1. The machine charges fuel for the call, using sizes known before the call ([RFC-0004](../rfcs/RFC-0004-fuel-metering.md)). Then it counts the call and bounds-checks each guest pointer range.
2. If the run is recorded, `sandbox` checks that the transcript has room for the call.
3. `sandbox` copies the request into a `Tainted` value and calls the capability service.
4. The `Policed` layer evaluates the manifest policy. If the policy allows the request, the layer inspects it for credential material. The verdict about a denied request thus does not depend on the credentials.
5. On approval, the base layer performs the effect using a `Cleared` value.
6. The reply is scanned for credential bytes, then recorded, then copied into guest memory.

Stages 4 and 5 are Blood layers, wired as `provide { <transport>, Net.Policed }`. The recorder sits outside of them, in the host bus of `sandbox`. It gets the request of the guest and the final reply, or the reason of a denial.

## Trust boundaries

| Boundary | Untrusted side | Enforcement |
|---|---|---|
| B1 module bytes | Module author | Structural limits, full validation |
| B2 guest memory and calls | Running guest | Bounds checks, import table, policy, inspection |
| B3 host replies | Remote servers, files | Size caps, inbound credential scan |
| B4 transcript file | Anyone who can edit it | Checksum, strict decoder, divergence detection |
| B5 share link | Anyone who can send a URL | Closed grammar; scenario ids only |

## Concurrency

One sandbox instance runs on one thread. The core spawns no tasks. Hosts may run many instances in parallel, because an instance shares no mutable state with another. The browser runs one instance per Web Worker.

## Determinism rules for core code

- No floating-point values.
- No iteration over `Map` or `Set`; use sorted vectors when order is observable.
- Fixed-width integers only, with explicit wrapping where Wasm wraps.
- No dependence on allocation addresses, time, environment or thread identity.
