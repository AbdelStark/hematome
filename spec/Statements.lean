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

/-- T4. Denied resources cannot influence a run. If two hosts give equal replies to every request that
the policy allows, then the runs are equal: the same result, memory, history, fuel and ending. The
hosts may differ in any way on what is denied.

`Env` receives the earlier exchanges, so stateful hosts are covered. The request grammar and the
scanner in `cfg` are arbitrary functions, so the theorem holds for all of them.

T4 does not restrict allowed requests, whose replies may tell the guest anything. It also does not
cover the scanner. With a `secret` grant, a run ends when credential material appears in a request
or a reply, so its ending tells the guest's author one bit about the secret. The next theorem says
that nothing of this kind exists without the grant. -/
theorem denied_noninterference : ∀ (cfg : Config) (e₁ e₂ : Env) (s : State),
    (∀ hist req, cfg.allows hist req = true → e₁ hist req = e₂ hist req) →
      run cfg e₁ s = run cfg e₂ s :=
  fun _ _ _ s h => Hematome.denied_noninterference h s

/-- T4 for a whole invocation: instantiation, the start function and the called function. -/
theorem execute_noninterference : ∀ (cfg : Config) (e₁ e₂ : Env) (p : Program) (func : Nat)
    (args : Array UInt64) (fuel : Nat),
    (∀ hist req, cfg.allows hist req = true → e₁ hist req = e₂ hist req) →
      execute cfg e₁ p func args fuel = execute cfg e₂ p func args fuel :=
  fun _ _ _ p func args fuel h => Hematome.execute_noninterference h p func args fuel

/-- Without a `secret` section in the manifest, a run does not depend on what the scanner looks for,
and so not on any secret that the embedder holds. -/
theorem secret_independence : ∀ (cfg : Config) (scan : ByteArray → Bool) (env : Env) (s : State),
    cfg.manifest.secret = none → run { cfg with scan } env s = run cfg env s :=
  fun _ scan env s h => Hematome.secret_independence h scan env s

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

/-- A module that consists of `i`. Its policy grants every host call. -/
def memoryCfg (i : Instr) : Config where
  manifest := { clock := true }
  parse _ := some .clock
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

def isKey (req : Request) : Bool := req.inputs.map (·.data.toList) = [[1]]

/-- A guest that calls `fs_read` and returns the result. The request grammar has two files:
`private/key` for a path that is the byte 1, and `data/a` for any other. -/
def reader (mounts : List Mount) : Config where
  manifest := { denial := .errno, fs := some mounts }
  parse req := some (.fsRead (if isKey req then ["private", "key"] else ["data", "a"]))
  funcs := #[
    .guest { type := { params := [], results := [.i64] }, locals := 0, height := 5, code := #[.call 1, .ret true] },
    .host .fsRead]

/-- A host on which reading `private/key` gives `k`, and any other file gives 0. -/
def holding (k : UInt64) : Env := fun _ req =>
  { result := if isKey req then k else 0, bytes := .empty }

/-- The guest is about to ask for `private/key`: path at 0 with length 1, offset 0, no buffer. -/
def asks : State :=
  { start 0 100 with slots := #[0, 1, 0, 0, 0], mem := { bytes := ⟨#[1]⟩, max := 1 } }

def dataOnly : List Mount := [{ guest := ["data"], write := false, maxFile := 0 }]

/-- The premise of T4 holds for two hosts with different keys if only `data` is mounted. -/
theorem keys_are_denied (k₁ k₂ : UInt64) : ∀ hist req,
    (reader dataOnly).allows hist req = true → holding k₁ hist req = holding k₂ hist req := by
  intro hist req h
  by_cases hk : isKey req
  · have : (reader dataOnly).allows hist req = false := by
      simp [Policy.allows, Policy.action, Policy.permits, Policy.inMount, Action.secret?, reader, hk]
      decide
    simp [this] at h
  · simp [holding, hk]

/-- So the key makes no difference, and the guest sees `DENIED` (-1). -/
theorem denied_key_is_invisible (k : UInt64) :
    ∃ t, run (reader dataOnly) (holding k) asks = .done t ∧ t.slots = #[0xFFFFFFFFFFFFFFFF] := by
  rw [denied_noninterference _ _ (holding 0) _ (keys_are_denied k 0)]
  exact ⟨_, run_eq_iterate (n := 1) trivial, rfl⟩

/-- With `private` mounted, the same guest on the same hosts returns the key. T4 therefore does not
hold merely because the guest ignores the reply. -/
theorem allowed_key_is_visible (k : UInt64) :
    ∃ t, run (reader [{ guest := ["private"], write := false, maxFile := 0 }]) (holding k) asks = .done t
      ∧ t.slots = #[k] :=
  ⟨_, run_eq_iterate (n := 1) trivial, rfl⟩

end Instances
end Statements
