import Hematome.Machine

/-!
# Runs

Every step spends fuel (T1), so a run is a function that recurses on the fuel that is left. The
rest of this file prepares the first state of a module.
-/

namespace Hematome

/-! ## Fuel -/

theorem cost_pos (cfg : Config) (s : State) : 1 ≤ cost cfg s := by
  unfold cost callCost
  repeat' split
  all_goals (try simp only); omega

theorem result_next {s t : State} {m : Move} (h : m.result s = .next t) :
    t.fuel = s.fuel ∧ t.mem = s.mem := by
  cases m <;> simp only [Move.result, Result.next.injEq, reduceCtorEq] at h
  subst h; exact ⟨rfl, rfl⟩

theorem settle_fuel {s req out h ans t} (hs : settle s req out h ans = .next t) :
    t.fuel = s.fuel := by
  cases ans with
  | trap => contradiction
  | error => injection hs with hs; subst hs; rfl
  | reply =>
    simp only [settle] at hs
    split at hs <;> (injection hs with hs; subst hs; rfl)

theorem hostCall_fuel {cfg env fn s t} (h : hostCall cfg env fn s = .next t) :
    t.fuel = s.fuel := by
  simp only [hostCall] at h
  split at h
  · contradiction
  split at h
  · split at h
    · split at h
      · injection h with h; subst h; rfl
      · exact (settle_fuel h).trans rfl
    · contradiction
  · contradiction

theorem invoke_fuel {cfg env s i t} (h : invoke cfg env s i = .next t) : t.fuel = s.fuel := by
  simp only [invoke] at h
  split at h
  · contradiction
  split at h
  · contradiction
  · exact (result_next h).1
  · exact (hostCall_fuel h).trans rfl

theorem grow_fuel {limits s t} (h : grow limits s = .next t) : t.fuel ≤ s.fuel := by
  simp only [grow] at h
  split at h
  · contradiction
  split at h
  · injection h with h; rw [← h]; exact Nat.le_refl _
  split at h
  · contradiction
  split at h
  · contradiction
  · injection h with h; rw [← h]; exact Nat.sub_le _ _

theorem exec_fuel {cfg env s i t} (h : exec cfg env s i = .next t) : t.fuel ≤ s.fuel := by
  unfold exec at h
  split at h
  · unfold load at h
    repeat' split at h
    all_goals first | contradiction | (injection h with h; subst h; exact Nat.le_refl _)
  · unfold store at h
    repeat' split at h
    all_goals first | contradiction | (injection h with h; subst h; exact Nat.le_refl _)
  · injection h with h; subst h; exact Nat.le_refl _
  · exact grow_fuel h
  · exact Nat.le_of_eq (invoke_fuel h)
  · exact Nat.le_of_eq (invoke_fuel h)
  · exact Nat.le_of_eq (result_next h).1

/-- T1: every successful step strictly decreases fuel. -/
theorem step_fuel_lt {cfg env s t} (h : step cfg env s = .next t) : t.fuel < s.fuel := by
  unfold step at h
  split at h
  · contradiction
  split at h
  · contradiction
  · have := exec_fuel h
    have := cost_pos cfg s
    simp only at *; omega

/-- Runs until the machine returns or traps. -/
def run (cfg : Config) (env : Env) (s : State) : Result :=
  match _h : step cfg env s with
  | .next t => run cfg env t
  | r => r
termination_by s.fuel
decreasing_by exact step_fuel_lt _h

/-- The run is over: the machine returned or trapped. -/
def Halted : Result → Prop
  | .next _ => False
  | _ => True

/-- T2: a run halts, with at most `s.fuel` successful steps before the last transition. -/
theorem run_halts {cfg env s} :
    ∃ n, n ≤ s.fuel ∧ ∃ r, Halted r ∧ iterate cfg env n s = r ∧ run cfg env s = r := by
  fun_induction run cfg env s with
  | case1 s t h ih =>
    obtain ⟨n, hn, r, hr, hi, he⟩ := ih
    refine ⟨n + 1, by have := step_fuel_lt h; omega, r, hr, ?_, he⟩
    simp only [iterate, h, hi]
  | case2 s h =>
    refine ⟨0, Nat.zero_le _, step cfg env s, ?_, rfl, rfl⟩
    cases hs : step cfg env s with
    | next t => exact absurd hs (h t)
    | _ => trivial

/-- `run` agrees with every bounded iteration that reaches the end. -/
theorem run_eq_iterate {cfg env s n} (h : Halted (iterate cfg env n s)) :
    run cfg env s = iterate cfg env n s := by
  induction n generalizing s with
  | zero =>
    unfold run
    simp only [iterate] at h ⊢
    split
    · rename_i hs; rw [hs] at h; exact h.elim
    · rfl
  | succ n ih =>
    unfold run
    simp only [iterate] at h ⊢
    split
    · rename_i hs; simp only [hs] at h ⊢; exact ih h
    · rename_i hs
      split
      · rename_i t ht; exact absurd ht (hs t)
      · rfl

/-! ## Instantiation (4.5.4) -/

