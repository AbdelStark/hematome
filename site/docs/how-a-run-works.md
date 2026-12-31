# How a run works

A module is decoded, validated, linked with its manifest, and run. The first three can refuse it before any instruction runs.

## Decode and validate

The decoder reads the binary with bounds checks and structural limits. It accepts the integer part of WebAssembly. A module with floating-point types is refused, because the bits of a NaN are not deterministic in the WebAssembly specification.

The validator checks types and turns each function into flat code, where every branch already knows its target. It also computes the largest operand height of each function. The machine uses that number to refuse a call that would not fit.

See [RFC-0002](../../docs/rfcs/RFC-0002-wasm-decoder-and-validator.md).

## Link

The imports of the module are compared with the manifest. A function that hematome does not have, or that the manifest does not grant, stops here: the module does not link, and none of it runs. `hematome inspect` shows the imports and the grants that they need.

See [RFC-0006](../../docs/rfcs/RFC-0006-capability-manifest-and-policy.md).

## Execute

The interpreter is one loop. It does not call itself, so a guest that recurses forever uses its own frame stack and not the host's. Locals and operands share one slot stack, which is allocated once.

These limits are the defaults:

| Limit | Default | Trap |
|---|---|---|
| Fuel | 100,000,000, from the manifest | 8, `OutOfFuel` |
| Memory pages (64 KiB each) | 256 | 11, `MemoryLimitExceeded` |
| Call depth | 1,024 | 9, `CallDepthExceeded` |
| Value slots | 65,536 | 10, `ValueStackExceeded` |
| Host calls | 10,000 | 14, `HostCallLimit` |

See [RFC-0003](../../docs/rfcs/RFC-0003-interpreter-and-trap-model.md).

## Pay for each step

Every instruction costs one unit of fuel. Some cost more, because they make the host do more work:

- Entering a function costs one unit for each eight locals that it declares.
- `memory.grow` costs 1,024 units for each new page.
- A host call costs 64 units, plus one for each 64 bytes of the request and of the reply buffer.

The machine charges before it acts. If the fuel does not cover the cost, the instruction does not happen and the run ends with trap 8.

See [RFC-0004](../../docs/rfcs/RFC-0004-fuel-metering.md).

## End

A run ends in one of two ways. The guest returns, or it traps. A trap is an ordinary value with a code from 1 to 14, and it leaves the machine as it was before the instruction that trapped.

| Code | Name | Cause |
|---|---|---|
| 1 | `Unreachable` | The `unreachable` instruction |
| 2 | `IntegerDivideByZero` | Division or remainder by zero |
| 3 | `IntegerOverflow` | The smallest signed number divided by -1 |
| 4 | `MemoryOutOfBounds` | An address outside guest memory |
| 5 | `TableOutOfBounds` | An index outside the table |
| 6 | `UninitializedElement` | An empty table entry |
| 7 | `IndirectCallTypeMismatch` | A table entry with another type |
| 8 | `OutOfFuel` | The budget is spent |
| 9 | `CallDepthExceeded` | One call too deep |
| 10 | `ValueStackExceeded` | The next function would not fit |
| 11 | `MemoryLimitExceeded` | Growth beyond the configured pages |
| 12 | `CapabilityDenied` | A host call that nothing grants |
| 13 | `ExfiltrationBlocked` | Secret material in a request or a reply |
| 14 | `HostCallLimit` | Too many host calls |

## Leave a trace

The machine can write a record of 64 bytes for each step: the function, the instruction, the fuel, the top of the stack and what changed. The Lean model writes the same format. If the two files are equal byte for byte, the two machines took the same steps. [RFC-0012](../../docs/rfcs/RFC-0012-differential-parity-and-spec-lock.md) defines the format.
