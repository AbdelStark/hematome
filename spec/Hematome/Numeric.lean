/-!
# Integer operations

A value occupies one `UInt64` slot. An `i32` slot holds the zero-extended bits, so its upper half is
always zero. Section numbers refer to the WebAssembly 1.0 core specification.
-/

namespace Hematome

/-- Why a run stopped early. Section 03 of the hematome specification owns the numbers. -/
inductive Trap where
  | unreachable | integerDivideByZero | integerOverflow | memoryOutOfBounds
  | tableOutOfBounds | uninitializedElement | indirectCallTypeMismatch | outOfFuel
  | callDepthExceeded | valueStackExceeded | memoryLimitExceeded | capabilityDenied
  | exfiltrationBlocked | hostCallLimit
  /-- Reserved: the machine met a state that no validated module can produce. -/
  | stuck
deriving DecidableEq, Repr, Inhabited

/-- `stuck` lies outside the published range, so that it cannot be mistaken for a guest trap. -/
def Trap.code : Trap → Nat
  | .unreachable => 1 | .integerDivideByZero => 2 | .integerOverflow => 3
  | .memoryOutOfBounds => 4 | .tableOutOfBounds => 5 | .uninitializedElement => 6
  | .indirectCallTypeMismatch => 7 | .outOfFuel => 8 | .callDepthExceeded => 9
  | .valueStackExceeded => 10 | .memoryLimitExceeded => 11 | .capabilityDenied => 12
  | .exfiltrationBlocked => 13 | .hostCallLimit => 14 | .stuck => 0xFFFF

inductive Width where | w32 | w64
deriving DecidableEq, Repr, Inhabited

/-- Bit counts (4.3.2). -/
inductive UnOp where | clz | ctz | popcnt
deriving DecidableEq, Repr, Inhabited

/-- Arithmetic, bitwise operations, shifts and rotations (4.3.2). -/
inductive BinOp where
  | add | sub | mul | divS | divU | remS | remU | and | or | xor | shl | shrS | shrU | rotl | rotr
deriving DecidableEq, Repr, Inhabited

/-- Comparisons (4.3.2). -/
inductive RelOp where | eq | ne | ltS | ltU | gtS | gtU | leS | leU | geS | geU
deriving DecidableEq, Repr, Inhabited

/-- Operations with one operand: tests (4.3.2) and conversions (4.3.4). -/
inductive Unary where
  | eqz (w : Width)
  | count (w : Width) (op : UnOp)
  | wrap | extendS | extendU
deriving DecidableEq, Repr, Inhabited

namespace Num

/-- Counts leading zeros of the low `n` bits (4.3.2, `iclz`). -/
def clz (v : UInt64) : Nat → Nat
  | 0 => 0
  | n + 1 => if v >>> n.toUInt64 &&& 1 = 1 then 0 else 1 + clz v n

/-- Counts trailing zeros among `n` bits (4.3.2, `ictz`). -/
def ctz (v : UInt64) : Nat → Nat
  | 0 => 0
  | n + 1 => if v &&& 1 = 1 then 0 else 1 + ctz (v >>> 1) n

/-- Counts one bits among `n` bits (4.3.2, `ipopcnt`). -/
def popcnt (v : UInt64) : Nat → Nat
  | 0 => 0
  | n + 1 => (v &&& 1).toNat + popcnt (v >>> 1) n

def ofBool (b : Bool) : UInt64 := if b then 1 else 0

/-- Comparisons (4.3.2). Signed ones reinterpret the same bits as two's complement. -/
def rel32 (op : RelOp) (a b : UInt32) : Bool :=
  match op with
  | .eq => a == b | .ne => a != b
  | .ltU => a < b | .gtU => b < a | .leU => a ≤ b | .geU => b ≤ a
  | .ltS => a.toInt32 < b.toInt32 | .gtS => b.toInt32 < a.toInt32
  | .leS => a.toInt32 ≤ b.toInt32 | .geS => b.toInt32 ≤ a.toInt32

def rel64 (op : RelOp) (a b : UInt64) : Bool :=
  match op with
  | .eq => a == b | .ne => a != b
  | .ltU => a < b | .gtU => b < a | .leU => a ≤ b | .geU => b ≤ a
  | .ltS => a.toInt64 < b.toInt64 | .gtS => b.toInt64 < a.toInt64
  | .leS => a.toInt64 ≤ b.toInt64 | .geS => b.toInt64 ≤ a.toInt64

