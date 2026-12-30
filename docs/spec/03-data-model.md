# 03. Data Model

This document owns every number and code shared between components. Other documents reference these tables and do not restate values.

## Run limits

```blood
namespace hematome.vm
@derive(Copy, Eq, Show)
pub struct Limits {
    pub fuel: u64
    pub max_memory_pages: u32 = 256
    pub max_call_depth: u32 = 1024
    pub max_value_slots: u32 = 65536
    pub max_host_calls: u32 = 10000
    pub max_transcript_bytes: u64 = 67108864
}
```

`fuel` has no default in the library. The CLI default is 100,000,000. The browser demo uses 5,000,000 fuel and 64 pages. One page is 65,536 bytes.

## Structural limits

The decoder enforces these before allocating proportional memory. They are fixed in v0.1.

| Item | Limit | Item | Limit |
|---|---|---|---|
| Module size | 8 MiB | Function body | 1 MiB |
| Types | 65,536 | Declared locals per function | 8,192 |
| Functions | 65,536 | Block nesting | 1,024 |
| Imports | 1,024 | `br_table` targets | 65,536 |
| Exports | 65,536 | Table elements | 65,536 |
| Globals | 4,096 | Data or element segments | 65,536 |
| Parameters per type | 1,000 | Name length | 4,096 bytes |

The conformance profile must pass under these limits. If a retained vector needs a larger value, this table changes, not the vector.

## Values

```blood
pub enum Value { I32 { bits: u32 }, I64 { bits: u64 } }
```

The interpreter stores each value in one `u64` slot. An `i32` slot holds the zero-extended bits; its upper 32 bits are always zero, and step traces depend on that.

## Trap codes

Codes are stable across releases and appear in transcripts, step traces and the CLI report.

| Code | Name | Cause |
|---|---|---|
| 1 | `Unreachable` | `unreachable` executed |
| 2 | `IntegerDivideByZero` | Division or remainder by zero |
| 3 | `IntegerOverflow` | Signed `MIN / -1` |
| 4 | `MemoryOutOfBounds` | Load, store or host-call buffer outside memory |
| 5 | `TableOutOfBounds` | `call_indirect` index outside the table |
| 6 | `UninitializedElement` | `call_indirect` on an empty element |
| 7 | `IndirectCallTypeMismatch` | `call_indirect` signature differs |
| 8 | `OutOfFuel` | Remaining fuel is less than the instruction's cost |
| 9 | `CallDepthExceeded` | Frames exceed `max_call_depth` |
| 10 | `ValueStackExceeded` | Slots exceed `max_value_slots` |
| 11 | `MemoryLimitExceeded` | Growth beyond `max_memory_pages` |
| 12 | `CapabilityDenied` | Policy refused a host call in trap mode |
| 13 | `ExfiltrationBlocked` | Credential material found in a request or reply |
| 14 | `HostCallLimit` | `max_host_calls` or `max_transcript_bytes` reached |

## Load error codes

`LoadError.Decode` and `LoadError.Invalid` carry these numbers, and the CLI and the model report them. Parity compares the class of an error, which is malformed or invalid, and its code.

A malformed module (`DecodeCode`):

| Code | Name | Cause |
|---|---|---|
| 1 | `UnexpectedEnd` | The input or section ends inside an item |
| 2 | `BadMagic` | The first four bytes are not `\0asm` |
| 3 | `BadVersion` | The version is not 1 |
| 4 | `IntegerTooLong` | LEB128: the last byte that fits the type announces another byte |
| 5 | `IntegerTooLarge` | LEB128: unused bits of the last byte that fits are wrong |
| 6 | `LengthOutOfBounds` | A size or count exceeds the remaining bytes |
| 7 | `UnknownSection` | Section id above 11 |
| 8 | `SectionOrder` | A section is repeated or out of order |
| 9 | `SectionSize` | A section has bytes left over |
| 10 | `MalformedUtf8` | A name is not UTF-8 |
| 11 | `BadType` | A byte that should name a type does not |
| 12 | `BadFlag` | A flag, kind or reserved byte has an undefined value |
| 13 | `CodeCount` | Function and code sections differ in length |
| 14 | `BadBody` | A function body has bytes left over, or an `else` without its `if` |
| 15 | `UnknownOpcode` | Opcode outside WebAssembly 1.0 |
| 16 | `UnsupportedFloat` | Floating-point type or opcode |
| 17 | `Limit` | A structural limit is exceeded |

The offset of an error is that of the item that is wrong. For LEB128 it is the offending byte, and for a length it is the first byte after the length.

A module can be malformed in several ways, and both decoders must report the same one. Decoding stops at the first error in reading order. These rules settle the cases where one item fails several checks:

- The module size is checked before the header.
- A size or count is compared with the remaining bytes first (`LengthOutOfBounds`) and with its structural limit second (`Limit`). For a section, the size is checked before the id.
- The minimum size of a table counts as table elements. It is checked after the whole table type.
- A group of locals is checked against its limit before its type is read.
- `CodeCount` is reported at the count of the code section, or at the end of the module if that section is missing.

