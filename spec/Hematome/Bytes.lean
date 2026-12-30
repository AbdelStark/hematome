/-!
# Untrusted bytes

A reader that checks every access, LEB128, and SHA-256. Section numbers refer to the WebAssembly
1.0 core specification.
-/

namespace Hematome

/-- Why a module is not well-formed. Section 03 owns the numbers. -/
inductive DecodeCode where
  | unexpectedEnd | badMagic | badVersion | integerTooLong | integerTooLarge | lengthOutOfBounds
  | unknownSection | sectionOrder | sectionSize | malformedUtf8 | badType | badFlag | codeCount
  | badBody | unknownOpcode | unsupportedFloat | limit
deriving DecidableEq, Repr, Inhabited

def DecodeCode.code : DecodeCode → Nat
  | .unexpectedEnd => 1 | .badMagic => 2 | .badVersion => 3 | .integerTooLong => 4
  | .integerTooLarge => 5 | .lengthOutOfBounds => 6 | .unknownSection => 7 | .sectionOrder => 8
  | .sectionSize => 9 | .malformedUtf8 => 10 | .badType => 11 | .badFlag => 12 | .codeCount => 13
  | .badBody => 14 | .unknownOpcode => 15 | .unsupportedFloat => 16 | .limit => 17

/-- A malformed module: the byte offset at which decoding stopped, and why. -/
structure DecodeError where
  pos  : Nat
  code : DecodeCode
deriving DecidableEq, Repr

/-- A position in untrusted bytes. Reads stop at `stop`, even if more bytes follow. -/
structure Cursor where
  bytes : ByteArray
  pos   : Nat
  stop  : Nat

def Cursor.ofBytes (bytes : ByteArray) : Cursor := { bytes, pos := 0, stop := bytes.size }

/-- A computation that consumes bytes and can fail. -/
abbrev Read := StateT Cursor (Except DecodeError)

namespace Read

def fail {α : Type} (pos : Nat) (code : DecodeCode) : Read α := throw { pos, code }

def pos : Read Nat := return (← get).pos

def remaining : Read Nat := return (← get).stop - (← get).pos

def byte : Read UInt8 := do
  let c ← get
  if h : c.pos < c.stop ∧ c.pos < c.bytes.size then
    set { c with pos := c.pos + 1 }
    return c.bytes[c.pos]
  else fail c.pos .unexpectedEnd

/-- Takes the next `n` bytes. -/
def take (n : Nat) : Read ByteArray := do
  let c ← get
  if n ≤ min c.stop c.bytes.size - c.pos then
    set { c with pos := c.pos + n }
    return c.bytes.extract c.pos (c.pos + n)
  else fail c.pos .lengthOutOfBounds

/-- Unsigned LEB128 with at most `left` bits (5.2.2). Each byte carries seven bits, least
significant first, and its top bit announces another byte. The last byte that fits must not
announce another one, and its unused bits must be zero. -/
def unsigned (left : Nat) : Read Nat := do
  let start ← pos
  let b := (← byte).toNat
  if h : left ≤ 7 then
    if b ≥ 128 then fail start .integerTooLong
    else if b ≥ 2 ^ left then fail start .integerTooLarge
    else return b
  else if b < 128 then return b
  else return b % 128 + 128 * (← unsigned (left - 7))
termination_by left

/-- Signed LEB128 with at most `left` bits (5.2.2). Bit 6 of the final byte is the sign, and the
unused bits of the last byte that fits must repeat it. -/
def signed (left : Nat) : Read Int := do
  let start ← pos
  let b := (← byte).toNat
  let last : Int := if b % 128 ≥ 64 then b % 128 - 128 else b % 128
  if h : left ≤ 7 then
    if b ≥ 128 then fail start .integerTooLong
    else if last < -2 ^ (left - 1) ∨ last ≥ 2 ^ (left - 1) then fail start .integerTooLarge
    else return last
  else if b < 128 then return last
  else return b % 128 + 128 * (← signed (left - 7))
termination_by left

def u32 : Read Nat := unsigned 32

/-- Fails with `code` at the current position unless `ok`. -/
def guard (ok : Bool) (code : DecodeCode) : Read Unit := do
  unless ok do fail (← pos) code

