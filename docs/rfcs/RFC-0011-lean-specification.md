# RFC-0011: Lean 4 Specification

- Status: Accepted
- Authors: AbdelStark
- Created: 2026-12-30
- Target milestone: M1

## Summary

`spec/` contains an executable Lean 4 model of the hematome machine with its own decoder and validator. Four theorems establish termination, memory safety and denied-capability non-interference. A gate rejects `sorry` and any axiom outside Lean's three standard ones.

## Motivation

FR7 lists three properties to prove. FR8 makes the model the reference for every later optimization. The model must be both provable and runnable, because the same definition produces the golden traces.

## Goals

- The theorems are about the function that emits traces, not about a separate relation.
- A reader can check each theorem statement against the PRD in a few minutes.
- `lake build` needs no network and no external library.

## Non-Goals

- Verifying the Blood code or the Lean compiler.
- Proving Wasm type soundness or validator completeness.
- Proving that the scanner finds secrets.
- Proving that the binary decoder matches the Wasm specification. Conformance vectors test it.

## Proposed Design

### Layout

| Module | Contents |
|---|---|
| `Hematome/Bytes.lean` | Reader, LEB128, SHA-256 |
| `Hematome/Module.lean` | Module syntax and binary decoder |
| `Hematome/Validate.lean` | Validator and flat-code generation |
| `Hematome/Mem.lean` | Bounded memory primitives |
| `Hematome/Numeric.lean` | Trap codes and integer operations |
| `Hematome/Machine.lean` | Flat code, state, cost, `step` |
| `Hematome/Run.lean` | T1, `run`, T2, instantiation and entry, T4 |
| `Hematome/Safety.lean` | Accessed and written ranges, T3 |
| `Hematome/Cap.lean` | Requests, manifest, `allows`, `answer`, environments |
| `Hematome/Link.lean` | Import checks, from a module to a program |
| `Hematome/Trace.lean` | Step traces and host scripts |
| `Main.lean` | The `hematome-spec` executable |
| `Statements.lean` | The four theorems and two corollaries of T4, restated in full, with concrete instances. Nothing else is claimed |
| `Gate.lean`, `gate/` | The gates below |

The model has its own decoder. If it consumed Blood's parsed output instead, a decoder bug would be invisible to parity testing.

### Machine

```lean
structure State where
  func   : Nat
  op     : Nat
  fuel   : Nat
  slots  : Array UInt64
  frames : Array Frame
  mem    : Mem
  tbl    : Array Nat
  glob   : Array UInt64
  hist   : List Exchange
  calls  : Nat

inductive Result where
  | next (s : State)
  | done (s : State)
  | trap (code : Trap) (s : State)

def cost (cfg : Config) (s : State) : Nat
def step (cfg : Config) (env : Env) (s : State) : Result
def run  (cfg : Config) (env : Env) (s : State) : Result
```

`calls` counts every host call, for the limit. `hist` holds only the exchanges that reached the host.

`run` recurses on `s.fuel`, and T1 discharges the termination argument. There is no artificial iteration bound. A reduced version of this design, with T1, `run` and the one-step lemma behind T4, was checked with Lean 4.37.0. Its axioms are within the allowlist.

`step` is total. A state that cannot arise from a validated module, such as a missing operand, yields a trap with a reserved code. Parity tests require that the reserved code never appears.

### Memory

```lean
structure Mem where
  bytes : ByteArray
  max   : Nat

def Mem.read  (m : Mem) (a w : Nat) (h : a + w ≤ m.bytes.size) : UInt64
def Mem.write (m : Mem) (a w : Nat) (v : UInt64) (h : a + w ≤ m.bytes.size) : Mem
```

The primitives take a bounds proof, so an unchecked access does not type-check. No other definition reads or writes `bytes`, except bounded slice copies for host calls, which take the same kind of proof.

### Environment

```lean
abbrev Env := List Exchange → Request → Reply
def Policy.allows (p : Policy) (h : List Exchange) (r : Request) : Bool
def Policy.answer (p : Policy) (env : Env) (h : List Exchange) (r : Request) : Answer
def EnvAgree (p : Policy) (e₁ e₂ : Env) : Prop :=
  ∀ h r, p.allows h r = true → e₁ h r = e₂ h r
```

`Policy` holds the manifest, the request parser and the scanner, and `Config` extends it. The parser and the scanner are arbitrary functions, so the theorems hold for every request grammar and every set of secrets. `answer` is the only definition that consults the environment.

An environment may depend on the history of allowed exchanges, so stateful servers and files are covered. A denied request does not consult the environment and is not added to the history. `allows` takes the history because use counts depend on it.

### Theorems

