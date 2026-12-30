import Hematome.Bytes
import Hematome.Machine

/-!
# Modules

The syntax of a module and the binary decoder. Section numbers refer to the WebAssembly 1.0 core
specification. The decoder is written from that text and shares nothing with the Blood decoder, so
that comparing the two can find errors in either.

It fails at the first error in reading order. Section 03 of the hematome specification says which
code is reported when an item fails more than one check.
-/

namespace Hematome

/-! ## Structural limits (section 03) -/

namespace Max

def moduleBytes := 8 * 1024 * 1024
def bodyBytes := 1024 * 1024
def types := 65536
def params := 1000
def funcs := 65536
def imports := 1024
def exports := 65536
def globals := 4096
def locals := 8192
def nesting := 1024
def branchTargets := 65536
def tableElements := 65536
def segments := 65536
def nameBytes := 4096

end Max

/-! ## Syntax -/

/-- An instruction as it appears in a module. Those that flat code keeps unchanged are `plain`. -/
inductive Op where
  | block (result : Option ValType) | loop (result : Option ValType) | if (result : Option ValType)
  | else | end
  | br (label : Nat) | brIf (label : Nat) | brTable (labels : Array Nat) (default : Nat)
  | return
  /-- A load or store with the exponent of its alignment hint. -/
  | memory (align : Nat) (i : Instr)
  | plain (i : Instr)
deriving DecidableEq, Repr, Inhabited

/-- Instructions with their byte offsets, up to and including the final `end`. -/
abbrev Expr := Array (Nat × Op)

structure Bounds where
  min : Nat
  max : Option Nat
deriving DecidableEq, Repr

structure GlobalType where
  value   : ValType
  mutable : Bool
deriving DecidableEq, Repr

inductive ImportKind where
  | func (type : Nat) | table (bounds : Bounds) | memory (bounds : Bounds) | global (type : GlobalType)
deriving DecidableEq, Repr

structure Import where
  module : String
  name   : String
  kind   : ImportKind
deriving DecidableEq, Repr

inductive ExportKind where | func | table | memory | global
deriving DecidableEq, Repr

structure Export where
  name  : String
  kind  : ExportKind
  index : Nat
deriving DecidableEq, Repr

structure Global where
  type : GlobalType
  init : Expr
deriving DecidableEq, Repr

structure Element where
  table  : Nat
  offset : Expr
  funcs  : Array Nat
deriving DecidableEq, Repr

structure Data where
  memory : Nat
  offset : Expr
  bytes  : ByteArray
deriving DecidableEq

/-- A function body. `locals` leaves out the parameters. -/
structure Body where
  locals : Array ValType
  code   : Expr
deriving DecidableEq, Repr

/-- A well-formed module. Its contents have not been type-checked. -/
structure Module where
  types    : Array FuncType := #[]
  imports  : Array Import := #[]
  funcs    : Array Nat := #[]
  tables   : Array Bounds := #[]
  memories : Array Bounds := #[]
  globals  : Array Global := #[]
  exports  : Array Export := #[]
  start    : Option Nat := none
  elements : Array Element := #[]
  bodies   : Array Body := #[]
  data     : Array Data := #[]
deriving DecidableEq

/-! ## Decoder -/

namespace Read

/-- Reads one byte and looks it up. An unknown byte fails with `code` at its own position. -/
def choice {α : Type} (code : DecodeCode) (f : UInt8 → Option α) : Read α := do
  let start ← pos
  match f (← byte) with
  | some a => return a
  | none => fail start code

/-- 5.2.4 -/
def name : Read String := do
  let n ← count Max.nameBytes
  let start ← pos
  match String.fromUTF8? (← take n) with
  | some s => return s
  | none => fail start .malformedUtf8

/-- A byte that names a value type or, in a block type, the absence of one (5.3.1, 5.3.2). -/
def typeByte : Read (Option ValType) := do
  let start ← pos
  match ← byte with
  | 0x7F => return some .i32
  | 0x7E => return some .i64
  | 0x7D | 0x7C => fail start .unsupportedFloat
  | 0x40 => return none
  | _ => fail start .badType