An invalid module (`InvalidCode`):

| Code | Name | Code | Name |
|---|---|---|---|
| 1 | `TypeMismatch` | 10 | `Alignment` |
| 2 | `UnknownType` | 11 | `ImmutableGlobal` |
| 3 | `UnknownFunc` | 12 | `ConstantRequired` |
| 4 | `UnknownTable` | 13 | `DuplicateExport` |
| 5 | `UnknownMemory` | 14 | `MultipleTables` |
| 6 | `UnknownGlobal` | 15 | `MultipleMemories` |
| 7 | `UnknownLocal` | 16 | `BoundsOrder` |
| 8 | `UnknownLabel` | 17 | `MemorySize` |
| 9 | `ResultArity` | 18 | `StartType` |

Validation also reports one error only. It checks the module in this order: result arity of all types, imports, types of all functions, tables, memories, the number of tables and then of memories, globals, export indices, duplicate exports, the start function, element segments, function bodies, data segments. Within one item:

- `MemorySize` comes before `BoundsOrder`.
- A segment is checked from left to right: table or memory, offset, functions.
- The immediates of an instruction come before its operands, and operands are checked from the top of the stack down. For a load or store, `UnknownMemory` comes before `Alignment`. For `call_indirect`, `UnknownTable` comes before `UnknownType`. For `br_table`, every label is resolved before their types are compared.

An error in a function body or a constant expression carries the offset of its instruction. Other validation errors carry offset 0.

## Link codes

