import Hematome.Mem
import Hematome.Numeric

/-!
# The machine

A small-step machine over flat code. `step` pays for the instruction first and then executes it.
The host appears only as an environment that answers requests.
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
  -- Memory (4.4.4). `bytes` is the access width, and `w` the width of the operand or result.
  | load (w : Width) (bytes : Nat) (signed : Bool) (offset : Nat)
  | store (w : Width) (bytes : Nat) (offset : Nat)
  | memorySize | memoryGrow
  -- Calls (4.4.7)
  | call (func : Nat) | callIndirect (type : Nat)
deriving DecidableEq, Repr, Inhabited

/-- A compiled function. `locals` does not count parameters, and `height` is the greatest number of
operands on the stack at any reachable instruction. -/
structure Func where
  type   : FuncType
  locals : Nat
  height : Nat
  code   : Array Instr
deriving Inhabited

/-! ## Host -/

/-- The functions of the import module `hematome_v1` (RFC-0005). -/
inductive HostFn where
  | netSend | fsRead | fsWrite | fsStat | fsList | clockNow | secretOpen | secretSign | fuelRemaining
deriving DecidableEq, Repr, Inhabited

def HostFn.type (fn : HostFn) : FuncType where
  params := match fn with
    | .netSend => [.i32, .i32, .i32, .i32]
    | .fsRead => [.i32, .i32, .i64, .i32, .i32]
    | .fsWrite => [.i32, .i32, .i64, .i32, .i32, .i32]
    | .fsStat => [.i32, .i32, .i32]
    | .fsList => [.i32, .i32, .i32, .i32, .i32]
    | .clockNow => []
    | .secretOpen => [.i32, .i32]
    | .secretSign => [.i32, .i32, .i32, .i32, .i32]
    | .fuelRemaining => []
  results := [.i64]

/-- A range of guest memory. -/
structure Range where
  addr : Nat
  len  : Nat
deriving DecidableEq, Repr, Inhabited

/-- The arguments of a host call: plain numbers, buffers to read, and the buffer for the reply. -/
structure HostArgs where
  scalars : List UInt64 := []
  inputs  : List Range := []
  out     : Range := { addr := 0, len := 0 }

/-- Splits the arguments `a` of `fn` (RFC-0005, table of functions). -/
def HostFn.split (fn : HostFn) (a : Array UInt64) : HostArgs :=
  let num (i : Nat) := a.getD i 0
  let range (i : Nat) : Range := { addr := (num i).toNat, len := (num (i + 1)).toNat }
  match fn with
  | .netSend => { inputs := [range 0], out := range 2 }
  | .fsRead => { inputs := [range 0], scalars := [num 2], out := range 3 }
  | .fsWrite => { inputs := [range 0, range 3], scalars := [num 2, num 5] }
  | .fsStat => { inputs := [range 0], out := { addr := (num 2).toNat, len := 16 } }
  | .fsList => { inputs := [range 0], scalars := [num 2], out := range 3 }
  | .secretOpen => { inputs := [range 0] }
  | .secretSign => { inputs := [range 1], scalars := [num 0], out := range 3 }
  | .clockNow | .fuelRemaining => {}

/-- What the host is asked. The bytes are copies, so later writes of the guest do not change them. -/
structure Request where
  fn      : HostFn
  scalars : List UInt64
  inputs  : List ByteArray
  cap     : Nat

/-- What the host answers: the result of the call, and the bytes for the reply buffer. -/
structure Reply where
  result : UInt64
  bytes  : ByteArray

structure Exchange where
  request : Request
  reply   : Reply

/-- The host. Its answer can depend on every earlier exchange, newest first. -/
abbrev Env := List Exchange → Request → Reply

/-- A function that can be called. -/
inductive Callee where
  | guest (f : Func)
  | host (fn : HostFn)
deriving Inhabited

def Callee.type : Callee → FuncType
  | .guest f => f.type
  | .host fn => fn.type

