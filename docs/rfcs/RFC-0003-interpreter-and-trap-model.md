# RFC-0003: Interpreter and Trap Model

- Status: Accepted
- Authors: AbdelStark
- Created: 2026-12-30
- Target milestone: M2

## Summary

The interpreter is a single non-recursive loop over flat code, with one preallocated slot stack and one frame stack. A guest trap is an ordinary value. Memory and table access go through one checked function each.

## Motivation

FR3 requires that every load, store and indirect call be validated against the instance's own bounds and trap "cleanly without reading or mutating host state". FR2 requires identical behavior on native and Wasm targets. In Blood a runtime trap ends the process, or poisons the Wasm instance, so guest errors must never surface as host traps.

## Goals

- Guest behavior never causes a Blood trap (INV-TRAP-1).
- Guest recursion never consumes the host stack.
- One place in the code performs guest memory access.

## Non-Goals

- Competing with JIT engines.
- Saving a paused guest to a file, or moving it to another process.
- Sharing memory between instances.

## Proposed Design

### Machine state

```blood
namespace hematome.vm

pub struct Frame { pub func: u32, pub return_op: u32, pub base: u32 }

pub struct Machine {
    priv memory: Memory
    priv table: Vec<u32>
    priv globals: Vec<u64>
    priv slots: Vec<u64>
    priv top: u64
    priv frames: Vec<Frame>
    priv func: u32
    priv op: u64
    priv fuel: u64
    priv steps: u64
    priv host_calls: u32
    priv limits: Limits
}

pub enum Stop { Finished, Trapped { code: Trap } }

pub fn Machine.new(
    code: hematome.wasm.Validated, limits: Limits, imported_globals: [u64]
) -> Machine fails { MemoryTooLarge }
pub fn Machine.initialize(mut m: Machine, code: hematome.wasm.Validated) -> Stop needs { HostBus }
pub fn Machine.invoke(
    mut m: Machine, code: hematome.wasm.Validated, func: u32, args: [u64]
) -> Stop needs { HostBus }

pub fn Machine.hold(mut m: Machine)
pub fn Machine.release(mut m: Machine, fuel: u64)
pub fn Machine.is_paused(m: Machine, stop: Stop) -> bool
pub fn Machine.resume(mut m: Machine, code: hematome.wasm.Validated) -> Stop needs { HostBus }
```

Locals and operands share `slots`. A frame's locals start at `base`, and its operands follow. Arguments pushed by the caller become the callee's first locals without copying. `slots` is allocated once at `max_value_slots`, and a call checks that the callee's declared maximum operand height fits before entering it. The validator computes that height.

Table entries store the function index plus one; zero means uninitialized.

### Instantiation

`Machine.new` allocates memory, table and globals. `Machine.initialize` checks all element segments (trap 5) and then all data segments (trap 4) before it copies any of them. It then runs the start function, which shares fuel and limits with the calls that follow.

### Slices

A caller that must not block, such as the worker of the demo page, runs a guest in slices. `hold` takes the fuel away from the machine, and `release` gives a part of it back. When that part is used up, the machine stops like one without fuel, and `is_paused` tells the two apart. After another `release`, `resume` goes on.

The loop has no counter of its own for this. An instruction that cannot be paid for changes nothing, so it is tried again. The exception is `memory.grow`, which keeps its base unit when it cannot pay for its pages. The machine gives that unit back if more fuel is held. The guest and the traces see the fuel that is held as part of what is left. A run in slices therefore has the same steps, fuel, memory and ending as one without, and the golden vectors run with slices of 1, 7 and 10,000 units to check it.

### Arithmetic

Wasm integer operations wrap. The implementation uses Blood's explicit `wrapping_*` operations or `@overflow(wrap)` functions. Division, remainder and shifts are guarded first: a zero divisor gives trap 2, signed `MIN / -1` gives trap 3, signed `MIN % -1` yields 0, and shift counts are masked. Blood traps on `MIN % -1` even in wrapping mode, so that case never reaches the native operator.

### Memory

