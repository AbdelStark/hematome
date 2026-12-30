import Hematome.Module
import Std.Data.HashSet

/-!
# Validation and flat code

Type-checks a module (chapter 3 and appendix 7.3 of the WebAssembly 1.0 core specification) and
compiles its functions. Flat code decides at which instruction fuel runs out, so the Blood
compiler must produce the same code. RFC-0002 defines it:

- Code that the type checker calls unreachable is checked and not emitted.
- `block`, `loop` and `end` emit nothing. The last `end` of a function always emits `return`.
- `if` emits a branch to its else-arm or its end. `else` emits a jump to the end if the end of the
  then-arm is reachable.

Branches are emitted with a label number. A second pass replaces labels by op indices.
-/

namespace Hematome

/-- Why a well-formed module is not valid. Section 03 owns the numbers. -/
inductive InvalidCode where
  | typeMismatch | unknownType | unknownFunc | unknownTable | unknownMemory | unknownGlobal
  | unknownLocal | unknownLabel | resultArity | alignment | immutableGlobal | constantRequired
  | duplicateExport | multipleTables | multipleMemories | boundsOrder | memorySize | startType
deriving DecidableEq, Repr, Inhabited

def InvalidCode.code : InvalidCode → Nat
  | .typeMismatch => 1 | .unknownType => 2 | .unknownFunc => 3 | .unknownTable => 4
  | .unknownMemory => 5 | .unknownGlobal => 6 | .unknownLocal => 7 | .unknownLabel => 8
  | .resultArity => 9 | .alignment => 10 | .immutableGlobal => 11 | .constantRequired => 12
  | .duplicateExport => 13 | .multipleTables => 14 | .multipleMemories => 15 | .boundsOrder => 16
  | .memorySize => 17 | .startType => 18

/-- `func` is an index in the function index space, or none outside function bodies. `pos` is the
byte offset of the instruction, or 0 if the wrong item is not an instruction. -/
structure InvalidError where
  func : Option Nat := none
  pos  : Nat := 0
  code : InvalidCode
deriving DecidableEq, Repr

/-- A function with the byte offset of the instruction behind each op. -/
structure Compiled where
  func    : Func
  offsets : Array Nat

/-- The value of a constant expression. -/
inductive Init where
  | const (v : UInt64)
  | global (i : Nat)
deriving DecidableEq, Repr, Inhabited

/-- A valid module: its functions as flat code, and the values of its constant expressions in the
order of the globals, element segments and data segments. -/
structure Valid where
  module   : Module
  funcs    : Array Compiled
  globals  : Array Init
  elements : Array Init
  data     : Array Init

/-- The index spaces, imports first. `imported` counts the imported globals. -/
structure Space where
  types    : Array FuncType
  funcs    : Array Nat := #[]
  globals  : Array GlobalType := #[]
  imported : Nat := 0
  tables   : Nat := 0
  memories : Nat := 0

/-! ## Function bodies -/

namespace Check

/-- An open block. `result` is the type that it leaves behind. -/
structure Block where
  isLoop    : Bool := false
  result    : Option ValType
  /-- Operands below the block. -/
  height    : Nat := 0
  /-- The rest of this arm is unreachable. -/
  dead      : Bool := false
  /-- The whole block is unreachable. -/
  skipped   : Bool := false
  /-- Where a branch to this block goes. -/
  label     : Nat
  /-- The label of the else-arm of an `if`, as long as that arm has not started. -/
  otherwise : Option Nat := none
deriving Inhabited

structure State where
  space    : Space
  locals   : Array ValType
  pos      : Nat := 0
  /-- Operand types. `none` stands for any type, which unreachable code can produce. -/
  operands : Array (Option ValType) := #[]
  /-- Innermost block last. The function body is the first one. -/
  blocks   : Array Block
  /-- Greatest number of operands in reachable code. -/
  height   : Nat := 0
  code     : Array (Nat × Instr) := #[]
  /-- The op index of each label. -/
  labels   : Array Nat

end Check

abbrev Check := StateT Check.State (Except InvalidCode)

namespace Check

def refuse {α : Type} (code : InvalidCode) : Check α := throw code

def require (ok : Bool) (code : InvalidCode) : Check Unit := unless ok do refuse code

def lookup {α : Type} (a : Array α) (i : Nat) (code : InvalidCode) : Check α :=
  match a[i]? with
  | some x => return x
  | none => refuse code