/-! ## State -/

/-- An activation. `func` and `returnOp` say where the caller continues, and `base` is the slot of
the first local of this activation. -/
structure Frame where
  func     : Nat
  returnOp : Nat
  base     : Nat
deriving DecidableEq, Repr, Inhabited

/-- Resource limits of a run. Section 03 owns the defaults. -/
structure Limits where
  pages     : Nat := 256
  depth     : Nat := 1024
  slots     : Nat := 65536
  hostCalls : Nat := 10000

/-- What stays fixed during a run. `funcs` is the function index space, imports first. -/
structure Config where
  funcs  : Array Callee
  types  : Array FuncType := #[]
  limits : Limits := {}

structure State where
  func   : Nat
  op     : Nat
  fuel   : Nat
  /-- Locals and operands of every activation. A caller's arguments are its callee's first locals. -/
  slots  : Array UInt64
  frames : Array Frame
  mem    : Mem
  /-- One entry per table element: the function index plus one, or zero if it is not initialized. -/
  tbl    : Array Nat
  glob   : Array UInt64
  /-- Exchanges with the host, newest first. -/
  hist   : List Exchange
  /-- Host calls so far, including those that did not reach the host. -/
  calls  : Nat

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

/-- Enters `f`, whose arguments are on the stack (4.4.7). Fresh locals are zero. -/
def enter (c : Core) (limits : Limits) (func : Nat) (f : Func) : Move :=
  let params := f.type.params.length
  if c.slots.size < params then .trap .stuck
  else if c.frames.size ≥ limits.depth then .trap .callDepthExceeded
  else if c.slots.size + f.locals + f.height > limits.slots then .trap .valueStackExceeded
  else .next { c with
    func, op := 0
    slots  := f.locals.repeat (·.push 0) c.slots
    frames := c.frames.push { func := c.func, returnOp := c.op + 1, base := c.slots.size - params } }

/-- Executes one instruction. An operand that a validated module would have provided is missing in
the `stuck` cases. `exec` handles the instructions in the last case. -/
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
  | .load .. | .store .. | .memorySize | .memoryGrow | .call _ | .callIndirect _ => .trap .stuck

end Core

def State.core (s : State) : Core :=
  { func := s.func, op := s.op, slots := s.slots, frames := s.frames, glob := s.glob }

def State.withCore (s : State) (c : Core) : State :=
  { s with func := c.func, op := c.op, slots := c.slots, frames := c.frames, glob := c.glob }

/-- A trap leaves the state as it was before the instruction. -/
def Move.result (s : State) : Move → Result
  | .next c => .next (s.withCore c)
  | .done c => .done (s.withCore c)
  | .trap t => .trap t s

/-! ## Memory instructions -/

/-- Effective address of a load: the top slot plus the offset. The sum cannot wrap (4.4.4). -/
def loadAddr (slots : Array UInt64) (offset : Nat) : Option Nat :=
  slots.back?.map (·.toNat + offset)

/-- Effective address of a store: the slot below the value, plus the offset. -/
def storeAddr (slots : Array UInt64) (offset : Nat) : Option Nat :=
  if h : 2 ≤ slots.size then some (slots[slots.size - 2].toNat + offset) else none

/-- Extends the sign bit of the low `bytes` bytes to width `w`. -/
def signExtend (w : Width) (bytes : Nat) (v : UInt64) : UInt64 :=
  let shift := UInt64.ofNat (64 - 8 * bytes)
  let wide := ((v <<< shift).toInt64 >>> shift.toInt64).toUInt64
  match w with
  | .w32 => wide.toUInt32.toUInt64
  | .w64 => wide

def load (s : State) (w : Width) (bytes : Nat) (signed : Bool) (offset : Nat) : Result :=
  match loadAddr s.slots offset with
  | none => .trap .stuck s
  | some a =>
    if h : a + bytes ≤ s.mem.bytes.size then
      let v := s.mem.read a bytes h
      .next { s with
        op := s.op + 1, slots := s.slots.pop.push (if signed then signExtend w bytes v else v) }
    else .trap .memoryOutOfBounds s