/-- The length of a vector. Every element takes at least one byte, so the remaining bytes bound the
length before anything is allocated. -/
def count (limit : Nat) : Read Nat := do
  let start ← pos
  let n ← u32
  guard (n ≤ (← remaining)) .lengthOutOfBounds
  if n ≤ limit then return n else fail start .limit

/-- A vector of at most `limit` elements (5.1.3). -/
def vector {α : Type} (limit : Nat) (item : Read α) : Read (Array α) := do
  let mut out := #[]
  for _ in [0:← count limit] do out := out.push (← item)
  return out

/-- Runs `r` on the next `size` bytes. It must use all of them, or decoding fails with `rest`. -/
def within {α : Type} (size : Nat) (rest : DecodeCode) (r : Read α) : Read α := do
  let outer ← get
  guard (size ≤ (← remaining)) .lengthOutOfBounds
  set { outer with stop := outer.pos + size }
  let a ← r
  guard ((← remaining) == 0) rest
  modify ({ · with stop := outer.stop })
  return a

/-- Runs a reader over a whole byte string and returns only its result. -/
def eval {α : Type} (r : Read α) (bytes : ByteArray) : Except DecodeError α :=
  StateT.run' r (Cursor.ofBytes bytes)

end Read

/-! ## SHA-256 (FIPS 180-4) -/

namespace Sha256

/-- Section 4.2.2. -/
def k : Array UInt32 := #[
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]

/-- Section 5.3.3. -/
def init : Vector UInt32 8 := #v[
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]

def rotr (x : UInt32) (n : UInt32) : UInt32 := x >>> n ||| x <<< (32 - n)

/-- Section 5.1.1: a one bit, zeros up to 56 modulo 64, and the bit length in 64 bits. -/
def pad (msg : ByteArray) : ByteArray := Id.run do
  let mut out := msg.push 0x80
  for _ in [0:(119 - msg.size % 64) % 64] do
    out := out.push 0
  for i in [0:8] do
    out := out.push (UInt8.ofNat ((msg.size * 8) >>> (8 * (7 - i))))
  return out

/-- Section 6.2.2: the message schedule and 64 rounds for the block at `start`. -/
def block (hash : Vector UInt32 8) (msg : ByteArray) (start : Nat) : Vector UInt32 8 := Id.run do
  let mut w : Array UInt32 := Array.emptyWithCapacity 64
  for t in [0:16] do
    let byte (i : Nat) : UInt32 := (msg.get! (start + 4 * t + i)).toUInt32
    w := w.push (byte 0 <<< 24 ||| byte 1 <<< 16 ||| byte 2 <<< 8 ||| byte 3)
  for t in [16:64] do
    let x := w[t - 15]!
    let y := w[t - 2]!
    let s0 := rotr x 7 ^^^ rotr x 18 ^^^ x >>> 3
    let s1 := rotr y 17 ^^^ rotr y 19 ^^^ y >>> 10
    w := w.push (s1 + w[t - 7]! + s0 + w[t - 16]!)
  let mut (a, b, c, d) := (hash[0], hash[1], hash[2], hash[3])
  let mut (e, f, g, h) := (hash[4], hash[5], hash[6], hash[7])
  for t in [0:64] do
    let s1 := rotr e 6 ^^^ rotr e 11 ^^^ rotr e 25
    let t1 := h + s1 + (e &&& f ^^^ ~~~e &&& g) + k[t]! + w[t]!
    let s0 := rotr a 2 ^^^ rotr a 13 ^^^ rotr a 22
    let t2 := s0 + (a &&& b ^^^ a &&& c ^^^ b &&& c)
    (h, g, f, e, d, c, b, a) := (g, f, e, d + t1, c, b, a, t1 + t2)
  return hash.zipWith (· + ·) #v[a, b, c, d, e, f, g, h]

end Sha256

/-- SHA-256 of a byte string, as 32 bytes. -/
def sha256 (msg : ByteArray) : ByteArray := Id.run do
  let padded := Sha256.pad msg
  let mut hash := Sha256.init
  for i in [0:padded.size / 64] do
    hash := Sha256.block hash padded (64 * i)
  let mut out := ByteArray.emptyWithCapacity 32
  for x in hash do
    for i in [0:4] do
      out := out.push (x >>> (24 - 8 * i.toUInt32)).toUInt8
  return out

end Hematome
