import Hematome

/-!
Evaluated examples for the model. Run with `lake exe hematome-spec-tests`.
-/

open Hematome

/-- A named claim about a computed value. -/
structure Example where
  name : String
  ok   : Bool

def hex (b : ByteArray) : String :=
  b.toList.foldl (fun s x => s ++ String.ofList [Nat.digitChar (x.toNat / 16), Nat.digitChar (x.toNat % 16)]) ""

def fails {α : Type} (r : Except DecodeError α) (pos : Nat) (code : DecodeCode) : Bool :=
  match r with
  | .error e => e == { pos, code }
  | .ok _ => false

def yields {α : Type} [BEq α] (r : Except DecodeError α) (want : α) : Bool :=
  match r with
  | .ok v => v == want
  | .error _ => false

def sha256Examples : List Example := [
  ⟨"sha256: empty input", hex (sha256 .empty) ==
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"⟩,
  ⟨"sha256: FIPS 180-4, one block", hex (sha256 "abc".toUTF8) ==
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"⟩,
  ⟨"sha256: FIPS 180-4, two blocks",
    hex (sha256 "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq".toUTF8) ==
    "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"⟩,
  -- The length no longer fits after 55 bytes, so padding adds a block at 56.
  ⟨"sha256: 55 bytes", hex (sha256 ⟨Array.replicate 55 0x61⟩) ==
    "9f4390f8d30c2dd92ec9f095b65e2b9ae9b0a925a5258e241c9f1e910f734318"⟩,
  ⟨"sha256: 56 bytes", hex (sha256 ⟨Array.replicate 56 0x61⟩) ==
    "b35439a4ac6f0948b6d6f9e3c6af0f5f590ce20f1bde7090ef7970686ec6738a"⟩,
  ⟨"sha256: 64 bytes", hex (sha256 ⟨Array.replicate 64 0x61⟩) ==
    "ffe054fe7ae0cb6dc65c3af9b61d5209f439851db43d0ba5997337df154668eb"⟩]

def u32 (b : Array UInt8) := Read.eval (Read.unsigned 32) ⟨b⟩
def u64 (b : Array UInt8) := Read.eval (Read.unsigned 64) ⟨b⟩
def s32 (b : Array UInt8) := Read.eval (Read.signed 32) ⟨b⟩
def s64 (b : Array UInt8) := Read.eval (Read.signed 64) ⟨b⟩
def ff (n : Nat) (last : UInt8) : Array UInt8 := (Array.replicate n 0xFF).push last
def pad (n : Nat) (last : UInt8) : Array UInt8 := (Array.replicate n 0x80).push last