def store (s : State) (bytes : Nat) (offset : Nat) : Result :=
  match storeAddr s.slots offset with
  | none => .trap .stuck s
  | some a =>
    if h : a + bytes ≤ s.mem.bytes.size then
      .next { s with
        op := s.op + 1, slots := s.slots.pop.pop, mem := s.mem.write a bytes (s.slots.back?.getD 0) h }
    else .trap .memoryOutOfBounds s

/-- `memory.grow` (4.4.4). Growth past the maximum of the module gives -1, which the module can
handle. Growth past the limit of the sandbox traps. New pages are paid for before they exist. -/
def grow (limits : Limits) (s : State) : Result :=
  match s.slots.back? with
  | none => .trap .stuck s
  | some n =>
    let pages := s.mem.pages + n.toNat
    if pages > s.mem.max then .next { s with op := s.op + 1, slots := s.slots.pop.push 0xFFFFFFFF }
    else if pages > limits.pages then .trap .memoryLimitExceeded s
    else if s.fuel < 1024 * n.toNat then .trap .outOfFuel s
    else .next { s with
      op := s.op + 1, fuel := s.fuel - 1024 * n.toNat, mem := s.mem.grow n.toNat
      slots := s.slots.pop.push (UInt64.ofNat s.mem.pages) }

/-! ## Calls -/

/-- The function that a call reaches, checked in the order of 4.4.7: table bounds, element, type. -/
def Config.callee (cfg : Config) (s : State) : Instr → Except Trap Nat
  | .call f => .ok f
  | .callIndirect type =>
    match s.slots.back? with
    | none => .error .stuck
    | some i =>
      match s.tbl[i.toNat]? with
      | none => .error .tableOutOfBounds
      | some 0 => .error .uninitializedElement
      | some (f + 1) =>
        match cfg.funcs[f]?, cfg.types[type]? with
        | some c, some t => if c.type = t then .ok f else .error .indirectCallTypeMismatch
        | _, _ => .error .stuck
  | _ => .error .stuck

/-- The stack below the table index that `call_indirect` consumes. -/
def argSlots (slots : Array UInt64) : Instr → Array UInt64
  | .callIndirect _ => slots.pop
  | _ => slots

def HostFn.args (fn : HostFn) (slots : Array UInt64) : HostArgs :=
  fn.split (slots.extract (slots.size - fn.type.params.length) slots.size)

/-- Copies the request out of guest memory. -/
def HostFn.request (fn : HostFn) (a : HostArgs) (mem : Mem) : Request where
  fn
  scalars := a.scalars
  inputs := a.inputs.map fun r => mem.bytes.extract r.addr (r.addr + r.len)
  cap := a.out.len

/-- A guest error code as a slot (section 03). -/
def errno (n : Nat) : UInt64 := 0 - UInt64.ofNat n

/-- Ends a host call: `v` replaces its arguments. -/
def State.reply (s : State) (fn : HostFn) (v : UInt64) : State :=
  { s with op := s.op + 1, slots := (s.slots.shrink (s.slots.size - fn.type.params.length)).push v }

/-- Stores a reply. One that is longer than the buffer changes no memory. -/
def settle (s : State) (req : Request) (out : Range) (h : out.addr + out.len ≤ s.mem.bytes.size)
    (rep : Reply) : Result :=
  if hc : rep.bytes.size ≤ out.len then
    .next { s.reply req.fn rep.result with
      hist := { request := req, reply := rep } :: s.hist
      mem  := s.mem.blit out.addr rep.bytes (Nat.le_trans (Nat.add_le_add_left hc _) h) }
  else .next { s.reply req.fn (errno 4) with hist := { request := req, reply := rep } :: s.hist }