`LoadError.Link` has the index of the first import that is wrong, and the first rule that it breaks. [RFC-0005](../rfcs/RFC-0005-guest-abi.md#linking) has the rules and the table of functions.

| Code | Name | Cause |
|---|---|---|
| 1 | `UnknownModule` | The module name is not `hematome_v1` |
| 2 | `UnknownImport` | No function of the table has this name |
| 3 | `ImportType` | It is no function, or its type is not the one in the table |
| 4 | `NotGranted` | The manifest does not have the section that grants it |

`LoadError.Limit` has the code 1 if the module starts with more memory than `max_memory_pages`, 2 if `max_value_slots` is above 16,777,216, and 3 if `max_call_depth` is above 1,048,576. The machine allocates both stacks before the first instruction.

## Guest error codes

Host imports return a non-negative result or one of these negative `i64` values.

| Value | Name | Value | Name |
|---|---|---|---|
| -1 | `DENIED` | -6 | `UNREACHABLE` |
| -2 | `INVALID` | -7 | `IO` |
| -3 | `NOT_FOUND` | -8 | `EXISTS` |
| -4 | `TOO_LARGE` | -9 | `NOT_DIR` |
| -5 | `TIMEOUT` | -10 | `IS_DIR` |

## Verdicts

`Reason` is a fieldless enum. `Reason.code` maps it to a stable `u16` with an exhaustive `match`, so the numbers do not depend on declaration order.

```blood
@derive(Copy, Eq, Show) pub enum Reason { Allowed, NetNotGranted, NetScheme, ..  }
pub fn Reason.code(r: Reason) -> u16
pub fn Reason.from_code(code: u16) -> Option<Reason>
```

| Code | Name | Code | Name |
|---|---|---|---|
| 0 | `Allowed` | 202 | `FsTraversal` |
| 100 | `NetNotGranted` | 203 | `FsScope` |
| 101 | `NetScheme` | 204 | `FsWrite` |
| 102 | `NetHost` | 205 | `FsSize` |
| 103 | `NetPort` | 206 | `FsSymlink` |
| 104 | `NetMethod` | 300 | `ClockNotGranted` |
| 105 | `NetPath` | 400 | `SecretNotGranted` |
| 106 | `NetRequestSize` | 401 | `SecretUse` |
| 107 | `NetUrl` | 402 | `SecretBinding` |
| 108 | `NetHeader` | 500 | `LeakOutbound` |
| 200 | `FsNotGranted` | 501 | `LeakInbound` |
| 201 | `FsPathSyntax` | | |

The `NotGranted` codes are produced by the `DenyAll` layers. With a manifest, an ungranted import already fails at link time.

A guest never sees a `Reason`. It appears in the transcript, the audit log and the demo inspector.

## Capability manifest

The manifest is JSON with schema identifier `hematome.manifest/1`. [RFC-0006](../rfcs/RFC-0006-capability-manifest-and-policy.md#manifest-schema) defines each field. Unknown fields, duplicate keys, and numbers outside their integer range are errors.

| Field | Values | Default |
|---|---|---|
| `schema` | `hematome.manifest/1` | required |
| `on_denied` | `trap`, `errno` | `trap` |
| `limits.fuel` | integer below 2^64 | 100,000,000 |
| `limits.max_memory_pages` | 0 to 65,536 | 256 |
| `limits.max_call_depth` | integer below 2^32; `load` refuses more than 1,048,576 | 1,024 |
| `limits.max_value_slots` | integer below 2^32; `load` refuses more than 16,777,216 | 65,536 |
| `limits.max_host_calls` | integer below 2^32 | 10,000 |
| `limits.max_transcript_bytes` | integer below 2^64 | 67,108,864 |
| `net.allow[]` | list of rules | empty |
| `net.allow[].scheme` | `http`, `https` | required |
| `net.allow[].host` | host name in lowercase, or IPv4 address | required |
| `net.allow[].port` | 1 to 65,535 | 443 for `https`, 80 for `http` |
| `net.allow[].methods` | set of `GET`, `HEAD`, `POST`, `PUT`, `PATCH`, `DELETE`, not empty | required |
| `net.allow[].path_prefix` | path of a URL | required |
| `net.allow[].max_request_bytes` | integer below 2^32 | 65,536 |
| `net.allow[].max_reply_bytes` | integer below 2^32 | 1,048,576 |
| `net.allow[].timeout_ms` | 1 to 2^32 - 1 | 10,000 |
| `net.allow_private_addresses` | boolean | `false` |
| `fs.mounts[]` | list of mounts that do not nest | empty |
| `fs.mounts[].guest` | [guest path](../rfcs/RFC-0007-virtual-filesystem.md#path-grammar) | required |
| `fs.mounts[].source` | name | required |
| `fs.mounts[].write` | boolean | `false` |
| `fs.mounts[].max_file_bytes` | integer below 2^64 | 1,048,576 |
| `clock.mode` | `virtual`, `quantized` | `virtual` |
| `clock.start_ns` | integer below 2^63, only for `virtual` | 0 |
| `clock.tick_ns` | integer below 2^63, only for `virtual` | 1,000,000 |
| `clock.quantum_ns` | 1,000,000 to 2^63 - 1, only for `quantized` | 1,000,000 |
| `secret.grants[]` | list of at most 16 grants | empty |
| `secret.grants[].name` | name, different in each grant | required |
| `secret.grants[].use` | `bearer`, `sign` | required |
| `secret.grants[].hosts` | set of hosts that have an `https` rule in `net`, not empty, only for `bearer` | required |
| `secret.grants[].max_message_bytes` | integer below 2^32, only for `sign` | 65,536 |
| `secret.grants[].max_uses` | integer below 2^32, the number of allowed calls in a run that may use the secret | 1,000 |
| `fuel.readable` | boolean | `false` |

`max_file_bytes` limits where a write may end. It does not limit reads, and files that are longer already stay as they are. Symbolic links below a mount are refused, even if they stay in it. A package tree with such links is thus only partly readable, and a copy with the links resolved can be mounted instead.

In `virtual` mode the n-th call of `clock_now`, from 0, returns `start_ns + n * tick_ns`. In `quantized` mode it returns the time of the host, rounded down to a multiple of `quantum_ns`.

A name has 1 to 255 bytes of visible ASCII without `=`, because the command line takes `NAME=VALUE`.

## Binary formats

Hand-specified binary formats use little-endian fixed-width integers. Variable data is a `u32` length followed by bytes. The compiler's own serialization derive is not used, because its layout is tied to a pre-alpha compiler version and the Lean and JavaScript readers need an independent definition.

| Format | Magic | Version field | Specified in |
|---|---|---|---|
| Transcript | `HMTR` | `u16`, now 1 | RFC-0010 |
| Step trace | `HMST` | `u16`, now 1 | RFC-0012 |
| Host script | `HMHS` | `u16`, now 1 | RFC-0012 |

JSON formats carry a `schema` string: `hematome.manifest/1`, `hematome.report/1`, `hematome.inspect/1`, `hematome.bench/1`.

## Named invariants

| ID | Invariant | Checked by |
|---|---|---|
| INV-CAP-1 | No guest instruction runs when any import is unknown, mistyped or ungranted | Link tests, escape suite |
| INV-CAP-2 | A policy verdict is a function of the manifest, the request and the guest's own earlier allowed calls. It never depends on host state | Property tests, Lean theorem T4 |
| INV-FUEL-1 | Every step costs at least 1 fuel, charged before the step has any effect | Lean theorem T1, parity |
| INV-FUEL-2 | The cost of an operation is known before it starts | Unit tests, parity |
| INV-MEM-1 | Every guest access lies in `[0, mem.size)` | Lean theorem T3, parity, fuzzing |
| INV-SEC-1 | Credential bytes never enter guest memory | Canary scan in the escape suite |
| INV-SEC-2 | A transport receives only `Cleared` values | Compile-refusal tests |
| INV-SEC-3 | A scanner match always traps, whatever the denial mode | Escape suite |
| INV-SEC-4 | Transcripts, logs and errors contain no credential bytes or digests of them | Canary scan |
| INV-DET-1 | Core code uses no floats, clocks, randomness or unordered iteration | Lint gate, cross-target tests |
| INV-TRAP-1 | A guest trap is a value; a Blood trap is a defect | Fuzzing |
| INV-TRC-1 | Replay needs no host service | Function signature, replay tests |
| INV-TRC-2 | Encoding a decoded transcript reproduces the same bytes | Property tests |
| INV-SPEC-1 | A change to implementation code does not change `spec/` | Path gate |
| INV-WEB-1 | `hematome.wasm` has an empty import section | Build gate |
