import Hematome

/-!
# Protected statements

The claims that hematome makes about its model. Each theorem here is stated in full and proven by a
theorem of the model alone. If that theorem is weakened, the restatement stops type-checking.
`Gate.lean` checks the axioms of everything in this file.

The claims are about the model, not about the Blood implementation. Tests compare the two.
-/

namespace Statements

open Hematome

/-- T1. Fuel goes down with every step, whatever the instruction and whatever the host answers.
There is no free instruction, so no loop is free either. -/
theorem step_fuel_lt : ∀ (cfg : Config) (env : Env) (s t : State),
    step cfg env s = .next t → t.fuel < s.fuel :=
  fun _ _ _ _ => Hematome.step_fuel_lt

/-- T2. Every run ends. It takes at most as many successful steps as it has fuel, and then one last
transition that returns or traps. `iterate` counts the steps and `run` does not, and both give the
same result. -/
theorem run_halts : ∀ (cfg : Config) (env : Env) (s : State),
    ∃ n, n ≤ s.fuel ∧ ∃ r, Halted r ∧ iterate cfg env n s = r ∧ run cfg env s = r :=
  fun _ _ _ => Hematome.run_halts

/-- T3. A step touches guest memory only inside its bounds, and every byte that it does not write
keeps its value.

`accesses` lists the ranges that an instruction reads or writes, and `Written` is the range it
changes. The theorem would be weaker than it looks if `accesses` left something out. It matches on
the instruction as `step` does, and independently of it no memory primitive accepts a range without
a proof that it is in bounds. T3 says nothing about tables, globals or the stack, and nothing about
whether a guest may read a byte: all of its memory is its own. -/
theorem step_mem_safe : ∀ (cfg : Config) (env : Env) (s t : State),
    step cfg env s = .next t →
      (∀ a ∈ accesses cfg s, a.addr + a.len ≤ s.mem.bytes.size) ∧
      (∀ i, i < s.mem.bytes.size → ¬ Written cfg env s i → t.mem.bytes[i]? = s.mem.bytes[i]?) :=
  fun _ _ _ _ => Hematome.step_mem_safe

/-!
## Instances

A theorem says nothing if its premise is never true. These examples meet the premises with a
concrete module.
-/

namespace Instances

/-- Counts its argument down to zero in a loop. -/
def countdown : Func where
  type   := { params := [.i32], results := [.i32] }
  locals := 0
  height := 2
  code   := #[.localGet 0, .const .w32 1, .bin .w32 .sub, .localTee 0,
              .brIf { op := 0, keep := false, drop := 0 }, .localGet 0, .ret true]

def cfg : Config := { funcs := #[.guest countdown] }

def silent : Env := fun _ _ => { result := 0, bytes := .empty }

/-- The machine at the first instruction of `countdown n`. -/
def start (n : UInt64) (fuel : Nat) : State where
  func := 0
  op := 0
  fuel
  slots := #[n]
  frames := #[{ func := 0, returnOp := 0, base := 0 }]
  mem := { bytes := .empty, max := 0 }
  tbl := #[]
  glob := #[]
  hist := []
  calls := 0

/-- T1 has steps to talk about, and one of them jumps back to the start of the loop. -/
theorem loop_goes_back : ∃ s t, step cfg silent s = .next t ∧ s.op = 4 ∧ t.op = 0 :=
  ⟨{ start 1 5 with op := 4, slots := #[1, 1] }, _, rfl, rfl, rfl⟩

/-- With enough fuel, two rounds of the loop return after eleven steps and a final `return`. -/
theorem loop_returns : ∃ t, run cfg silent (start 2 12) = .done t ∧ t.slots = #[0] ∧ t.fuel = 0 :=
  ⟨_, run_eq_iterate (n := 11) trivial, rfl, rfl⟩

/-- With less, the same run stops at an exact instruction. -/
theorem loop_runs_out : ∃ t, run cfg silent (start 2 8) = .trap .outOfFuel t ∧ t.op = 3 ∧ t.fuel = 0 :=
  ⟨_, run_eq_iterate (n := 8) trivial, rfl, rfl⟩

/-- One instruction of each kind that accesses memory. -/
def memoryCfg (i : Instr) : Config where
  funcs := #[.guest { type := { params := [], results := [] }, locals := 0, height := 5, code := #[i] },
    .host .fsStat]

/-- Eight bytes of memory, with `slots` on the stack. -/
def eight (slots : Array UInt64) : State :=
  { start 0 100 with slots, mem := { bytes := ⟨#[1, 2, 3, 4, 5, 6, 7, 8]⟩, max := 1 } }

/-- A load at the last valid address reads one range. -/
theorem load_in_bounds :
    let cfg := memoryCfg (.load .w32 4 false 1)
    ∃ t, step cfg silent (eight #[3]) = .next t ∧ accesses cfg (eight #[3]) = [{ addr := 4, len := 4 }]
      ∧ t.slots = #[0x08070605] :=
  ⟨_, rfl, rfl, rfl⟩

/-- A store changes the bytes that it writes, so `Written` is not empty. -/
theorem store_writes :
    let cfg := memoryCfg (.store .w32 2 0)
    ∃ t, step cfg silent (eight #[2, 0xBBAA]) = .next t ∧ Written cfg silent (eight #[2, 0xBBAA]) 3
      ∧ t.mem.bytes = ⟨#[1, 2, 0xAA, 0xBB, 5, 6, 7, 8]⟩ :=
  ⟨_, rfl, ⟨by decide, by decide⟩, rfl⟩

/-- A host reply of two bytes into a buffer of sixteen writes two bytes. -/
theorem reply_writes :
    let env : Env := fun _ _ => { result := 0, bytes := ⟨#[0xAA, 0xBB]⟩ }
    let s := { eight #[0, 1, 2] with mem := { bytes := ⟨.replicate 20 7⟩, max := 1 } }
    let cfg := memoryCfg (.call 1)
    (∃ t, step cfg env s = .next t) ∧ writes cfg env s = { addr := 2, len := 2 } ∧
      accesses cfg s = [{ addr := 2, len := 16 }, { addr := 0, len := 1 }] :=
  ⟨⟨_, rfl⟩, rfl, rfl⟩

end Instances
end Statements