def lebExamples : List Example := [
  ⟨"u32: several bytes", yields (u32 #[0xE5, 0x8E, 0x26]) 624485⟩,
  ⟨"u32: padded zero", yields (u32 (pad 4 0)) 0⟩,
  ⟨"u32: maximum", yields (u32 (ff 4 0x0F)) (2 ^ 32 - 1)⟩,
  ⟨"u32: 2^32", fails (u32 (pad 4 0x10)) 4 .integerTooLarge⟩,
  ⟨"u32: six bytes", fails (u32 (pad 5 0)) 4 .integerTooLong⟩,
  ⟨"u32: end of input", fails (u32 #[0x80]) 1 .unexpectedEnd⟩,
  ⟨"u64: maximum", yields (u64 (ff 9 1)) (2 ^ 64 - 1)⟩,
  ⟨"u64: 2^64", fails (u64 (pad 9 2)) 9 .integerTooLarge⟩,
  ⟨"u64: eleven bytes", fails (u64 (pad 10 0)) 9 .integerTooLong⟩,
  ⟨"i32: -1 in one byte", yields (s32 #[0x7F]) (-1)⟩,
  ⟨"i32: 64 needs two bytes", yields (s32 #[0xC0, 0x00]) 64⟩,
  ⟨"i32: minimum", yields (s32 (pad 4 0x78)) (-2 ^ 31)⟩,
  ⟨"i32: maximum", yields (s32 (ff 4 0x07)) (2 ^ 31 - 1)⟩,
  ⟨"i32: 2^31", fails (s32 (pad 4 0x08)) 4 .integerTooLarge⟩,
  ⟨"i32: below the minimum", fails (s32 (ff 4 0x77)) 4 .integerTooLarge⟩,
  ⟨"i32: unused bits differ from the sign", fails (s32 (ff 4 0x4F)) 4 .integerTooLarge⟩,
  ⟨"i32: six bytes", fails (s32 (ff 5 0x7F)) 4 .integerTooLong⟩,
  ⟨"i64: minimum", yields (s64 (pad 9 0x7F)) (-2 ^ 63)⟩,
  ⟨"i64: maximum", yields (s64 (ff 9 0x00)) (2 ^ 63 - 1)⟩,
  ⟨"i64: 2^63", fails (s64 (pad 9 0x01)) 9 .integerTooLarge⟩,
  ⟨"i64: unused bits differ from the sign", fails (s64 (pad 9 0x7E)) 9 .integerTooLarge⟩,
  ⟨"i64: eleven bytes", fails (s64 (pad 10 0)) 9 .integerTooLong⟩]

/-- Reads from a cursor that ends before its bytes do. -/
def bounded {α : Type} (r : Read α) : Except DecodeError α :=
  r.run' { bytes := ⟨#[1, 2, 3, 4]⟩, pos := 1, stop := 3 }

def readerExamples : List Example := [
  ⟨"reader: takes up to the stop", yields ((·.toList) <$> bounded (Read.take 2)) [2, 3]⟩,
  ⟨"reader: does not take past the stop", fails (bounded (Read.take 3)) 1 .lengthOutOfBounds⟩,
  ⟨"reader: does not read past the stop",
    fails (bounded (do let _ ← Read.take 2; Read.byte)) 3 .unexpectedEnd⟩,
  ⟨"reader: a stop past the end is harmless",
    fails (Read.byte.run' { bytes := .empty, pos := 0, stop := 9 }) 0 .unexpectedEnd⟩]

/-- One page of memory with a recognizable pattern: the byte at `i` is `i mod 251`. -/
def page : Mem := { bytes := ⟨Array.ofFn (n := pageBytes) fun i => UInt8.ofNat (i.val % 251)⟩, max := 4 }

/-- A write of width `w` at `a` reads back, and leaves the bytes on both sides alone. -/
def roundTrip (a w : Nat) : Bool :=
  let v : UInt64 := 0xF1E2D3C4B5A69788
  if h : a + w ≤ page.bytes.size then
    let m := page.write a w v h
    if h' : a + w ≤ m.bytes.size then
      m.read a w h' == UInt64.ofNat (v.toNat % 256 ^ w) && m.bytes.size == page.bytes.size
        && m.bytes[a + w]? == page.bytes[a + w]? && (a == 0 || m.bytes[a - 1]? == page.bytes[a - 1]?)
    else false
  else false

def memoryExamples : List Example :=
  ([1, 2, 4, 8].flatMap fun w => [
    ⟨s!"memory: first address, width {w}", roundTrip 0 w⟩,
    ⟨s!"memory: last address, width {w}", roundTrip (pageBytes - w) w⟩,
    ⟨s!"memory: past the last address, width {w}", !roundTrip (pageBytes - w + 1) w⟩]) ++ [
  ⟨"memory: little-endian", (if h : 0 + 4 ≤ page.bytes.size then page.read 0 4 h else 0) == 0x03020100⟩,
  ⟨"memory: slice", (if h : 250 + 3 ≤ page.bytes.size then (page.slice 250 3 h).toList else []) == [250, 0, 1]⟩,
  ⟨"memory: copy in", (if h : 65534 + (ByteArray.mk #[7, 8]).size ≤ page.bytes.size then
      ((page.blit 65534 ⟨#[7, 8]⟩ h).bytes.extract 65533 65536).toList else []) == [22, 7, 8]⟩,
  ⟨"memory: growth", (page.grow 2).pages == 3 && (page.grow 2).bytes[65535]? == page.bytes[65535]?
    && (page.grow 2).bytes[65536]? == some 0 && (page.grow 2).bytes[3 * 65536]? == none⟩]

def traps (r : Except Trap UInt64) (t : Trap) : Bool :=
  match r with
  | .error e => e == t
  | .ok _ => false

def gives (r : Except Trap UInt64) (v : UInt64) : Bool :=
  match r with
  | .ok x => x == v
  | .error _ => false

/-- Name, smallest signed value, -1 and bit count of each width. -/
def widths : List (Width × String × UInt64 × UInt64 × UInt64) :=
  [(.w32, "i32", 0x80000000, 0xFFFFFFFF, 32), (.w64, "i64", 0x8000000000000000, 0xFFFFFFFFFFFFFFFF, 64)]

def numericExamples : List Example :=
  (widths.flatMap fun (w, name, min, minusOne, bits) =>
    let bin := Num.bin w
    let rel := Num.rel w
    [⟨s!"{name}: MIN / -1", traps (bin .divS min minusOne) .integerOverflow⟩,
     ⟨s!"{name}: MIN % -1", gives (bin .remS min minusOne) 0⟩,
     ⟨s!"{name}: division by zero",
       [.divS, .divU, .remS, .remU].all fun op => traps (bin op 1 0) .integerDivideByZero⟩,
     ⟨s!"{name}: signed division truncates", gives (bin .divS (minusOne - 6) 2) (minusOne - 2)
       && gives (bin .remS (minusOne - 6) 2) minusOne⟩,
     ⟨s!"{name}: unsigned division", gives (bin .divU minusOne 2) (minusOne / 2)⟩,
     ⟨s!"{name}: shifts by the width", [.shl, .shrS, .shrU, .rotl, .rotr].all fun op =>
       gives (bin op min bits) min⟩,
     ⟨s!"{name}: shifts by 255", gives (bin .shl 1 255) min && gives (bin .shrU min 255) 1
       && gives (bin .shrS min 255) minusOne⟩,
     ⟨s!"{name}: rotations", gives (bin .rotl min 1) 1 && gives (bin .rotr 1 1) min⟩,
     ⟨s!"{name}: addition and multiplication wrap", gives (bin .add minusOne 1) 0
       && gives (bin .sub 0 1) minusOne && gives (bin .mul minusOne minusOne) 1⟩,
     ⟨s!"{name}: signed and unsigned order differ", rel .ltS minusOne 0 == 1 && rel .ltU minusOne 0 == 0
       && rel .gtU minusOne 0 == 1 && rel .geS min min == 1 && rel .leS 0 min == 0⟩,
     ⟨s!"{name}: bit counts", Num.unary (.count w .clz) 0 == bits && Num.unary (.count w .ctz) 0 == bits
       && Num.unary (.count w .clz) 1 == bits - 1 && Num.unary (.count w .ctz) min == bits - 1
       && Num.unary (.count w .popcnt) minusOne == bits⟩,
     ⟨s!"{name}: eqz", Num.unary (.eqz w) 0 == 1 && Num.unary (.eqz w) min == 0⟩]) ++ [
  ⟨"i32: shift by 64", gives (Num.bin .w32 .shl 1 64) 1⟩,
  ⟨"i64: shift by 32", gives (Num.bin .w64 .shl 1 32) 0x100000000⟩,
  ⟨"conversions", Num.unary .wrap 0x1FFFFFFFF == 0xFFFFFFFF
    && Num.unary .extendS 0x80000000 == 0xFFFFFFFF80000000
    && Num.unary .extendU 0x80000000 == 0x80000000⟩]

def zeroMem : Mem := { bytes := .empty, max := 0 }

/-- Runs `code` as the only function, with `args` and enough fuel for `n` instructions. -/
def exec (code : Array Instr) (args : Array UInt64) (n : Nat := 100) : Result :=
  let type := { params := args.toList.map fun _ => .i32, results := [.i32] }
  iterate { funcs := #[{ type, locals := 0, height := 8, code }] } n {
    func := 0, op := 0, fuel := n, slots := args, frames := #[{ func := 0, returnOp := 0, base := 0 }]
    mem := zeroMem, glob := #[5] }

def returns (r : Result) (slots : Array UInt64) (fuel : Nat) : Bool :=
  match r with
  | .done s => s.slots == slots && s.fuel == fuel
  | _ => false

def stops (r : Result) (t : Trap) (op fuel : Nat) (slots : Array UInt64) : Bool :=
  match r with
  | .trap c s => c == t && s.op == op && s.fuel == fuel && s.slots == slots
  | _ => false

def controlExamples : List Example :=
  let c (v : UInt64) : Instr := .const .w32 v
  let keepOne := #[c 1, c 2, c 3, c 9, .br { op := 6, keep := true, drop := 3 }, .unreachable, .ret true]
  let loop := #[.localGet 0, c 1, .bin .w32 .sub, .localTee 0, .brIf { op := 0, keep := false, drop := 0 },
    .localGet 0, .ret true]
  let table := #[.localGet 0, .brTable #[{ op := 2, keep := false, drop := 0 }, { op := 4, keep := false, drop := 0 }]
    { op := 6, keep := false, drop := 0 }, c 10, .ret true, c 11, .ret true, c 12, .ret true]
  let choose := #[c 7, c 8, .localGet 0, .select, .ret true]
  let ifElse := #[.localGet 0, .brUnless 4, c 1, .jump 5, c 2, .ret true]
  [⟨"br: keeps one value and drops three", returns (exec keepOne #[]) #[9] 94⟩,
   ⟨"return: drops everything but the result", returns (exec #[c 1, c 2, c 3, .ret true] #[4, 5]) #[3] 96⟩,
   ⟨"return: no result", returns (exec #[c 1, .drop, .ret false] #[4]) #[] 97⟩,
   ⟨"br_if: three rounds of five instructions", returns (exec loop #[3]) #[0] 83⟩,
   ⟨"fuel runs out at an exact op", stops (exec loop #[3] 12) .outOfFuel 2 0 #[1, 1, 1]⟩,
   ⟨"exactly enough fuel is enough", returns (exec loop #[3] 17) #[0] 0⟩,
   ⟨"br_table: entries and default", [(0, 10), (1, 11), (2, 12), (0xFFFFFFFF, 12)].all fun (i, v) =>
     returns (exec table #[i]) #[v] 96⟩,
   ⟨"select", returns (exec choose #[1]) #[7] 95 && returns (exec choose #[0]) #[8] 95⟩,
   ⟨"if and else", returns (exec ifElse #[1]) #[1] 95 && returns (exec ifElse #[0]) #[2] 96⟩,
   ⟨"locals and globals", returns (exec #[.globalGet 0, .localSet 0, .localGet 0, .globalSet 0,
     .globalGet 0, .ret true] #[1]) #[5] 94⟩,
   ⟨"unreachable is charged", stops (exec #[.nop, .unreachable] #[]) .unreachable 1 98 #[]⟩,
   ⟨"a trapping division leaves its operands", stops (exec #[c 1, c 0, .bin .w32 .divU] #[])
     .integerDivideByZero 2 97 #[1, 0]⟩,
   ⟨"a missing operand is stuck", stops (exec #[.drop] #[]) .stuck 0 99 #[]⟩]

def main : IO UInt32 := do
  let all := sha256Examples ++ lebExamples ++ readerExamples ++ memoryExamples ++ numericExamples
    ++ controlExamples
  let failed := all.filter (!·.ok)
  for e in failed do IO.eprintln s!"failed: {e.name}"
  IO.println s!"{all.length - failed.length} passed, {failed.length} failed"
  return if failed.isEmpty then 0 else 1