def valType : Read ValType := do
  let start ← pos
  match ← typeByte with
  | some t => return t
  | none => fail start .badType

/-- 5.3.3 -/
def funcType : Read FuncType := do
  choice .badType fun b => if b = 0x60 then some () else none
  let params ← vector Max.params valType
  let results ← vector Max.params valType
  return { params := params.toList, results := results.toList }

def flag : Read Bool := choice .badFlag fun | 0 => some false | 1 => some true | _ => none

/-- A byte that is reserved for later versions and must be zero. -/
def reserved : Read Unit := choice .badFlag fun | 0 => some () | _ => none

/-- 5.3.4 -/
def bounds : Read Bounds := do
  let bounded ← flag
  let min ← u32
  return { min, max := ← if bounded then some <$> u32 else pure none }

/-- 5.3.6. A table is allocated with its minimum size, so that size has a limit. -/
def table : Read Bounds := do
  let start ← pos
  choice .badType fun b => if b = 0x70 then some () else none
  let b ← bounds
  if b.min ≤ Max.tableElements then return b else fail start .limit

/-- 5.3.7 -/
def globalType : Read GlobalType := return { value := ← valType, mutable := ← flag }

/-- Every opcode of WebAssembly 1.0 with a floating-point operand or result (5.4). -/
def isFloat (op : UInt8) : Bool :=
  op ∈ [0x2A, 0x2B, 0x38, 0x39, 0x43, 0x44] || (0x5B ≤ op && op ≤ 0x66) || (0x8B ≤ op && op ≤ 0xA6)
    || (0xA8 ≤ op && op ≤ 0xAB) || (0xAE ≤ op && op ≤ 0xBF)

/-- Loads and stores without their offset (5.4.4). -/
def access : UInt8 → Option (Nat → Instr)
  | 0x28 => some (.load .w32 4 false)  | 0x29 => some (.load .w64 8 false)
  | 0x2C => some (.load .w32 1 true)   | 0x2D => some (.load .w32 1 false)
  | 0x2E => some (.load .w32 2 true)   | 0x2F => some (.load .w32 2 false)
  | 0x30 => some (.load .w64 1 true)   | 0x31 => some (.load .w64 1 false)
  | 0x32 => some (.load .w64 2 true)   | 0x33 => some (.load .w64 2 false)
  | 0x34 => some (.load .w64 4 true)   | 0x35 => some (.load .w64 4 false)
  | 0x36 => some (.store .w32 4)       | 0x37 => some (.store .w64 8)
  | 0x3A => some (.store .w32 1)       | 0x3B => some (.store .w32 2)
  | 0x3C => some (.store .w64 1)       | 0x3D => some (.store .w64 2)
  | 0x3E => some (.store .w64 4)
  | _ => none

/-- Comparisons in the order of their opcodes (5.4.5). -/
def relOps : Array RelOp := #[.eq, .ne, .ltS, .ltU, .gtS, .gtU, .leS, .leU, .geS, .geU]

/-- Integer arithmetic in the order of its opcodes (5.4.5). -/
def binOps : Array BinOp :=
  #[.add, .sub, .mul, .divS, .divU, .remS, .remU, .and, .or, .xor, .shl, .shrS, .shrU, .rotl, .rotr]

def countOps : Array UnOp := #[.clz, .ctz, .popcnt]

