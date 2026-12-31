# RFC-0009: Linear Taint Tracking and Scanner

- Status: Accepted
- Authors: AbdelStark
- Created: 2026-12-30
- Target milestone: M3

## Summary

Three linear types carry sensitive bytes: `Credential`, `Tainted` and `Cleared`. One function turns `Tainted` into `Cleared`, after comparing the data with every credential in the vault under common encodings. The same comparison runs on replies before the guest sees them.

## Motivation

PRD section 2 requires types that cannot be "logged verbatim, serialized into unapproved URLs/headers, or dropped without passing through an explicit redaction/audit sink". M3 requires that unconsumed values fail to compile. Section 6 names base64, hex and reversed strings as encodings to normalize.

## Goals

- Sending uninspected guest data to a transport is a compile error.
- Losing track of guest data or a credential is a compile error.
- A credential in a common encoding is found in either direction.

## Non-Goals

- Detecting arbitrary encodings, encryption, or a secret split across requests.
- Information-flow tracking inside the guest.

## Proposed Design

### Types

```blood
namespace hematome.taint

pub linear struct Credential { priv bytes: Vec<u8> }
pub linear struct Tainted { priv bytes: Vec<u8> }
pub linear struct Cleared { priv bytes: Vec<u8> }

pub fn Tainted.from_guest(move bytes: Vec<u8>) -> Tainted
pub fn Tainted.peek_uninspected(t: Tainted) -> [u8] from { t }
pub fn Tainted.discard(move t: Tainted, event: AuditEvent) -> () needs { Audit }
pub fn Cleared.view(c: Cleared) -> [u8] from { c }
pub fn Cleared.finish(move c: Cleared) -> ()
pub fn Credential.from_bytes(move bytes: Vec<u8>) -> Credential
pub fn Credential.scrub(move c: Credential) -> ()

pub fn inspect(move t: Tainted, event: AuditEvent) -> Cleared needs { Vault, Audit } fails { Leak }
```

| Misuse | Diagnostic on Blood 0.0.27 |
|---|---|
| Drop a `Credential` or `Tainted` | `linear_not_consumed` |
| Use one twice | `use_after_move` |
| Build a `Cleared` outside `taint` | `privacy_violation` |
| Read a private field | `sealed_field_read` |
| Interpolate into a string | `trait_impl` (no `Show`) |
| Clone | `not_copyable` |
| Pass `Tainted` to a transport | `type_mismatch` |

A prototype produced each of these diagnostics.

`peek_uninspected` lets the policy parse a request before it is cleared. Its name marks each use, and the purity gate limits callers to `cap`.

`discard` is the only way to end a `Tainted` value other than inspection, and it needs the audit service. `inspect` calls it when it fails. The caller passes the event for that case, because only the caller knows the capability and whether the data is a request (`LeakOutbound`) or a reply (`LeakInbound`).

### Scanner

For each credential `s`, `SecretSet.add` precomputes needles. They are as secret as `s`, and are overwritten with it:

1. `s` itself and `s` reversed.
2. Lowercase hex of `s` and of reversed `s`.
3. Base64 of `s` for each of the three byte alignments, with the characters that depend on neighboring bytes removed. Standard and URL-safe alphabets are unified by mapping `-` to `+` and `_` to `/`. The same is done for reversed `s`.

The data is searched in these views:

| View | Transformation | Needles |
|---|---|---|
| V0 | none | 1 |
| V1 | percent-decoded, repeated until stable, at most 3 times; `+` also tried as space. Each round is a view of its own, because `s` can contain a percent sign | 1 |
| V1b | V0 and V1 without the escapes of a JSON string that stand for ASCII, once and twice, for a JSON text in another | 1, 2 and 3 |
| V2 | V0 and V1 lowercased, with ASCII whitespace, `:`, `-`, `%` and `\x` removed | 2 |
| V3 | V0 and V1 with `-` and `_` mapped, and ASCII whitespace removed | 3 |

A match in any view is a leak. An 8-byte secret yields base64 cores of at least 10 characters, so accidental matches in random data are improbable.

Search cost is linear in the data size for each needle. Data size is bounded by the policy, a name for `secret_open` above 255 bytes is `INVALID` before the search, and the number of credentials per manifest is limited to 16.

### What is scanned

- Outbound: the full encoded request before bearer attachment, which includes URL, headers and body. For `Fs`, the path and the written data. For `secret_sign`, the message.
- Inbound: every reply before it is recorded or copied to the guest. A server that echoes the attached credential is the main case. A compressed reply is refused, see [RFC-0006](RFC-0006-capability-manifest-and-policy.md#host-side-network-checks).

A match raises trap 13 in all modes ([04-error-model](../spec/04-error-model.md#denial-modes)).

### Limits of the claim

The primary control is that the guest never receives a secret. The scanner is a second layer for mistakes, such as a mounted file that contains a credential or a secret that leaked to the guest author earlier. A guest that already holds a secret can defeat it with any encoding outside the list. Documentation must state both sentences wherever it describes the scanner.

The scanner also releases one bit about granted secrets per run, because its verdict depends on them. When `Secret` is not granted, the vault is empty and there is no such dependence.

### Failure modes

| Failure | Response |
|---|---|
| Percent decoding finds a malformed escape | The view keeps the bytes as they are, and scanning continues |
| Vault poisoned by a defect | Blood trap; the run ends |

## Alternatives Considered

- **A generic `Tainted<T>`.** It would carry parsed requests. Rejected: one byte representation means that one inspection function covers every capability.
- **Taint bits on each guest memory byte.** It would track flows precisely. Rejected: it slows every instruction and complicates the model, for data the guest should not have at all.
- **Entropy-based detection.** Rejected: signatures and compressed data look like secrets, and verdicts would be hard to explain.
- **Runtime-checked wrapper without linearity.** Rejected: the PRD asks for compile-time failure, and forgetting to inspect would become a runtime matter.

## Drawbacks

- A legitimate request that contains a credential string is blocked with no override.
- Linear values make error paths longer to write.
- The ownership checker has known gaps, so the types are strong evidence, not proof.

## Migration / Rollout

Types and refusal tests first, then the scanner, then integration in the policed layers.

## Testing Strategy

- One refusal case per row of the misuse table.
- For random secrets of 8 to 64 bytes at random positions: detection of raw, reversed, hex in both cases, hex with `:` separators, base64 in both alphabets at all three alignments, single and double percent-encoding, and base64 of the reversed form.
- One million random 1 KiB buffers without the secret give no match. This runs every night with a new seed, and `blood test` takes 2,000 buffers.
- A documented negative: an XOR-encoded secret is not detected. The test asserts this so that the limit stays visible.
- An echo server returns the bearer header; the run traps with 13, and the transcript does not contain the credential.

## Open Questions

None.

## References

- PRD section 2, `taint`; section 6, encoded secret exfiltration
- [RFC-0008](RFC-0008-secrets-and-signing.md), [RFC-0015](RFC-0015-escape-suite-and-refusal-tests.md)
