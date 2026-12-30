# RFC-0004: Fuel Metering

- Status: Accepted
- Authors: AbdelStark
- Created: 2026-12-30
- Target milestone: M2

## Summary

Fuel is a `u64` register inside the machine. The `Fuel` service grants the initial amount and receives the final report. Every step costs at least one unit, and the cost is charged before the step takes effect. Call depth, value slots and pages are separate hard limits.

## Motivation

FR2 requires that "every executed instruction, function call, and memory.grow charges the Fuel handler" and that exhaustion trap "at the exact instruction index" on every target. FR7 requires a proof that each valid step strictly decreases fuel. The PRD also names metering overhead as a benchmark.

## Goals

- Execution halts within `fuel` steps for every module.
- The exhaustion point is part of the semantics, not an implementation detail.
- Work done by the host is bounded by fuel paid by the guest.

## Non-Goals

- Modelling real execution time.
- Refunds, or adding fuel during a run.

## Proposed Design

### Service

```blood
namespace hematome.cap

@derive(Copy, Eq, Show) pub struct FuelReport { pub limit: u64, pub left: u64, pub steps: u64 }

pub service Fuel {
    fn grant() -> u64;
    fn settle(report: FuelReport) -> ();
}
pub layer Fuel.Fixed(limit: u64): Fuel { .. }
```

`invoke` calls `grant` once before instantiation and `settle` once at the end. `Fuel` remains the authority for the budget, and the register is its local accounting. A run gets at most `Config.limits.fuel`, also if the service grants more.

A prototype loop measured a stateful service call per iteration at 5 to 6 times the cost of a register, while the register was within noise of no metering ([08-performance-budget](../spec/08-performance-budget.md#evidence-available-today)). The observable behavior is the same, because nothing outside the machine can see intermediate values.

### Cost table, version 1

| Operation | Cost |
|---|---|
| Any flat-code instruction | 1 |
| `call`, `call_indirect` to a guest function | 1 + ceil(L / 8), where L is the callee's declared local count |
| Entry invocation and start function | ceil(L / 8) |
| `memory.grow` by n pages, when it succeeds | 1 + 1,024 n |
| `memory.grow`, when it returns -1 | 1 |
| Host call | 65 + ceil(request bytes / 64) + ceil(reply capacity / 64) |

An entry from outside is not a step and has no `call` instruction, so it pays only for its locals. A function without locals can then take exactly as many steps as it has fuel.

Locals are charged because entering a function zeroes them. Without that charge, a function with 8,192 locals would buy 8,192 writes for one unit. Growth is charged per 64 zeroed bytes. A host call pays for the reply capacity the guest offers, not for the actual reply, so the cost is known before the effect (INV-FUEL-2). Otherwise a run could send a request and then trap while accounting for its answer.

`block`, `loop` and inner `end` are not flat-code instructions ([RFC-0002](RFC-0002-wasm-decoder-and-validator.md#flat-code)). They cost nothing and are not steps. Every backward edge is a branch instruction, so no loop is free.

### Rule

```
step:
  c = cost(instruction, state)
  if fuel < c: trap OutOfFuel      // state unchanged, instruction not executed
  fuel = fuel - c
  execute
```

For `memory.grow`, the base unit is charged first. The page cost is charged only after the limit checks pass and before the memory changes. If the page cost cannot be paid, the trap is `OutOfFuel` and memory is unchanged. The base unit stays charged in that case.

A program that finishes with exactly zero fuel succeeds. Exhaustion needs an instruction that cannot be paid for.

### Guest access

The import `fuel_remaining` returns the register after its own charge. It requires the `fuel` grant. The value is deterministic.

### Versioning

The table has a version number, recorded in each transcript and in `spec/VERSION` history. A change to any cost is a semantic change and follows the spec-first process.

### Failure modes

| Failure | Response |
|---|---|
| Cost computation overflow | Impossible: the largest cost is 1 + 1,024 x 65,536, and request sizes are 32-bit |
| `grant` returns 0 | The first charge traps with code 8 and zero steps |

## Alternatives Considered

- **Service call per instruction.** This is the literal reading of the PRD. Rejected on the measurement above.
- **Charge per basic block.** It is cheaper. Rejected: exhaustion would be detected at block entry, not at the exact instruction, and the per-instruction theorem would not describe the implementation.
- **Rewrite the module to count fuel.** Rejected: it moves accounting into the guest's own code and changes instruction indices.
- **Charge for actual reply size.** Rejected because of the send-then-trap problem.

## Drawbacks

- Costs do not track time. One `i64.div_u` costs the same as one `local.get`.
- Guests that pass oversized reply buffers pay for capacity they do not use.

## Migration / Rollout

The table ships as a single constant module in `vm/` and its counterpart in `spec/`. Parity covers equality.

## Testing Strategy

- `loop br 0 end` with fuel F takes exactly F steps, then traps at the branch with `fuel_left = 0`.
- For 1,000 generated terminating modules that use S fuel: fuel S returns, and fuel S - 1 traps with code 8.
- Calling a function with 0, 1, 8 and 9 locals costs 1, 2, 2 and 3.
- `memory.grow(1)` with 1,024 units left traps and leaves the page count unchanged; with 1,025 it succeeds.
- The trap site and step count are equal on native and Wasm targets for all exhaustion vectors.

## Open Questions

None.

## References

- PRD FR2, FR7
- [RFC-0003](RFC-0003-interpreter-and-trap-model.md), [RFC-0011](RFC-0011-lean-specification.md)
