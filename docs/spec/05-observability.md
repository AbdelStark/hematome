# 05. Observability

hematome emits four artifacts. Each has one purpose.

| Artifact | Purpose | Produced by | Sensitivity |
|---|---|---|---|
| Transcript | Replay and audit of host calls | `Program.invoke_recorded` | High: contains host replies verbatim |
| Step trace | Parity with the Lean model, and the inspector of the demo page | `vm` trace hook, `spec/` | Test modules and demo runs only |
| Run report | Summary for people and scripts | CLI, `web` | Low: redacted |
| Audit log | Policy decisions during a run | Audit sink | Low: redacted |

## Run report

`hematome run --json` prints one object with schema `hematome.report/1`:

```json
{
  "schema": "hematome.report/1",
  "module_sha256": "<64 hex>",
  "manifest_sha256": "<64 hex>",
  "ending": {"kind": "trapped", "code": 8, "name": "OutOfFuel", "site": {"func": 0, "op": 3, "byte_offset": 41}},
  "steps": 5000000,
  "fuel": {"limit": 5000000, "left": 0},
  "memory": {"pages": 1, "sha256": "<64 hex>"},
  "host_calls": {"total": 0, "allowed": 0, "denied": 0},
  "transcript_sha256": null
}
```

64-bit integers are JSON numbers when their absolute value is at most 2^53 - 1 and decimal strings otherwise. The file `cli/report.schema.json` is the JSON Schema of the format.

- When the guest returns, `ending` is `{"kind": "returned", "values": [{"type": "i64", "value": 42}]}`. Values have a sign.
- `manifest_sha256` is the hash of the [canonical form](../rfcs/RFC-0006-capability-manifest-and-policy.md), so it does not depend on the layout of the file.
- `host_calls.denied` counts the calls that the policy or the scanner refused. A denied write counts once. `allowed` is the rest, including calls that failed for another reason.
- `transcript_sha256` is null unless there is a file with the transcript.
- `hematome replay --json` prints the same report. If the replay diverged, `ending` is `{"kind": "diverged", "record": 1, "field": "Ending"}`. `record` is the index of the first record that did not match, or the number of records if all of them did.

A module or manifest that is rejected, and a command that is wrong, give no report. The exit code and standard error tell the reason.

## Audit log

The audit sink is a service, so an embedder can route it.

```blood
namespace hematome.taint

pub struct AuditEvent { pub call: u64, pub capability: u8, pub reason: u16, pub request_len: u64 }
pub service Audit default Audit.Discard { fn record(event: AuditEvent) -> (); }
```

`capability` is 1 for `Net`, 2 for `Fs`, 3 for `Clock` and 4 for `Secret`, as in the hundreds of the [reason codes](03-data-model.md#verdicts). `request_len` is the length of the discarded data. A denied `fs_write` gives two events with the same `call`, one for the path and one for the data. A request that does not follow its encoding gets an event with reason 0, as in the transcript, because no policy decided about it.

An event has no free text. The type therefore cannot carry guest or secret bytes.

## Counters

`Outcome` exposes steps, fuel, pages and host calls. v0.1 exports no metrics endpoint, because the library does not own a process. Embedders can feed `Outcome` to their own metrics system.

## Step trace

Tracing is a compile-time variant of the interpreter loop, not a runtime flag, so the untraced loop pays nothing. The format is defined in [RFC-0012](../rfcs/RFC-0012-differential-parity-and-spec-lock.md#step-trace-format).

## Redaction rules

| Data | Transcript | Audit log | Run report | Error text |
|---|---|---|---|---|
| Allowed request | SHA-256 and length | Length | no | no |
| Denied request | SHA-256, length, reason | Length, reason | Count | no |
| Scanner-blocked request | Length and reason only | Length, reason | Count | no |
| Host reply | Verbatim | no | no | no |
| Blocked reply | Length and reason only | Length, reason | Count | no |
| Credential bytes | never | never | never | never |
| Credential digest | never | never | never | never |
| Secret name | In the embedded manifest | no | no | no |

A scanner-blocked request gets no digest, because a digest of data that contains a guessable secret can be searched offline. A credential digest is excluded for the same reason.

The transcript stores replies verbatim because replay needs them. Treat a transcript as being as sensitive as the data the guest was allowed to read. The CLI creates transcript files with mode `0600`, and `inspect` prints the replies only with `--show-replies`.