def live : Check Bool := do
  let b := (← get).blocks.back!
  return !b.dead && !b.skipped

def emit (i : Instr) : Check Unit := do
  if ← live then modify fun s => { s with code := s.code.push (s.pos, i) }

def newLabel : Check Nat := modifyGet fun s => (s.labels.size, { s with labels := s.labels.push 0 })

/-- Puts a label in front of the next op. -/
def setLabel (label : Nat) : Check Unit :=
  modify fun s => { s with labels := s.labels.setIfInBounds label s.code.size }

def push (t : Option ValType) : Check Unit := do
  modify fun s => { s with operands := s.operands.push t }
  if ← live then modify fun s => { s with height := max s.height s.operands.size }

/-- Takes the top operand. A block cannot take operands from below itself. Unreachable code can
take any number of operands of any type. -/
def popAny : Check (Option ValType) := do
  let s ← get
  let b := s.blocks.back!
  if s.operands.size > b.height then
    set { s with operands := s.operands.pop }
    return s.operands.back!
  else if b.dead then return none
  else refuse .typeMismatch

def pop (want : ValType) : Check Unit := do
  let t ← popAny
  require (t.all (· == want)) .typeMismatch

/-- Marks the rest of the innermost block as unreachable. -/
def kill : Check Unit := modify fun s =>
  { s with
    operands := s.operands.shrink s.blocks.back!.height
    blocks := s.blocks.modify (s.blocks.size - 1) ({ · with dead := true }) }

/-- Checks that the innermost block ends with its result as its only operand, and takes it. -/
def finish : Check Block := do
  let b := (← get).blocks.back!
  if let some t := b.result then pop t
  require ((← get).operands.size == b.height) .typeMismatch
  return b

/-- The block that `depth` refers to. -/
def blockAt (depth : Nat) : Check Block := do
  let blocks := (← get).blocks
  if depth < blocks.size then return blocks[blocks.size - 1 - depth]! else refuse .unknownLabel

/-- The type that a branch to `b` carries. A branch to a loop restarts it and carries nothing. -/
def Block.carries (b : Block) : Option ValType := if b.isLoop then none else b.result

/-- The effect of a branch to `b` after the carried value is taken off the stack. -/
def target (b : Block) : Check Target :=
  return { op := b.label, keep := b.carries.isSome, drop := (← get).operands.size - b.height }

def ofWidth : Width → ValType
  | .w32 => .i32
  | .w64 => .i64

/-- Pops the operands of a function, last first, and pushes its results. -/
def apply (t : FuncType) (i : Instr) : Check Unit := do
  for p in t.params.reverse do pop p
  emit i
  for r in t.results do push r

/-- Operand and result types of an instruction that depends on nothing else. -/
def numeric : Instr → FuncType
  | .const w _ => { params := [], results := [ofWidth w] }
  | .unary (.eqz w) => { params := [ofWidth w], results := [.i32] }
  | .unary (.count w _) => { params := [ofWidth w], results := [ofWidth w] }
  | .unary .wrap => { params := [.i64], results := [.i32] }
  | .unary _ => { params := [.i32], results := [.i64] }
  | .bin w _ => { params := [ofWidth w, ofWidth w], results := [ofWidth w] }
  | .rel w _ => { params := [ofWidth w, ofWidth w], results := [.i32] }
  | _ => { params := [], results := [] }

def openBlock (result : Option ValType) (isLoop := false) (otherwise : Option Nat := none) :
    Check Unit := do
  let skipped := !(← live)
  let label ← newLabel
  if isLoop then setLabel label
  modify fun s =>
    let b := { isLoop, result, height := s.operands.size, skipped, label, otherwise }
    { s with blocks := s.blocks.push b }