/-- Calls the host. Every range is checked before the host sees anything. -/
def hostCall (cfg : Config) (env : Env) (fn : HostFn) (s : State) : Result :=
  let a := fn.args s.slots
  if s.calls ≥ cfg.limits.hostCalls then .trap .hostCallLimit s
  else if a.inputs.all fun r => r.addr + r.len ≤ s.mem.bytes.size then
    if h : a.out.addr + a.out.len ≤ s.mem.bytes.size then
      let counted := { s with calls := s.calls + 1 }
      if fn = .fuelRemaining then .next (counted.reply fn (UInt64.ofNat s.fuel))
      else
        let req := fn.request a s.mem
        settle counted req a.out h (env s.hist req)
    else .trap .memoryOutOfBounds s
  else .trap .memoryOutOfBounds s

def invoke (cfg : Config) (env : Env) (s : State) (i : Instr) : Result :=
  match cfg.callee s i with
  | .error t => .trap t s
  | .ok f =>
    match cfg.funcs[f]? with
    | none => .trap .stuck s
    | some (.guest g) =>
      ({ s.core with slots := argSlots s.slots i }.enter cfg.limits f g).result s
    | some (.host fn) => hostCall cfg env fn { s with slots := argSlots s.slots i }

/-! ## Steps -/

def ceilDiv (a b : Nat) : Nat := (a + b - 1) / b

/-- Entering a function costs one unit per eight locals, because they are zeroed. -/
def Func.entryCost (f : Func) : Nat := ceilDiv f.locals 8

/-- A host call costs 65 units, and one per 64 bytes of request and of reply buffer. -/
def callCost (cfg : Config) (s : State) (i : Instr) : Nat :=
  match cfg.callee s i with
  | .error _ => 1
  | .ok f =>
    match cfg.funcs[f]? with
    | none => 1
    | some (.guest g) => 1 + g.entryCost
    | some (.host fn) =>
      let a := fn.args (argSlots s.slots i)
      65 + ceilDiv (a.inputs.foldl (fun n r => n + r.len) 0) 64 + ceilDiv a.out.len 64

/-- The instruction at the current position. -/
def Config.fetch (cfg : Config) (s : State) : Option Instr :=
  match cfg.funcs[s.func]? with
  | some (.guest f) => f.code[s.op]?
  | _ => none

/-- Fuel for the instruction at the current position (RFC-0004). `grow` charges for new pages. -/
def cost (cfg : Config) (s : State) : Nat :=
  match cfg.fetch s with
  | some (.call f) => callCost cfg s (.call f)
  | some (.callIndirect t) => callCost cfg s (.callIndirect t)
  | _ => 1

/-- Executes an instruction that has been paid for. -/
def exec (cfg : Config) (env : Env) (s : State) : Instr → Result
  | .load w bytes signed offset => load s w bytes signed offset
  | .store _ bytes offset => store s bytes offset
  | .memorySize =>
    .next { s with op := s.op + 1, slots := s.slots.push (UInt64.ofNat s.mem.pages) }
  | .memoryGrow => grow cfg.limits s
  | .call f => invoke cfg env s (.call f)
  | .callIndirect t => invoke cfg env s (.callIndirect t)
  | i => (s.core.move i).result s

/-- Pays for one instruction and executes it. An instruction that cannot be paid for has no effect
and is not charged. One that traps for another reason has been paid for. -/
def step (cfg : Config) (env : Env) (s : State) : Result :=
  match cfg.fetch s with
  | none => .trap .stuck s
  | some i =>
    if s.fuel < cost cfg s then .trap .outOfFuel s
    else exec cfg env { s with fuel := s.fuel - cost cfg s } i

/-- Up to `n` successful steps and the transition after them. -/
def iterate (cfg : Config) (env : Env) : Nat → State → Result
  | 0, s => step cfg env s
  | n + 1, s =>
    match step cfg env s with
    | .next t => iterate cfg env n t
    | r => r

end Hematome
