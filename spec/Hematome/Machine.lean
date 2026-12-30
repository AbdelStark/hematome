import Hematome.Mem
import Hematome.Numeric

/-!
# The machine

A small-step machine over flat code. `step` pays for the instruction first and then executes it.
Section numbers refer to the WebAssembly 1.0 core specification.
-/

namespace Hematome

/-! ## Flat code -/

inductive ValType where | i32 | i64
deriving DecidableEq, Repr, Inhabited

structure FuncType where
  params  : List ValType
  results : List ValType
deriving DecidableEq, Repr, Inhabited

/-- Effect of a taken branch: the op to continue at, whether the top slot is carried along, and how
many slots to remove below it. -/
structure Target where
  op   : Nat
  keep : Bool
  drop : Nat
deriving DecidableEq, Repr, Inhabited

/-- Flat code has no blocks: the validator resolved every label to an op index. -/
inductive Instr where
  -- Control (4.4.5). `jump` ends a then-arm, and `brUnless` starts an `if`.
  | unreachable | nop
  | jump (op : Nat) | br (t : Target) | brIf (t : Target) | brUnless (op : Nat)
  | brTable (targets : Array Target) (default : Target)
  | ret (keep : Bool)
  -- Parametric (4.4.2) and variable instructions (4.4.3)
  | drop | select
  | localGet (i : Nat) | localSet (i : Nat) | localTee (i : Nat)
  | globalGet (i : Nat) | globalSet (i : Nat)
  -- Numeric (4.4.1)
  | const (w : Width) (v : UInt64)
  | unary (op : Unary) | bin (w : Width) (op : BinOp) | rel (w : Width) (op : RelOp)
deriving DecidableEq, Repr, Inhabited

/-- A compiled function. `locals` does not count parameters, and `height` is the greatest number of
operands on the stack at any reachable instruction. -/
structure Func where
  type   : FuncType
  locals : Nat
  height : Nat
  code   : Array Instr
deriving Inhabited

/-! ## State -/

/-- An activation. `func` and `returnOp` say where the caller continues, and `base` is the slot of
the first local of this activation. -/
structure Frame where
  func     : Nat
  returnOp : Nat
  base     : Nat
deriving DecidableEq, Repr, Inhabited

/-- What stays fixed during a run. -/
structure Config where
  funcs : Array Func

structure State where
  func   : Nat
  op     : Nat
  fuel   : Nat
  /-- Locals and operands of every activation. A caller's arguments are its callee's first locals. -/
  slots  : Array UInt64
  frames : Array Frame
  mem    : Mem
  glob   : Array UInt64

inductive Result where
  | next (s : State)
  | done (s : State)
  | trap (code : Trap) (s : State)

/-! ## Instructions that touch neither memory nor host -/

/-- The part of the state that these instructions can see and change. That they leave memory and
fuel alone therefore needs no argument. -/
structure Core where
  func   : Nat
  op     : Nat
  slots  : Array UInt64
  frames : Array Frame
  glob   : Array UInt64

inductive Move where
  | next (c : Core)
  | done (c : Core)
  | trap (code : Trap)

namespace Core

/-- Slot of the first local of the running activation. -/
def base (c : Core) : Nat :=
  match c.frames.back? with
  | some f => f.base
  | none => 0

/-- Continues at the next op with new slots. -/
def advance (c : Core) (slots : Array UInt64) : Move := .next { c with op := c.op + 1, slots }

/-- Removes `drop` slots, below the top one if that is kept (4.4.5, `br`). -/
def unwind (slots : Array UInt64) (keep : Bool) (drop : Nat) : Array UInt64 :=
  match keep, slots.back? with
  | true, some v => (slots.shrink (slots.size - 1 - drop)).push v
  | _, _ => slots.shrink (slots.size - drop)

def goto (c : Core) (t : Target) : Core :=
  { c with op := t.op, slots := unwind c.slots t.keep t.drop }

/-- Applies `f` to the top slot. -/
def top (c : Core) (f : UInt64 → Move) : Move :=
  match c.slots.back? with
  | some v => f v
  | none => .trap .stuck

/-- Applies `f` to the two top slots and replaces them with its value. -/
def binary (c : Core) (f : UInt64 → UInt64 → Except Trap UInt64) : Move :=
  if h : 2 ≤ c.slots.size then
    match f (c.slots[c.slots.size - 2]) (c.slots[c.slots.size - 1]) with
    | .ok v => c.advance (c.slots.pop.setIfInBounds (c.slots.size - 2) v)
    | .error t => .trap t
  else .trap .stuck