/-- Integer instructions, which have no immediate (5.4.5). -/
def numeric (op : UInt8) : Option Instr :=
  let n := op.toNat
  if n = 0x45 then some (.unary (.eqz .w32))
  else if n < 0x46 then none
  else if n < 0x50 then relOps[n - 0x46]?.map (.rel .w32)
  else if n = 0x50 then some (.unary (.eqz .w64))
  else if n < 0x5B then relOps[n - 0x51]?.map (.rel .w64)
  else if n < 0x67 then none
  else if n < 0x6A then countOps[n - 0x67]?.map (.unary ∘ .count .w32)
  else if n < 0x79 then binOps[n - 0x6A]?.map (.bin .w32)
  else if n < 0x7C then countOps[n - 0x79]?.map (.unary ∘ .count .w64)
  else if n < 0x8B then binOps[n - 0x7C]?.map (.bin .w64)
  else if n = 0xA7 then some (.unary .wrap)
  else if n = 0xAC then some (.unary .extendS)
  else if n = 0xAD then some (.unary .extendU)
  else none

/-- The two's complement of `v` in `bits` bits, as a slot. -/
def slot (bits : Nat) (v : Int) : UInt64 := UInt64.ofNat (v % 2 ^ bits).toNat

/-- One instruction (5.4). -/
def instr : Read Op := do
  let start ← pos
  let op ← byte
  match op with
  | 0x00 => return .plain .unreachable
  | 0x01 => return .plain .nop
  | 0x02 => return .block (← typeByte)
  | 0x03 => return .loop (← typeByte)
  | 0x04 => return .if (← typeByte)
  | 0x05 => return .else
  | 0x0B => return .end
  | 0x0C => return .br (← u32)
  | 0x0D => return .brIf (← u32)
  | 0x0E => return .brTable (← vector Max.branchTargets u32) (← u32)
  | 0x0F => return .return
  | 0x10 => return .plain (.call (← u32))
  | 0x11 =>
    let type ← u32
    reserved
    return .plain (.callIndirect type)
  | 0x1A => return .plain .drop
  | 0x1B => return .plain .select
  | 0x20 => return .plain (.localGet (← u32))
  | 0x21 => return .plain (.localSet (← u32))
  | 0x22 => return .plain (.localTee (← u32))
  | 0x23 => return .plain (.globalGet (← u32))
  | 0x24 => return .plain (.globalSet (← u32))
  | 0x3F => do reserved; return .plain .memorySize
  | 0x40 => do reserved; return .plain .memoryGrow
  | 0x41 => return .plain (.const .w32 (slot 32 (← signed 32)))
  | 0x42 => return .plain (.const .w64 (slot 64 (← signed 64)))
  | _ =>
    if isFloat op then fail start .unsupportedFloat
    if let some i := access op then
      let align ← u32
      return .memory align (i (← u32))
    match numeric op with
    | some i => return .plain i
    | none => fail start .unknownOpcode

/-- Reads instructions up to the `end` that closes the expression (5.4.6). `open` has an entry for
each open block, which is true while an `if` can still take its `else`. Each instruction uses at
least one byte, so when `fuel` starts as the number of remaining bytes, it runs out only with them. -/
def exprFrom (fuel : Nat) (opened : List Bool) (code : Expr) : Read Expr := do
  let start ← pos
  match fuel with
  | 0 => fail start .unexpectedEnd
  | fuel + 1 =>
    let op ← instr
    let code := code.push (start, op)
    match op, opened with
    | .block _, _ | .loop _, _ | .if _, _ =>
      if opened.length < Max.nesting then exprFrom fuel ((op matches .if _) :: opened) code
      else fail start .limit
    | .else, true :: outer => exprFrom fuel (false :: outer) code
    | .else, _ => fail start .badBody
    | .end, [] => return code
    | .end, _ :: outer => exprFrom fuel outer code
    | _, _ => exprFrom fuel opened code

def expr : Read Expr := do exprFrom (← remaining) [] #[]

/-- 5.5.5 -/
def importEntry : Read Import := do
  let module ← name
  let field ← name
  let start ← pos
  let kind ← match ← byte with
    | 0 => .func <$> u32
    | 1 => .table <$> table
    | 2 => .memory <$> bounds
    | 3 => .global <$> globalType
    | _ => fail start .badFlag
  return { module, name := field, kind }

/-- 5.5.9 -/
def globalEntry : Read Global := return { type := ← globalType, init := ← expr }