/-- 32-bit arithmetic (4.3.2). Addition, subtraction, multiplication and shifts wrap; shift counts
are taken modulo 32. `MIN / -1` overflows, while `MIN % -1` is 0. -/
def bin32 (op : BinOp) (a b : UInt32) : Except Trap UInt32 :=
  match op with
  | .add => .ok (a + b) | .sub => .ok (a - b) | .mul => .ok (a * b)
  | .and => .ok (a &&& b) | .or => .ok (a ||| b) | .xor => .ok (a ^^^ b)
  | .divU => if b = 0 then .error .integerDivideByZero else .ok (a / b)
  | .remU => if b = 0 then .error .integerDivideByZero else .ok (a % b)
  | .divS =>
    if b = 0 then .error .integerDivideByZero
    else if a = 0x80000000 ∧ b = 0xFFFFFFFF then .error .integerOverflow
    else .ok (a.toInt32 / b.toInt32).toUInt32
  | .remS =>
    if b = 0 then .error .integerDivideByZero
    else if b = 0xFFFFFFFF then .ok 0
    else .ok (a.toInt32 % b.toInt32).toUInt32
  | .shl => .ok (a <<< (b &&& 31))
  | .shrU => .ok (a >>> (b &&& 31))
  | .shrS => .ok (a.toInt32 >>> (b &&& 31).toInt32).toUInt32
  | .rotl => .ok (a <<< (b &&& 31) ||| a >>> ((32 - (b &&& 31)) &&& 31))
  | .rotr => .ok (a >>> (b &&& 31) ||| a <<< ((32 - (b &&& 31)) &&& 31))

/-- 64-bit arithmetic (4.3.2), with the same rules as `bin32`. -/
def bin64 (op : BinOp) (a b : UInt64) : Except Trap UInt64 :=
  match op with
  | .add => .ok (a + b) | .sub => .ok (a - b) | .mul => .ok (a * b)
  | .and => .ok (a &&& b) | .or => .ok (a ||| b) | .xor => .ok (a ^^^ b)
  | .divU => if b = 0 then .error .integerDivideByZero else .ok (a / b)
  | .remU => if b = 0 then .error .integerDivideByZero else .ok (a % b)
  | .divS =>
    if b = 0 then .error .integerDivideByZero
    else if a = 0x8000000000000000 ∧ b = 0xFFFFFFFFFFFFFFFF then .error .integerOverflow
    else .ok (a.toInt64 / b.toInt64).toUInt64
  | .remS =>
    if b = 0 then .error .integerDivideByZero
    else if b = 0xFFFFFFFFFFFFFFFF then .ok 0
    else .ok (a.toInt64 % b.toInt64).toUInt64
  | .shl => .ok (a <<< (b &&& 63))
  | .shrU => .ok (a >>> (b &&& 63))
  | .shrS => .ok (a.toInt64 >>> (b &&& 63).toInt64).toUInt64
  | .rotl => .ok (a <<< (b &&& 63) ||| a >>> ((64 - (b &&& 63)) &&& 63))
  | .rotr => .ok (a >>> (b &&& 63) ||| a <<< ((64 - (b &&& 63)) &&& 63))

def bin (w : Width) (op : BinOp) (a b : UInt64) : Except Trap UInt64 :=
  match w with
  | .w32 => (bin32 op a.toUInt32 b.toUInt32).map (·.toUInt64)
  | .w64 => bin64 op a b

def rel (w : Width) (op : RelOp) (a b : UInt64) : UInt64 :=
  ofBool (match w with | .w32 => rel32 op a.toUInt32 b.toUInt32 | .w64 => rel64 op a b)

/-- An `i32` operand has a zero upper half, so `eqz` and `extendU` need no case for the width. -/
def unary (op : Unary) (a : UInt64) : UInt64 :=
  match op with
  | .eqz _ => ofBool (a == 0)
  | .count w op =>
    let bits := match w with | .w32 => 32 | .w64 => 64
    UInt64.ofNat (match op with | .clz => clz a bits | .ctz => ctz a bits | .popcnt => popcnt a bits)
  | .wrap => a.toUInt32.toUInt64
  | .extendS => a.toUInt32.toInt32.toInt64.toUInt64
  | .extendU => a

end Num
end Hematome
