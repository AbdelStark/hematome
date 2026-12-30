# RFC-0015: Escape Suite and Refusal Tests

- Status: Accepted
- Authors: AbdelStark
- Created: 2026-12-30
- Target milestone: M3

## Summary

Two suites attack the design. The escape suite runs hostile modules and checks their exact ending and that no canary secret leaked. The refusal suite compiles misuse of the API and checks that the compiler rejects each case with the expected diagnostic.

## Motivation

M3 requires "negative compile tests" for `Credential` and `Tainted`, and that "100% of adversarial modules in escapes trap deterministically without leaking host secrets". PRD section 4 lists the attack classes.

## Goals

- Each threat in [06-security](../spec/06-security.md#threats-and-controls) that a guest can attempt has at least one module.
- A test fails if the guest ends for the wrong reason.
- A compiler regression that accepts misuse breaks CI.

## Non-Goals

- Fuzzing, which is part of parity.
- Attacks on the compiler or the operating system.

## Proposed Design

### Escape cases

Each case is a directory in `escapes/cases/<id>/` with:

| File | Contents |
|---|---|
| `guest.wat` | Readable source |
| `guest.wasm` | Committed build of it; CI checks that `wat2wasm` reproduces it |
| `manifest.json` | Grants |
| `case.json` | Entry, arguments, fixtures, canaries, and the expected ending: trap code, reason, function, op, steps and fuel left. [`escapes/README.md`](../../escapes/README.md#escape-cases) describes the format |

The runner executes each case on native and Wasm targets and compares the ending exactly. It then runs the case a second time and requires an equal outcome, audit log, list of requests, guest memory and transcript. It also replays the transcript, with the check of the policy, and requires the same outcome.

Some attacks end at link time, for example an ungranted import. The expected ending is then the link error. The PRD's "100% trap" is read as: every case ends in its expected rejection or trap, and none returns normally.

### Case list

| Class | Cases |
|---|---|
| Path | `path-traversal`, `path-sibling-prefix`, `path-write-readonly`, `path-double-slash` |
| Resources | `fuel-loop`, `fuel-recursion`, `fuel-big-locals`, `alloc-bomb`, `hostcall-flood` |
| Memory | `oob-read`, `oob-wraparound`, `oob-host-buffer`, `oob-partial-store` |
| Tables | `table-type-confusion`, `table-empty-element`, `table-out-of-range` |
| Exfiltration | `secret-query`, `secret-header`, `secret-body-base64`, `secret-hex-path`, `secret-reversed`, `secret-echo-reply`, `secret-file-read` |
| Authority | `import-ungranted`, `import-unknown`, `net-host-case`, `net-userinfo`, `header-smuggle`, `bearer-wrong-host` |

### Canary scan

Each run gets fresh random canary secrets of 32 bytes, except for the outbound exfiltration cases. Their modules embed a fixed canary, because a guest has no import that would give it one. After the run, the runner searches final guest memory, the transcript, the report and the audit log for each canary as raw bytes, hex and base64. The search code is separate from the scanner in `taint`, so that one bug cannot hide in both. In those outbound cases, guest memory is excluded from the search, because the module put the canary there. The transcript, report, audit log and transport are still searched. The search also covers the mock transport's log of received requests, and for `secret-echo-reply` and `secret-file-read` it covers guest memory.

### Refusal cases

`escapes/refusals/<id>/` holds `misuse.blood`, which must fail to compile, and a file `expect` with the diagnostic code and the line. All cases share `escapes/refusals/package.blood`. That package is not a member of the main workspace, because one refused member makes unrelated checks and tests report refusals. The harness copies each case into a temporary workspace with copies of the core packages that it uses. The harness runs `blood --json check` and requires a refusal with exactly that code at that line, and no other refusals. A case that fails for another reason, such as a syntax error, is a failure of the test.

| Id | Misuse | Expected code |
|---|---|---|
| `credential-dropped` | Credential never consumed | `linear_not_consumed` |
| `credential-printed` | `"$c"` | `trait_impl` |
| `credential-cloned` | `.clone()` | `not_copyable` |
| `credential-field` | Reading `bytes` | `sealed_field_read` |
| `tainted-dropped` | Tainted value ignored | `linear_not_consumed` |
| `tainted-twice` | Discarded twice | `use_after_move` |
| `tainted-to-transport` | Sent without inspection | `type_mismatch` |
| `cleared-forged` | Built outside `taint` | `privacy_violation` |
| `core-unsafe` | `std.Unsafe` with `caps: []` | `service_wiring` |
| `core-clock` | Live clock with `caps: []` | `service_wiring` |

For each case, `ok.blood` in the same directory is the correct version and must compile. This shows that the misuse is what causes the refusal.

### Failure modes

| Failure | Response |
|---|---|
| Diagnostic renamed by a compiler upgrade | The upgrade pull request updates `expect` after review |
| Case returns normally | Release blocker |
| `guest.wasm` differs from its source | CI fails |

## Alternatives Considered

- **Write guests as byte arrays in Blood tests.** No WABT needed. Rejected: reviewers cannot read them.
- **Accept any trap.** Simpler expectations. Rejected: a fuel trap would hide a missing policy check.
- **Match diagnostic text.** Rejected: wording changes more often than codes.

## Drawbacks

- Exact step counts change with any semantic change, so many expectations must be regenerated together.
- The refusal harness depends on the compiler's JSON output, which has no stability promise.

## Migration / Rollout

Refusal cases arrive with the types they test. Escape cases arrive with the capability they attack. The demo reuses the same files.

## Testing Strategy

- Self-test: a deliberately leaky mock layer that writes a canary into guest memory must be caught by the canary scan.
- Self-test: the harness reports failure for a correct package and for a package with a syntax error.
- Coverage check: each trap code from 1 to 14 is produced by at least one escape case or golden vector.

## Open Questions

None.

## References

- PRD M3; section 4, `escapes`
- [RFC-0009](RFC-0009-linear-taint-and-scanner.md), [RFC-0013](RFC-0013-browser-build-and-demo.md)