/-- 5.5.12 -/
def element : Read Element :=
  return { table := ← u32, offset := ← expr, funcs := ← vector Max.tableElements u32 }

/-- 5.5.14 -/
def data : Read Data :=
  return { memory := ← u32, offset := ← expr, bytes := ← take (← count Max.moduleBytes) }

/-- 5.5.10 -/
def exportEntry : Read Export := do
  let label ← name
  let kind ← choice .badFlag fun
    | 0 => some .func | 1 => some .table | 2 => some .memory | 3 => some .global | _ => none
  return { name := label, kind, index := ← u32 }

/-- A function body (5.5.13). Locals come in groups of equal type. The number of groups is bounded
by the size of the body, and the number of locals is checked before a group is expanded. -/
def body : Read Body := do
  let start ← pos
  let size ← u32
  guard (size ≤ (← remaining)) .lengthOutOfBounds
  if size > Max.bodyBytes then fail start .limit
  within size .badBody do
    let mut locals := #[]
    for _ in [0:← count Max.bodyBytes] do
      let group ← pos
      let n ← u32
      if locals.size + n > Max.locals then fail group .limit
      locals := locals ++ Array.replicate n (← valType)
    return { locals, code := ← expr }

/-- The contents of the section `id` (5.5.4 to 5.5.14), added to `m`. -/
def sectionContents (id : Nat) (m : Module) : Read Module := do
  match id with
  | 1 => return { m with types := ← vector Max.types funcType }
  | 2 => return { m with imports := ← vector Max.imports importEntry }
  | 3 => return { m with funcs := ← vector Max.funcs u32 }
  | 4 => return { m with tables := ← vector Max.segments table }
  | 5 => return { m with memories := ← vector Max.segments bounds }
  | 6 => return { m with globals := ← vector Max.globals globalEntry }
  | 7 => return { m with exports := ← vector Max.exports exportEntry }
  | 8 => return { m with start := some (← u32) }
  | 9 => return { m with elements := ← vector Max.segments element }
  | 10 =>
    let start ← pos
    let n ← count Max.funcs
    if n ≠ m.funcs.size then fail start .codeCount
    let mut bodies := #[]
    for _ in [0:n] do bodies := bodies.push (← body)
    return { m with bodies }
  | _ => return { m with data := ← vector Max.segments data }

/-- Sections until the end of the module (5.5.2). `last` is the greatest id so far, and custom
sections may stand anywhere. `fuel` works as in `exprFrom`. -/
def sections (fuel last : Nat) (m : Module) : Read Module := do
  if (← remaining) = 0 then return m
  let start ← pos
  match fuel with
  | 0 => fail start .unexpectedEnd
  | fuel + 1 =>
    let id := (← byte).toNat
    let size ← u32
    guard (size ≤ (← remaining)) .lengthOutOfBounds
    if id = 0 then
      within size .sectionSize do
        discard name
        discard <| take (← remaining)
      sections fuel last m
    else if id > 11 then fail start .unknownSection
    else if id ≤ last then fail start .sectionOrder
    else sections fuel id (← within size .sectionSize (sectionContents id m))

/-- 5.5.15 -/
def module : Read Module := do
  if (← remaining) > Max.moduleBytes then fail 0 .limit
  guard ((← remaining) ≥ 4) .unexpectedEnd
  if (← take 4) ≠ ⟨#[0x00, 0x61, 0x73, 0x6D]⟩ then fail 0 .badMagic
  guard ((← remaining) ≥ 4) .unexpectedEnd
  if (← take 4) ≠ ⟨#[0x01, 0x00, 0x00, 0x00]⟩ then fail 4 .badVersion
  let m ← sections (← remaining) 0 {}
  guard (m.bodies.size == m.funcs.size) .codeCount
  return m

end Read

/-- Decodes a binary module. -/
def decode (bytes : ByteArray) : Except DecodeError Module := Read.module.eval bytes

end Hematome
