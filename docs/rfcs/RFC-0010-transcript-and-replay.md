# RFC-0010: Transcript and Replay

- Status: Accepted
- Authors: AbdelStark
- Created: 2026-12-30
- Target milestone: M4

## Summary

A transcript is a canonical binary file that holds a run's inputs, each host reply and the ending. Replay runs the same module against layers that answer from the file. It needs no host service, and it stops at the first difference.

## Motivation

FR5 requires that a run with "the same initial inputs, fuel limit, and recorded trace transcript must produce identical guest memory hashes, return values, and trap codes across native and browser targets". The PRD also asks for fault injection through bloodline and for a benchmark of transcript size.

## Goals

- Replay reproduces the `Outcome` exactly, on any supported target.
- A mismatch is reported at the first differing request.
- A file has one valid encoding (INV-TRC-2).

## Non-Goals

- Recording guest instructions. The step trace does that.
- Proof of authenticity. See [06-security](../spec/06-security.md#residual-exposure).
- Replaying against a different module version.

## Proposed Design

### Format, version 1

Integers are little-endian. `bytes` means a `u32` length and then the data.

```
Header
  magic            "HMTR"
  version          u16 = 1
  cost_table       u16 = 1
  module_sha256    32 bytes
  manifest_sha256  32 bytes
  manifest         bytes          canonical form
  limits           fuel u64, pages u32, depth u32, slots u32, host_calls u32, transcript u64
  entry            bytes
  arg_count        u16, then { type u8 (0x7F or 0x7E), bits u64 }*

Record, repeated
  tag              u8 = 1
  import           u8             row number in the RFC-0005 function table, from 0
  reason           u16            0 when allowed
  fuel_before      u64            register before the call was charged
  request_len      u32
  request_sha256   32 bytes       zeros when reason is LeakOutbound
  result           i64
  reply            bytes          empty unless reason is 0

Footer
  tag              u8 = 2
  record_count     u64
  ending           u8             0 returned, 1 trapped
  returned: count u8, then { type u8, bits u64 }*
  trapped:  code u16, func u32, op u32, byte_offset u32
  steps            u64
  fuel_left        u64
  memory_pages     u32
  memory_sha256    32 bytes
  checksum         32 bytes       SHA-256 of everything before it
```

A record has 60 bytes plus the reply data. A thousand calls with 64-byte replies need 124,000 bytes plus header and footer, within the P5 budget.

When a call ends in a trap, `result` is 0 and the footer holds the trap. Whether a denial traps follows from `on_denied` in the embedded manifest; leaks always trap.

`fuel_remaining` is not recorded, because its value is computed. `clock_now` is recorded with its value in `result`.

The request digest covers the import number as one byte, each argument as a `u64`, and the bytes of the input buffers. The arguments contain the lengths of the buffers. `request_len` is the sum of these lengths, at most 2^32 - 1.

Arguments that no request can have, such as a negative offset, are recorded like a request that does not follow its encoding: reason 0, result `INVALID` and no reply.

### Canonical form

```blood
pub struct Transcript { .. }        // the fields of the format, with the manifest parsed
pub struct Record { .. }
pub enum RecordedEnding {
    Returned { values: Vec<hematome.vm.Value> }
    Trapped { code: hematome.vm.Trap, site: hematome.vm.Site }
}
pub struct TranscriptError { pub at: u64, pub problem: TranscriptProblem }

pub fn Transcript.encode(t: Transcript) -> Vec<u8>
pub fn Transcript.decode(bytes: [u8]) -> Transcript fails { TranscriptError }
```

The decoder checks each length against the remaining input before it copies anything. It looks at the magic, the version and the checksum first, and then rejects:

| Problem | Cause |
|---|---|
| `Truncated` | The file ends too early, or a length is greater than the rest |
| `BadManifest` | The manifest is not valid, not in canonical form, or does not have the digest of the header |
| `BadTag` | A tag that is not 1 or 2 |
| `BadValue` | An entry that is not UTF-8, an unknown value type, an `i32` with more than 32 bits, an import above 7, or an unknown reason, ending or trap code |
| `NotRedacted` | A nonzero digest on a `LeakOutbound` record, or a reply on a denied record |
| `RecordCount` | `record_count` is not the number of records |
| `TrailingData` | Bytes after the footer |

The other three problems are `BadMagic`, `BadVersion` and `Checksum`. The decoder accepts any `cost_table`, so that the replay can report an old one.

### Recorder

```blood
namespace hematome.trace

pub struct HostCall { pub import: u8, pub fuel_before: u64, pub args: [u64], pub first: [u8], pub second: [u8] }

pub service Recorder {
    fn reserve(max_reply: u32) -> bool;
    fn record(call: HostCall, reason: hematome.cap.Reason, result: i64, reply: [u8]) -> ();
}
pub layer Recorder.Off: Recorder { .. }
pub layer Recorder.Memory(limit: u64, records: view std.sync.Mutex<Vec<Record>>): Recorder { .. }
```

The layer in `sandbox` that turns imports into calls of the capability services also calls the recorder. It is the only place that knows the import, the fuel, the arguments, the reason and the result of a call. `Program.invoke_recorded` provides `Recorder.Memory` and returns a `Transcript`, and `Program.invoke` provides `Recorder.Off`.

`record` runs after the reply was scanned and before the guest gets it. The reason is then known, so a request that the scanner blocked is never hashed.

Records are kept in memory and written at the end, so a crash cannot leave a partial file that looks valid. `max_transcript_bytes` bounds the whole file, unless the header and the footer alone are longer. Before a call has an effect, `reserve` checks that its record would fit with a reply as long as the buffer of the guest. If not, the run ends with trap 14. An effect without a record is thus impossible, and a replay finds the same end. The limit has no influence on a run that is not recorded.

### Replay

```blood
namespace hematome.sandbox

pub enum ReplayError {
    Transcript { error: hematome.trace.TranscriptError }
    ModuleMismatch
    CostTable { version: u16 }
    Load { error: LoadError }
    Invoke { error: InvokeError }
}
pub fn replay(module: [u8], transcript: [u8], check_policy: bool) -> Outcome fails { ReplayError }
```

The signature has no `needs` row, so replay cannot touch the host (INV-TRC-1). It lives in `sandbox`, which can see both `trace` and the machine.

1. Decode the transcript and compare the module hash and cost-table version.
2. Link using the embedded manifest.
3. For each host call, apply the limit of the transcript as the recorder did. Then take the next record and compare the import, `fuel_before`, request length and digest. The digest of a `LeakOutbound` record is always zero, so only the length counts.
4. Return the recorded result and reply, or raise the trap that follows from the reason and `on_denied`. A reply that is longer than the buffer of the guest, or a result that does not follow from the reason, is a difference.
5. At the end, compare the number of records and the full footer.

A difference gives `Ending.Diverged` with the record index and a `hematome.trace.Field`. A difference in the footer has the number of records as its index. Replay uses recorded verdicts and does not evaluate policy, because the scanner's verdict depends on secrets that are absent. With `check_policy`, replay also evaluates `check_net` and `check_fs` with the embedded manifest. A verdict that changed is a difference in the field `Verdict`. The reasons of secrets, clocks, symbolic links and the scanner are not checked.

The host is one more layer for the `HostBus` of the machine, which answers from the records. It is not a layer for each capability service, for the same reasons as the recorder.

The transcript has its own manifest and limits. Whoever wrote it decides how much memory and time a replay takes, so replay a file from someone else in a process with limits of its own.

### Fault injection

```blood
pub enum Fault { None, Timeout, Unreachable, Io, Truncate { keep: u32 } }
pub service FaultPlan { fn next(call: u64, import: u8) -> Fault; }
pub layer FaultPlan.Seeded(seed: u64, per_mille: u32): FaultPlan { .. }
pub layer NetTransport.Faulted: NetTransport needs { NetTransport, FaultPlan } { .. }
pub layer FsStore.Faulted: FsStore needs { FsStore, FaultPlan } { .. }
```

Faults are injected below the policy, so a faulted run records like any other and replays without the plan.

- The services do not know the number of a host call. `call` therefore counts the calls that one layer gets, from 0. `import` is the number that a record has.
- A call that fails does not get to the layer below, so it has no effect there. `Truncate` applies to file reads only, and a read then gives at most `keep` bytes. Files have no timeouts, so `Timeout` and `Unreachable` are `Io` for a file.
- The seeded plan uses SplitMix64. With `word(seed, k)` for output `k` of the generator, the fault comes from `w = word(word(seed, import), call)`. There is one if `w % 1000 < per_mille`. `w / 1000` then chooses the kind.

The bloodline integration is a `FaultPlan` layer in `bridge`. hematome owns the interface because bloodline's effects describe messages and disks between simulated nodes, not HTTP requests.

### Failure modes

| Failure | Response |
|---|---|
| Module hash differs | `ReplayError.ModuleMismatch`; nothing runs |
| Another cost table | `ReplayError.CostTable` |
| Guest makes more calls than recorded | Diverged, field `RecordCount` |
| Guest makes fewer calls | Diverged at the footer |
| No room for the record of the next call | Trap 14 before the call has an effect, recorded as the ending |

## Alternatives Considered

- **JSON lines.** Readable. Rejected as the stored form: canonicalization is harder, and binary replies grow. `hematome inspect --json` prints JSON for readers.
- **Store full requests.** Better for debugging. Rejected: requests can hold sensitive guest data, and the replayed guest regenerates them anyway.
- **Hash chain per record.** It would locate corruption. Rejected: the checksum detects it, and digests locate semantic differences.
- **A `Recorded` layer over each capability service.** The first version of this RFC. Rejected: the services know neither the import nor the fuel, a caller could forget one of the four layers, and a replay would need four more.
- **Compiler-derived serialization.** Rejected because the layout would follow a pre-alpha compiler ([03-data-model](../spec/03-data-model.md#binary-formats)).

## Drawbacks

- Replies are stored in clear text, so transcripts are sensitive files.
- A crash of the host process loses the transcript.

## Migration / Rollout

Version 1 is written from the first M4 build. Readers dispatch on the version.

## Testing Strategy

- Property: `encode(decode(x)) == x` for every accepted input, and `decode(encode(t)) == t`.
- Flipping any single byte of a valid file is rejected, for all positions of a small file.
- Record on native and replay on Wasm, and the reverse, for every escape module and every example. Compare the outcomes as bytes.
- A guest that reads the clock and sends it diverges at the right record when one recorded clock value is edited and the checksum recomputed.
- 1,000 seeded fault runs replay without the plan.
- Size check: 1,000 calls with 64-byte replies use at most 160,000 bytes.

## Open Questions

- **OPEN QUESTION (owner: AbdelStark, resolve before the M4 bloodline issue starts):** how bloodline exposes its schedule to a foreign fault plan. `FaultPlan.Seeded` covers the M4 exit criterion's behavior until then.

## References

- PRD FR5; section 2, `trace`
- [RFC-0005](RFC-0005-guest-abi.md), [RFC-0009](RFC-0009-linear-taint-and-scanner.md)