/-- Leaves the running activation (4.4.7). The result of the first one ends the run. -/
def ret (c : Core) (keep : Bool) : Move :=
  match c.frames.back? with
  | none => .trap .stuck
  | some f =>
    let kept := if keep then 1 else 0
    let c' := { c with
      slots  := unwind c.slots keep (c.slots.size - kept - f.base)
      frames := c.frames.pop }
    if c.frames.size = 1 then .done c' else .next { c' with func := f.func, op := f.returnOp }

/-- Executes one instruction. An operand that a validated module would have provided is missing in
the `stuck` cases. -/
def move (c : Core) : Instr → Move
  | .unreachable => .trap .unreachable
  | .nop => c.advance c.slots
  | .jump op => .next { c with op }
  | .br t => .next (c.goto t)
  | .brIf t => c.top fun v =>
    if v ≠ 0 then .next ({ c with slots := c.slots.pop }.goto t) else c.advance c.slots.pop
  | .brUnless op => c.top fun v =>
    if v = 0 then .next { c with op, slots := c.slots.pop } else c.advance c.slots.pop
  | .brTable targets default => c.top fun v =>
    .next ({ c with slots := c.slots.pop }.goto (targets.getD v.toNat default))
  | .ret keep => c.ret keep
  | .drop => c.top fun _ => c.advance c.slots.pop
  | .select =>
    if h : 3 ≤ c.slots.size then
      let n := c.slots.size
      let v := if c.slots[n - 1] ≠ 0 then c.slots[n - 3] else c.slots[n - 2]
      c.advance (c.slots.pop.pop.setIfInBounds (n - 3) v)
    else .trap .stuck
  | .localGet i =>
    match c.slots[c.base + i]? with
    | some v => c.advance (c.slots.push v)
    | none => .trap .stuck
  | .localSet i => c.top fun v => c.advance (c.slots.pop.setIfInBounds (c.base + i) v)
  | .localTee i => c.top fun v => c.advance (c.slots.setIfInBounds (c.base + i) v)
  | .globalGet i =>
    match c.glob[i]? with
    | some v => c.advance (c.slots.push v)
    | none => .trap .stuck
  | .globalSet i => c.top fun v =>
    .next { c with op := c.op + 1, slots := c.slots.pop, glob := c.glob.setIfInBounds i v }
  | .const _ v => c.advance (c.slots.push v)
  | .unary op => c.top fun v => c.advance (c.slots.pop.push (Num.unary op v))
  | .bin w op => c.binary (Num.bin w op)
  | .rel w op => c.binary fun a b => .ok (Num.rel w op a b)

end Core

/-! ## Steps -/

def State.core (s : State) : Core :=
  { func := s.func, op := s.op, slots := s.slots, frames := s.frames, glob := s.glob }

def State.withCore (s : State) (c : Core) : State :=
  { s with func := c.func, op := c.op, slots := c.slots, frames := c.frames, glob := c.glob }

/-- A trap leaves the state as it was before the instruction. -/
def Move.result (s : State) : Move → Result
  | .next c => .next (s.withCore c)
  | .done c => .done (s.withCore c)
  | .trap t => .trap t s

/-- The instruction at the current position. -/
def Config.fetch (cfg : Config) (s : State) : Option Instr := do
  (← cfg.funcs[s.func]?).code[s.op]?

/-- Fuel for the instruction at the current position (RFC-0004). -/
def cost (_cfg : Config) (_s : State) : Nat := 1

/-- Pays for one instruction and executes it. An instruction that cannot be paid for has no effect
and is not charged. One that traps for another reason has been paid for. -/
def step (cfg : Config) (s : State) : Result :=
  match cfg.fetch s with
  | none => .trap .stuck s
  | some i =>
    if s.fuel < cost cfg s then .trap .outOfFuel s
    else
      let paid := { s with fuel := s.fuel - cost cfg s }
      (paid.core.move i).result paid

/-- Up to `n` successful steps and the transition after them. -/
def iterate (cfg : Config) : Nat → State → Result
  | 0, s => step cfg s
  | n + 1, s =>
    match step cfg s with
    | .next t => iterate cfg n t
    | r => r

end Hematome