/-- What a validated module says about its first state. Constant expressions are already evaluated,
and `pageMax` is at most 65,536. -/
structure Program where
  pageMin  : Nat := 0
  pageMax  : Nat := 0
  tableMin : Nat := 0
  glob     : Array UInt64 := #[]
  /-- Table offset and function indices of each element segment. -/
  elements : List (Nat × List Nat) := []
  /-- Address and contents of each data segment. -/
  data     : List (Nat × ByteArray) := []
  start    : Option Nat := none

def writeTable (tbl : Array Nat) (offset : Nat) : List Nat → Array Nat
  | [] => tbl
  | f :: fs => writeTable (tbl.setIfInBounds offset (f + 1)) (offset + 1) fs

/-- Copies segments in order. The bounds hold after the check in `instantiate`. -/
def writeData (mem : Mem) : List (Nat × ByteArray) → Mem
  | [] => mem
  | (a, bytes) :: rest =>
    writeData (if h : a + bytes.size ≤ mem.bytes.size then mem.blit a bytes h else mem) rest

/-- Builds the first state. All segments are checked before any is copied, elements first. -/
def instantiate (p : Program) (fuel : Nat) : Result :=
  let mem := Mem.grow { bytes := .empty, max := p.pageMax } p.pageMin
  let s : State := {
    func := 0, op := 0, fuel, slots := #[], frames := #[], mem, tbl := .replicate p.tableMin 0
    glob := p.glob, hist := [], calls := 0 }
  if p.elements.any fun (o, fs) => o + fs.length > p.tableMin then .trap .tableOutOfBounds s
  else if p.data.any fun (a, b) => a + b.size > mem.bytes.size then .trap .memoryOutOfBounds s
  else .next { s with
    tbl := p.elements.foldl (fun t (o, fs) => writeTable t o fs) s.tbl, mem := writeData mem p.data }

/-- Calls `func` from outside with `args` on an empty stack, and pays for its locals. -/
def enter (cfg : Config) (func : Nat) (args : Array UInt64) (s : State) : Result :=
  match cfg.funcs[func]? with
  | some (.guest f) =>
    let s := { s with func, op := 0, slots := args }
    if s.fuel < f.entryCost then .trap .outOfFuel s
    else
      let paid := { s with fuel := s.fuel - f.entryCost }
      (paid.core.enter cfg.limits func f).result paid
  | _ => .trap .stuck s

/-- Instantiates a module, runs its start function if it has one, and calls `func`. `go` runs the
machine. It is a parameter so that a trace follows the same definition as `execute`. -/
def executeWith {m : Type → Type} [Monad m] (go : State → m Result) (cfg : Config) (p : Program)
    (func : Nat) (args : Array UInt64) (fuel : Nat) : m Result := do
  let call (func : Nat) (args : Array UInt64) : Result → m Result
    | .next s | .done s =>
      match enter cfg func args s with
      | .next s => go s
      | r => pure r
    | r => pure r
  let ready := instantiate p fuel
  let started ← match p.start with
    | some f => call f #[] ready
    | none => pure ready
  call func args started

/-- A whole invocation: instantiation, the start function and `func`. -/
def execute (cfg : Config) (env : Env) (p : Program) (func : Nat) (args : Array UInt64)
    (fuel : Nat) : Result :=
  Id.run (executeWith (fun s => pure (run cfg env s)) cfg p func args fuel)

/-! ## Non-interference -/

/-- Configurations and environments whose steps agree give equal runs. -/
theorem run_congr {cfg₁ cfg₂ : Config} {e₁ e₂ : Env}
    (h : ∀ s, step cfg₁ e₁ s = step cfg₂ e₂ s) (s : State) : run cfg₁ e₁ s = run cfg₂ e₂ s := by
  have same : ∀ n s, iterate cfg₁ e₁ n s = iterate cfg₂ e₂ n s := by
    intro n
    induction n with
    | zero => exact h
    | succ n ih => intro s; simp only [iterate, h, ih]
  obtain ⟨n, _, r, hr, hi, he⟩ := run_halts (cfg := cfg₁) (env := e₁) (s := s)
  subst hi
  rw [he, same, run_eq_iterate (same n s ▸ hr)]

/-- T4: replies to denied requests cannot influence a run. -/
theorem denied_noninterference {cfg : Config} {e₁ e₂ : Env} (h : EnvAgree cfg.toPolicy e₁ e₂)
    (s : State) : run cfg e₁ s = run cfg e₂ s :=
  run_congr (fun s => by unfold step exec invoke; simp only [hostCall, answer_agree h]) s

/-- T4 from instantiation to the end. -/
theorem execute_noninterference {cfg : Config} {e₁ e₂ : Env} (h : EnvAgree cfg.toPolicy e₁ e₂)
    (p : Program) (func : Nat) (args : Array UInt64) (fuel : Nat) :
    execute cfg e₁ p func args fuel = execute cfg e₂ p func args fuel := by
  simp only [execute, denied_noninterference h]

/-- Without a `secret` section, a run does not depend on the scanner and so not on any secret. -/
theorem secret_independence {cfg : Config} (hs : cfg.manifest.secret = none)
    (scan : ByteArray → Bool) (env : Env) (s : State) :
    run { cfg with scan } env s = run cfg env s := by
  refine run_congr (fun s => ?_) s
  have h := answer_scan cfg.toPolicy hs scan env
  unfold step exec invoke hostCall
  simp only [h]
  rfl

end Hematome