/-- Checks one instruction and emits its flat code. Immediates are checked before operands. -/
def op : Op → Check Unit
  | .block r => openBlock r
  | .loop r => openBlock r (isLoop := true)
  | .if r => do
    pop .i32
    let otherwise ← newLabel
    emit (.brUnless otherwise)
    openBlock r (otherwise := some otherwise)
  | .else => do
    let b ← finish
    emit (.jump b.label)
    if let some l := b.otherwise then setLabel l
    modify fun s => { s with
      blocks := s.blocks.modify (s.blocks.size - 1) ({ · with dead := false, otherwise := none }) }
  | .end => do
    let b ← finish
    if let some l := b.otherwise then
      -- Without an else-arm there is nothing to produce the result.
      require b.result.isNone .typeMismatch
      setLabel l
    unless b.isLoop do setLabel b.label
    if (← get).blocks.size > 1 then
      modify fun s => { s with blocks := s.blocks.pop }
      if b.result.isSome then push b.result
    else modify fun s => { s with code := s.code.push (s.pos, .ret b.result.isSome) }
  | .br depth => do
    let b ← blockAt depth
    if let some t := b.carries then pop t
    emit (.br (← target b))
    kill
  | .brIf depth => do
    let b ← blockAt depth
    pop .i32
    if let some t := b.carries then pop t
    let t ← target b
    if b.carries.isSome then push b.carries
    emit (.brIf t)
  | .brTable depths default => do
    let blocks ← depths.mapM blockAt
    let last ← blockAt default
    require (blocks.all (·.carries == last.carries)) .typeMismatch
    pop .i32
    if let some t := last.carries then pop t
    emit (.brTable (← blocks.mapM target) (← target last))
    kill
  | .return => do
    let result := (← get).blocks[0]!.result
    if let some t := result then pop t
    emit (.ret result.isSome)
    kill
  | .memory align i => do
    require ((← get).space.memories > 0) .unknownMemory
    match i with
    | .load w bytes _ _ =>
      require (align ≤ bytes.log2) .alignment
      apply { params := [.i32], results := [ofWidth w] } i
    | .store w bytes _ =>
      require (align ≤ bytes.log2) .alignment
      apply { params := [.i32, ofWidth w], results := [] } i
    | _ => refuse .typeMismatch
  | .plain i => do
    let { space, locals, .. } ← get
    match i with
    | .unreachable => do emit i; kill
    | .drop => do discard popAny; emit i
    | .select =>
      pop .i32
      let a ← popAny
      let b ← popAny
      require (a.isNone || b.isNone || a == b) .typeMismatch
      emit i
      push (a <|> b)
    | .localGet n => apply { params := [], results := [← lookup locals n .unknownLocal] } i
    | .localSet n => apply { params := [← lookup locals n .unknownLocal], results := [] } i
    | .localTee n =>
      let t ← lookup locals n .unknownLocal
      apply { params := [t], results := [t] } i
    | .globalGet n =>
      let g ← lookup space.globals n .unknownGlobal
      apply { params := [], results := [g.value] } i
    | .globalSet n =>
      let g ← lookup space.globals n .unknownGlobal
      require g.mutable .immutableGlobal
      apply { params := [g.value], results := [] } i
    | .memorySize =>
      require (space.memories > 0) .unknownMemory
      apply { params := [], results := [.i32] } i
    | .memoryGrow =>
      require (space.memories > 0) .unknownMemory
      apply { params := [.i32], results := [.i32] } i
    | .call f =>
      let type ← lookup space.funcs f .unknownFunc
      apply (← lookup space.types type .unknownType) i
    | .callIndirect type =>
      require (space.tables > 0) .unknownTable
      let t ← lookup space.types type .unknownType
      apply { t with params := t.params ++ [.i32] } i
    | _ => apply (numeric i) i

/-- Replaces labels by op indices. -/
def resolve (labels : Array Nat) : Instr → Instr :=
  let target (t : Target) := { t with op := labels[t.op]! }
  fun
  | .jump l => .jump labels[l]!
  | .brUnless l => .brUnless labels[l]!
  | .br t => .br (target t)
  | .brIf t => .brIf (target t)
  | .brTable ts t => .brTable (ts.map target) (target t)
  | i => i

