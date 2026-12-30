import Hematome.Run

/-!
# Memory safety

`accesses` lists the ranges of guest memory that an instruction reads or writes, and `writes` is the
one range that it changes. Both match on the instruction exactly as `exec` does. The memory
primitives require a bounds proof of their own, so a range that `accesses` forgot would still be in
bounds.
-/

namespace Hematome

abbrev Range.InBounds (r : Range) (mem : Mem) : Prop := r.addr + r.len ≤ mem.bytes.size

def Range.Contains (r : Range) (i : Nat) : Prop := r.addr ≤ i ∧ i < r.addr + r.len

def Range.empty : Range := { addr := 0, len := 0 }

/-- A host call reads its request buffers and may fill its reply buffer. -/
def callAccesses (cfg : Config) (s : State) (i : Instr) : List Range :=
  match cfg.callee s i with
  | .error _ => []
  | .ok f =>
    match cfg.funcs[f]? with
    | some (.host fn) =>
      let a := fn.args (argSlots s.slots i)
      a.out :: a.inputs
    | _ => []

/-- Every range of guest memory that the instruction at the current position reads or writes. -/
def accesses (cfg : Config) (s : State) : List Range :=
  match cfg.fetch s with
  | some (.load _ bytes _ offset) =>
    (loadAddr s.slots offset).toList.map fun addr => { addr, len := bytes }
  | some (.store _ bytes offset) =>
    (storeAddr s.slots offset).toList.map fun addr => { addr, len := bytes }
  | some (.call f) => callAccesses cfg s (.call f)
  | some (.callIndirect t) => callAccesses cfg s (.callIndirect t)
  | _ => []

/-- The part of the buffer `out` that an answer fills. -/
def Answer.writes (out : Range) : Answer → Range
  | .reply rep =>
    if rep.bytes.size ≤ out.len then { addr := out.addr, len := rep.bytes.size } else .empty
  | _ => .empty

def callWrites (cfg : Config) (env : Env) (s : State) (i : Instr) : Range :=
  match cfg.callee s i with
  | .error _ => .empty
  | .ok f =>
    match cfg.funcs[f]? with
    | some (.host fn) =>
      let a := fn.args (argSlots s.slots i)
      if fn = .fuelRemaining then .empty
      else (cfg.answer env s.hist (fn.request a s.mem)).writes a.out
    | _ => .empty

/-- The range that the instruction at the current position changes. Growth adds bytes and changes
none. -/
def writes (cfg : Config) (env : Env) (s : State) : Range :=
  match cfg.fetch s with
  | some (.store _ bytes offset) =>
    match storeAddr s.slots offset with
    | some addr => { addr, len := bytes }
    | none => .empty
  | some (.call f) => callWrites cfg env s (.call f)
  | some (.callIndirect t) => callWrites cfg env s (.callIndirect t)
  | _ => .empty

/-- The instruction at the current position writes the byte at `i`. -/
def Written (cfg : Config) (env : Env) (s : State) (i : Nat) : Prop := (writes cfg env s).Contains i

/-- Every byte of `m` outside `r` has the same value in `m'`. -/
def Kept (m m' : Mem) (r : Range) : Prop :=
  ∀ i, i < m.bytes.size → ¬ r.Contains i → m'.bytes[i]? = m.bytes[i]?

theorem Kept.refl (m : Mem) (r : Range) : Kept m m r := fun _ _ _ => rfl

theorem settle_kept {s req out h ans t} (hs : settle s req out h ans = .next t) :
    Kept s.mem t.mem (ans.writes out) := by
  intro i _ hw
  cases ans with
  | trap => contradiction
  | error => injection hs with hs; rw [← hs]; rfl
  | reply rep =>
    simp only [settle] at hs
    split at hs
    · rename_i hc
      injection hs with hs; rw [← hs]
      simp only [Answer.writes, hc, ite_true, Range.Contains] at hw
      exact Mem.blit_outside _ _ _ _ _ (by omega)
    · injection hs with hs; rw [← hs]; rfl

theorem grow_kept {limits s t} (h : grow limits s = .next t) (r : Range) : Kept s.mem t.mem r := by
  intro i hi _
  simp only [grow] at h
  split at h
  · contradiction
  split at h
  · injection h with h; rw [← h]
  split at h
  · contradiction
  split at h
  · contradiction
  · injection h with h; rw [← h]
    simp only [Mem.grow_get]
    split
    · omega
    · rfl

theorem invoke_safe {cfg env s i t} (h : invoke cfg env s i = .next t) :
    (∀ r ∈ callAccesses cfg s i, r.InBounds s.mem) ∧
    Kept s.mem t.mem (callWrites cfg env s i) := by
  simp only [invoke] at h
  unfold callAccesses callWrites
  split at h
  · contradiction
  rename_i f hf
  simp only [hf]
  split at h
  · contradiction
  · rename_i g hg
    simp only [hg]
    exact ⟨by simp, (result_next h).2 ▸ Kept.refl _ _⟩
  · rename_i fn hg
    simp only [hg]
    simp only [hostCall] at h
    split at h
    · contradiction
    split at h
    · rename_i hall
      split at h
      · rename_i hout
        constructor
        · intro r hr
          cases hr with
          | head => exact hout
          | tail _ hr => exact of_decide_eq_true (List.all_eq_true.mp hall r hr)
        · split at h
          · injection h with h; rw [← h]; exact Kept.refl _ _
          · rename_i hfn
            simpa [hfn] using settle_kept h
      · contradiction
    · contradiction

theorem exec_safe {cfg env s i t} (hf : cfg.fetch s = some i) (h : exec cfg env s i = .next t) :
    (∀ r ∈ accesses cfg s, r.InBounds s.mem) ∧ Kept s.mem t.mem (writes cfg env s) := by
  unfold accesses writes
  simp only [hf]
  cases i
  case load w bytes signed offset =>
    simp only [exec, load] at h
    split at h
    · contradiction
    rename_i a ha
    split at h
    · rename_i hb
      injection h with h
      exact ⟨by simpa [ha] using hb, h ▸ Kept.refl _ _⟩
    · contradiction
  case store w bytes offset =>
    simp only [exec, store] at h
    split at h
    · contradiction
    rename_i a ha
    split at h
    · rename_i hb
      injection h with h
      refine ⟨by simpa [ha] using hb, ?_⟩
      rw [← h]; intro i _ hw
      simp only [ha, Range.Contains] at hw
      exact Mem.write_outside _ _ _ _ _ _ (by omega)
    · contradiction
  case call f => exact invoke_safe h
  case callIndirect ty => exact invoke_safe h
  case memoryGrow => exact ⟨by simp, grow_kept h _⟩
  case memorySize =>
    simp only [exec] at h
    injection h with h
    exact ⟨by simp, h ▸ Kept.refl _ _⟩
  all_goals
    simp only [exec] at h
    exact ⟨by simp, (result_next h).2 ▸ Kept.refl _ _⟩

/-- T3: a step accesses memory in bounds, and bytes that it does not write keep their value. -/
theorem step_mem_safe {cfg env s t} (h : step cfg env s = .next t) :
    (∀ r ∈ accesses cfg s, r.InBounds s.mem) ∧ Kept s.mem t.mem (writes cfg env s) := by
  unfold step at h
  split at h
  · contradiction
  rename_i i hf
  split at h
  · contradiction
  · exact exec_safe (s := { s with fuel := s.fuel - cost cfg s }) hf h

end Hematome