```blood
priv fn Memory.check(m: Memory, base: u32, offset: u32, width: u32) -> Option<u64>
```

The sum is computed in `u64` and cannot overflow. The function returns an offset only when `base + offset + width <= size`. Every load, store and host buffer copy calls it. Slices are then taken inside the checked range.

`memory.grow` behaves as follows, in order:

1. If the new size exceeds the module's declared maximum or 65,536 pages, push -1.
2. If it exceeds `limits.max_memory_pages`, trap 11.
3. Charge the growth fuel, then extend with zeroed pages.

A module can plan for step 1, because the Wasm specification defines it. Step 2 is a sandbox limit, and the PRD requires a hard trap for it.

### Host calls

`vm` does not know about capabilities. It calls:

```blood
pub struct Range { pub addr: u32, pub len: u32 }
pub struct Buffers { pub inputs: [Range; 2], pub output: Range }
pub enum HostResult { Value { bits: u64, written: u32 }, Trap { code: Trap } }

pub service HostBus {
    fn buffers(import: u32, args: [u64]) -> Buffers
    fn call(import: u32, args: [u64], mut memory: Memory, fuel: u64) -> HostResult
}
```

A host call runs in this order:

1. `buffers` says which memory the call uses. It has no effect.
2. The machine charges for the call from the lengths of the buffers ([RFC-0004](RFC-0004-fuel-metering.md#cost-table-version-1)).
3. It checks `max_host_calls` (trap 14) and all ranges (trap 4).
4. `call` does the work. It receives the fuel that is left. With the result it reports how many bytes it wrote at the start of the output buffer, for the step trace.

The cost and the range checks are therefore in the machine, and no `HostBus` layer can skip them.

`sandbox` provides the layer that decodes requests and dispatches to `cap` services. Blood resolves service calls at compile time.

### Determinism

The loop uses no floats, maps, time or addresses. `steps` counts completed steps. The position of a trap is `(func, op)` and is the same on every target, because flat code is a deterministic function of the module bytes.

### Failure modes

| Failure | Response |
|---|---|
| Any guest trap condition | `Stop.Trapped`; state is left as before the instruction |
| Blood trap in the loop | Defect. The CLI process exits 101; the browser discards the worker |
| Host allocation failure for guest pages | Blood trap. `max_memory_pages` bounds the request, so this means that the host is out of memory |

## Alternatives Considered

- **Recursive evaluation of structured code.** It is simpler and closer to textbook semantics. Rejected: guest depth becomes host depth, and the Wasm target has a 1 MiB default stack.
- **Register-based code.** It is faster in published interpreters. Rejected for v0.1: the translation would need its own correctness argument against a stack-based model.
- **Guard pages for memory bounds.** Rejected: they need unsafe signal handling and do not exist on the Wasm target.
- **Growing the slot stack on demand.** Rejected: growth in the hot loop allocates, and the limit check would remain.

## Drawbacks

- Every memory access pays an explicit check, and Blood adds its own slice check.
- `max_value_slots` memory (512 KiB by default) is allocated even for tiny guests.

## Migration / Rollout

Order: numeric operations, control flow, memory and globals, tables and calls. Each part turns on its conformance files.

## Testing Strategy

- All retained conformance vectors.
- Boundary cases for each width: `size - width` succeeds, `size - width + 1` traps, and `offset = 0xFFFFFFFF` with `base = 0xFFFFFFFF` traps without wrapping.
- A partly out-of-bounds `i64.store` leaves memory unchanged.
- `MIN / -1`, `MIN % -1`, and shifts by 32, 64 and 255 for both widths.
- Mutual recursion to `max_call_depth` traps with code 9, and the host stack use is constant.
- `call_indirect` with an out-of-range index, an empty element, and a structurally equal type declared twice (which must succeed).
- A budget test proves that the loop performs no heap allocation after instantiation.

## Open Questions

None.

## References

- PRD FR2, FR3
- [04-error-model](../spec/04-error-model.md#trap-semantics)
- [RFC-0004](RFC-0004-fuel-metering.md), [RFC-0011](RFC-0011-lean-specification.md)