```lean
/-- T1: every successful step strictly decreases fuel. -/
theorem step_fuel_lt : step cfg env s = .next t → t.fuel < s.fuel

/-- T2: a run halts, with at most `s.fuel` successful steps. -/
theorem run_halts :
  ∃ n, n ≤ s.fuel ∧ ∃ r, Halted r ∧ iterate cfg env n s = r ∧ run cfg env s = r

/-- T3: accesses are in bounds, and bytes outside the written range do not change. -/
theorem step_mem_safe : step cfg env s = .next t →
  (∀ a ∈ accesses cfg s, a.addr + a.len ≤ s.mem.bytes.size) ∧
  (∀ i, i < s.mem.bytes.size → ¬ Written cfg env s i → t.mem.bytes[i]? = s.mem.bytes[i]?)

/-- T4: environments that differ only on denied requests give equal results. -/
theorem denied_noninterference : EnvAgree cfg.toPolicy e₁ e₂ →
  run cfg e₁ s = run cfg e₂ s
```

T4 compares complete results, which include memory, history and the ending, so the output trace is equal too.

T2 counts successful steps. The final transition that returns or traps is not one of them. This matches the PRD's "at most `initialFuel` steps".

### What the theorems do not say

- T3 could be satisfied by a model whose `accesses` function under-reports. `accesses` is therefore defined by the same instruction match as `step`, and the proof-carrying primitives give an independent guarantee.
- T4 covers denied requests. Allowed requests may reveal anything the environment returns. The scanner appears in the model as the predicate `leaks`. When the `Secret` grant is absent, `leaks` is constantly false, so runs do not depend on secrets. The corollary `secret_independence` states this. When it is present, its verdict depends on them ([RFC-0009](RFC-0009-linear-taint-and-scanner.md#limits-of-the-claim)).

The instances in `Statements.lean` meet the hypotheses of each theorem with a concrete module, so no theorem holds only because its premise is impossible.

### Executable

```
hematome-spec check  MODULE...                   accept or reject, one JSON line per module
hematome-spec run    MODULE --entry NAME ...     outcome as JSON
hematome-spec trace  MODULE --entry NAME ... -o FILE
```

Host replies come from a [host script](RFC-0012-differential-parity-and-spec-lock.md#host-scripts), so that parity covers host calls. [`spec/README.md`](../../spec/README.md#executable) lists the options.

### Gates

1. `lake build` with warnings as errors.
2. A Lean script collects the axioms of every theorem in `Statements.lean`. Only `propext`, `Classical.choice` and `Quot.sound` are allowed. This rejects `sorryAx` and the axiom behind `native_decide`.
3. A text check rejects `sorry`, `admit`, `axiom`, `native_decide`, `unsafe`, `partial`, `implemented_by` and `extern` in `spec/`. The last two could make the executable differ from the proven definition. Lean's core library uses them internally, which is part of the trusted base.
4. `Statements.lean` restates T1 to T4 in full and proves each restatement by the model's theorem alone. If a theorem is weakened, its restatement no longer type-checks and gate 1 fails.

### Failure modes

| Failure | Response |
|---|---|
| Proof breaks after a model change | The gate fails; the change cannot merge |
| Model too slow for the fuzz budget | Reduce module size in the generator, not the checks |

## Alternatives Considered

- **Use an existing Wasm mechanization.** Published ones target Isabelle or Coq, and a Lean one would bring features and dependencies outside this profile. Rejected: fuel, host-call policy and trace emission would still have to be added, and FR7 names Lean 4.
- **An inductive small-step relation plus an interpreter proven equivalent.** Standard and elegant. Rejected: with a deterministic machine the function is the semantics, and the equivalence proof would add work without strengthening the claims.
- **Depend on Mathlib.** Rejected: the proofs need arithmetic and list reasoning available in core Lean, and the dependency would dominate build time.
- **Iteration bound supplied by the caller.** It avoids the termination proof. Rejected: it would leave T1 unused and T2 trivial.

## Drawbacks

- Two decoders and two validators must be maintained.
- The model interprets slowly because its data structures favor proofs.
- The gap between the model and Blood remains and is covered only by testing.

## Migration / Rollout

Order: bytes and SHA-256, memory with T3's primitives, machine with T1 and T2, capabilities with T4, decoder and validator, trace emission. The theorems do not depend on the decoder, so proofs and parsing proceed in parallel.

## Testing Strategy

- SHA-256 against the FIPS 180-4 example vectors.
- `hematome-spec check` on the conformance corpus agrees with the expected classification.
- Gate self-tests: a branch fixture with `sorry`, one with `native_decide` and one with a weakened statement each fail.
- The conformance profile runs through the model as well, so the model itself is tested against Wasm.

## Open Questions

None.

## References

- PRD FR7, FR8, M1
- [RFC-0004](RFC-0004-fuel-metering.md), [RFC-0012](RFC-0012-differential-parity-and-spec-lock.md)
- FIPS 180-4, Secure Hash Standard
