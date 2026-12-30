# 04. Error Model

## Principle

Each failure belongs to exactly one class, and the class determines who must act.

| Class | Example | Representation | Who acts |
|---|---|---|---|
| Rejected module | Bad section length, type mismatch, ungranted import | `fails { LoadError }` | Module author or manifest author |
| Guest trap | Out-of-bounds load, fuel exhaustion | `Outcome.Trapped` | Module author |
| Guest-visible error | File not found, connection timeout | Negative `i64` to the guest | Guest code |
| Embedder misuse | Unknown export, wrong argument count | `fails { InvokeError }` | Embedder |
| Replay divergence | Request differs from the record | `Outcome.Diverged` | Person replaying |
| Defect | Blood trap inside the core | Process or instance dies | hematome maintainers |

## Outcome

```blood
namespace hematome.sandbox

pub enum Ending {
    Returned { values: Vec<hematome.vm.Value> }
    Trapped { code: hematome.vm.Trap, site: hematome.vm.Site }
    Diverged { record: u64, field: hematome.trace.Field }
}

pub struct Outcome {
    pub ending: Ending
    pub steps: u64
    pub fuel_left: u64
    pub memory_pages: u32
    pub memory_sha256: [u8; 32]
    pub host_calls: u64
}
```

```blood
namespace hematome.vm

pub struct Site { pub func: u32, pub op: u32, pub byte_offset: u32 }
```

`Site` identifies the instruction that did not complete. `op` indexes the flat code of `func`; `byte_offset` locates the same instruction in the module file. For a trap inside a host import, `Site` is the `call` instruction. If a function cannot be entered from outside, it is the first instruction of that function. If a segment does not fit, no instruction ran and all three numbers are 0, which is no place of an instruction.

`steps` counts completed steps. The instruction that ended the run is not one of them, also when it is the last return.

## Trap semantics

- A trap ends the invocation. The guest cannot catch it, and the instance is not reusable.
- The trapping instruction has no partial effect on guest memory, globals or tables. A store that is partly out of bounds writes nothing.
- When several causes apply to one instruction, the first in this order wins: `OutOfFuel`, `HostCallLimit`, operand checks in Wasm specification order, resource limits, capability denial.
- `fuel_left` after `OutOfFuel` is the amount that was insufficient, not zero. The instruction was not charged.

## Denial modes

The manifest field `on_denied` selects how a policy denial reaches the guest.

| Mode | Effect | Default |
|---|---|---|
| `trap` | Trap 12, `CapabilityDenied` | yes |
| `errno` | Guest receives `DENIED` (-1) for every reason | no |

A scanner match ignores this field and always raises trap 13. If a match returned an error code, a guest could submit guesses and use the scanner as an oracle for a granted secret. A trap limits each run to one guess (INV-SEC-3).

## Failure modes and responses

| Component | Failure | Response |
|---|---|---|
| Decoder | Truncated, oversized or non-canonical input | `LoadError.Decode` with byte offset; allocation is bounded by the structural limits |
| Validator | Type error | `LoadError.Invalid` with function and offset |
| Validator | Floating-point type or opcode | `LoadError.Decode` with code `UnsupportedFloat` |
| Linker | Unknown, mistyped or ungranted import | `LoadError.Link` with the import index |
| Loader | `max_value_slots` or `max_call_depth` above its maximum, because the machine allocates both stacks first | `LoadError.Limit` |
| Instantiation | Memory minimum above the run limit | `LoadError.Limit` |
| Instantiation | Segment out of bounds | Trap 4 or 5 before any segment is copied |
| Host layer | I/O error | Mapped to a guest error code; details go to the audit log only |
| Host layer | Reply exceeds the cap | `TOO_LARGE`; the partial reply is discarded |
| Vault | Secret shorter than 8 bytes | Registration fails before the run starts |
| Recorder | Size limit reached | Trap 14; the transcript is sealed with that ending |
| Recorder | Caller cannot store the transcript | CLI exits 1 after the run and reports that the transcript was lost |
| Replayer | Corrupt file | Decode error; nothing executes |
| Replayer | Guest asks for something else | `Ending.Diverged` with record index and field |
| Browser worker | Blood trap or worker crash | The page reports a defect. The next run has a new instance, and a new worker if the old one crashed |

## Error text

Error messages state the code, the location and the rule. They never include request bodies, header values, file contents or secret names. [05-observability](05-observability.md#redaction-rules) defines what may be printed.
