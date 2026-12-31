# RFC-0002: Wasm Decoder and Validator

- Status: Accepted
- Authors: AbdelStark
- Created: 2026-12-30
- Target milestone: M2

## Summary

hematome accepts the WebAssembly 1.0 binary format without floating point. The decoder enforces structural limits before allocating. The validator runs one pass per function and emits flat code with resolved branch targets.

## Motivation

PRD section 2 scopes the interpreter to "core Wasm 1.0 integer/control/memory/table instructions", while M2 asks for the "Wasm 1.0 core spec test vectors", most of which involve floats. The scope and the test target need one consistent profile. FR1 also requires that unbound imports fail before instruction 0.

## Goals

- Accept every float-free Wasm 1.0 module within the structural limits.
- Reject every other input with a located error and bounded memory use.
- Produce code that the interpreter can run without searching for block ends.

## Non-Goals

- The text format.
- Post-1.0 proposals, including sign extension, multi-value, bulk memory and reference types.
- Preserving custom sections, including names.

## Proposed Design

### Interface

```blood
namespace hematome.wasm

@derive(Copy, Eq, Show)
pub struct DecodeError { pub at: u64, pub code: DecodeCode }
@derive(Copy, Eq, Show)
pub struct ValidationError { pub func: u32, pub at: u64, pub code: InvalidCode }

pub fn decode(bytes: [u8]) -> Module fails { DecodeError }
pub fn validate(move module: Module) -> Validated fails { ValidationError }
```

`Validated` has private fields, so only `validate` can create one. The interpreter accepts only `Validated`.

### Decoder

- Reads through a cursor whose every read checks the remaining length.
- LEB128 values must fit their declared width and length: at most 5 bytes for 32-bit and 10 for 64-bit, with correct unused bits.
- Sections appear at most once and in order. Each section must consume exactly its declared size.
- A vector's declared count is checked against both the structural limit and the remaining bytes before any allocation. Each element needs at least one byte, so a short file cannot request a large allocation.
- Names must be valid UTF-8.
- Custom sections are checked for a valid name and skipped.

### Floating-point policy

The decoder rejects value types `0x7D` and `0x7C` and every opcode with a float operand or result, with `DecodeCode.UnsupportedFloat`. Unknown opcodes yield `UnknownOpcode`. The two are distinct so that a user learns that the module is valid Wasm outside this profile.

### Validator

The validator implements the algorithm in the Wasm 1.0 specification appendix with an explicit operand-type stack and control stack. It does not recurse, so nesting cannot exhaust the host stack. Code after an unconditional branch is type-checked with polymorphic stacks and is not emitted.

### Flat code

```blood
pub struct Op { pub code: u16, pub drop: u16, pub arg: u32, pub imm: u64 }
```

- Ops keep the WebAssembly opcode in `code`. Two ops have none: the branch at an `if` is `0x104`, and the jump at an `else` is `0x105`.
- `block`, `loop` and non-function `end` emit nothing.
- A branch stores the target index in `arg`, the result count in the top bit of `drop`, and the number of slots to remove below the result in the remaining bits. When that number is 32,767 or more, `imm` holds it and `drop` is `0x7FFF` plus the result bit.
- `if` becomes a conditional branch to the else or end position. `else` becomes `jump` if the end of the then-arm is reachable.
- The function's final `end` always becomes `return`, so every branch out of the function has a target.
- `br_table` stores its targets in a side vector owned by the function.
- A parallel vector maps each op to its byte offset for error reporting.

Superinstructions are not part of v0.1. They would change step counts and break the one-to-one match with the model.

### Import checking

`validate` checks that import types are well formed. Matching imports with grants belongs to linking ([RFC-0005](RFC-0005-guest-abi.md#linking)), because the validator has no manifest.

### Failure modes

| Input | Result |
|---|---|
| Truncated file | `UnexpectedEnd` with the offset |
| Count larger than the remaining bytes | `LengthOutOfBounds`, no allocation |
| Duplicate export name | `InvalidCode.DuplicateExport` |
| Memory minimum above 65,536 pages | `InvalidCode.MemorySize` |
| Structural limit exceeded | `DecodeCode.Limit` |

## Alternatives Considered

- **Carry floats as opaque bits.** Types, constants, loads, stores and reinterpretation would work, and arithmetic would be rejected. The survey in [07-testing-strategy](../spec/07-testing-strategy.md#conformance-profile) shows this would retain 5,080 assertions instead of 3,837. Rejected for v0.1: it adds two value types to the model, the proofs and the trace format, and the PRD does not ask for it. It is the first candidate for v0.2 because it is purely additive.
- **Full floats with canonical NaNs.** Rejected: it needs bit-exact software or audited hardware behavior on every target plus a Lean float model.
- **Validate lazily per function.** Rejected: FR1 requires complete rejection before execution.
- **Interpret structured code directly.** Rejected: each branch would search for its target or need a runtime map.

## Drawbacks

- Modules from common toolchains often contain float code even when the program does not use it, for example in formatting routines. Those modules are rejected. The error has the byte offset, so that the author can find the cause.
- Fifteen conformance files give no coverage and need handwritten substitutes.

## Migration / Rollout

The decoder lands first with malformed-input tests, then the validator, then flat code. The conformance runner starts reporting as soon as the decoder exists.

## Testing Strategy

- Conformance classes: 661 binary `assert_malformed` cases, all float-free `assert_invalid` cases, and a rejection check for every float-bearing module.
- Property: `decode` never traps on arbitrary bytes, for 100,000 random inputs and mutations of valid modules.
- A 20-byte module that claims 4 billion functions fails without allocating more than 64 KiB.
- 1,024 nested blocks validate; 1,025 fail with `Limit`.
- Flat code for nested `br_table` with a result value matches a hand-written listing.

## Open Questions

None.

## References

- WebAssembly Core Specification 1.0, tag `wg-1.0`
- [03-data-model](../spec/03-data-model.md#structural-limits)
- [RFC-0003](RFC-0003-interpreter-and-trap-model.md)
