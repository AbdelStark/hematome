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

def main : IO UInt32 := do
  let all := sha256Examples ++ lebExamples ++ readerExamples
  let failed := all.filter (!·.ok)
  for e in failed do IO.eprintln s!"failed: {e.name}"
  IO.println s!"{all.length - failed.length} passed, {failed.length} failed"
  return if failed.isEmpty then 0 else 1