/-- Checks and compiles the function `func` of type `type`. -/
def body (space : Space) (func : Nat) (type : FuncType) (b : Body) : Except InvalidError Compiled := do
  let mut s : State := {
    space, locals := type.params.toArray ++ b.locals
    blocks := #[{ result := type.results.head?, label := 0 }], labels := #[0] }
  for (pos, i) in b.code do
    match (op i).run { s with pos } with
    | .ok (_, next) => s := next
    | .error code => throw { func, pos, code }
  return {
    func := { type, locals := b.locals.size, height := s.height, code := s.code.map (resolve s.labels ·.2) }
    offsets := s.code.map (·.1) }

end Check

/-! ## Modules -/

def requireModule (ok : Bool) (code : InvalidCode) : Except InvalidError Unit :=
  unless ok do throw { code }

/-- 3.2.1 and 3.2.4 -/
def Bounds.check (b : Bounds) : Except InvalidError Unit :=
  requireModule (b.max.all (b.min ≤ ·)) .boundsOrder

/-- 3.2.5 -/
def Bounds.checkMemory (b : Bounds) : Except InvalidError Unit := do
  requireModule (b.min ≤ 65536 && b.max.all (· ≤ 65536)) .memorySize
  b.check

/-- Checks imports and declarations, and builds the index spaces. -/
def Module.space (m : Module) : Except InvalidError Space := do
  requireModule (m.types.all (·.results.length ≤ 1)) .resultArity
  let mut s : Space := { types := m.types }
  for i in m.imports do
    match i.kind with
    | .func type =>
      requireModule (type < m.types.size) .unknownType
      s := { s with funcs := s.funcs.push type }
    | .table b => b.check; s := { s with tables := s.tables + 1 }
    | .memory b => b.checkMemory; s := { s with memories := s.memories + 1 }
    | .global type => s := { s with globals := s.globals.push type, imported := s.imported + 1 }
  requireModule (m.funcs.all (· < m.types.size)) .unknownType
  for b in m.tables do b.check
  for b in m.memories do b.checkMemory
  s := { s with
    funcs := s.funcs ++ m.funcs, globals := s.globals ++ m.globals.map (·.type)
    tables := s.tables + m.tables.size, memories := s.memories + m.memories.size }
  requireModule (s.tables ≤ 1) .multipleTables
  requireModule (s.memories ≤ 1) .multipleMemories
  return s

/-- Checks a constant expression (3.3.7.2). It has a single instruction before its `end`. Only
imported globals are in scope, because the others are not initialized yet. -/
def Space.constant (s : Space) (want : ValType) (e : Expr) : Except InvalidError Init := do
  let mut value : Option (ValType × Init) := none
  for (pos, i) in e do
    let next ← match i with
      | .plain (.const w v) => pure (Check.ofWidth w, Init.const v)
      | .plain (.globalGet n) =>
        match if n < s.imported then s.globals[n]? else none with
        | some g => if g.mutable then throw { pos, code := .constantRequired } else pure (g.value, .global n)
        | none => throw { pos, code := .unknownGlobal }
      | .end =>
        match value with
        | some (t, v) => if t = want then return v else throw { pos, code := .typeMismatch }
        | none => throw { pos, code := .typeMismatch }
      | _ => throw { pos, code := .constantRequired }
    if value.isSome then throw { pos, code := .typeMismatch }
    value := some next
  throw { code := .constantRequired }

/-- 3.4.8 and the last condition of 3.4.10 -/
def Space.checkExports (s : Space) (exports : Array Export) : Except InvalidError Unit := do
  for e in exports do
    let (size, code) := match e.kind with
      | .func => (s.funcs.size, .unknownFunc)
      | .table => (s.tables, .unknownTable)
      | .memory => (s.memories, .unknownMemory)
      | .global => (s.globals.size, InvalidCode.unknownGlobal)
    requireModule (e.index < size) code
  let names := Std.HashSet.ofArray (exports.map (·.name))
  requireModule (names.size == exports.size) .duplicateExport

/-- Checks a module and compiles its functions (3.4.10). Section 03 gives the order of checks. -/
def validate (m : Module) : Except InvalidError Valid := do
  let s ← m.space
  let globals ← m.globals.mapM fun g => s.constant g.type.value g.init
  s.checkExports m.exports
  if let some f := m.start then
    match s.funcs[f]? with
    | some t => requireModule (m.types[t]? == some { params := [], results := [] }) .startType
    | none => throw { code := .unknownFunc }
  let elements ← m.elements.mapM fun e => do
    requireModule (e.table < s.tables) .unknownTable
    let offset ← s.constant .i32 e.offset
    requireModule (e.funcs.all (· < s.funcs.size)) .unknownFunc
    return offset
  let imported := s.funcs.size - m.funcs.size
  let funcs ← (m.bodies.zip m.funcs).mapIdxM fun i (b, t) =>
    Check.body s (imported + i) m.types[t]! b
  let data ← m.data.mapM fun d => do
    requireModule (d.memory < s.memories) .unknownMemory
    s.constant .i32 d.offset
  return { module := m, funcs, globals, elements, data }

end Hematome
