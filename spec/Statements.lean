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

end Instances
end Statements
