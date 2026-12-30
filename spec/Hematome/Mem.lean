/-!
# Bounded linear memory

Every primitive that touches `Mem.bytes` takes a proof that its range is in bounds, so an
unchecked access does not type-check. The memory-safety theorem T3 follows from the lemmas here:
a write keeps the size, changes nothing outside its range, and can be read back.
-/

namespace Hematome

/-- Bytes in one page of linear memory. -/
def pageBytes : Nat := 65536

/-! ## Byte arrays -/

namespace Bytes

theorem size_set (b : ByteArray) (i : Nat) (v : UInt8) (h : i < b.size) :
    (b.set i v h).size = b.size := by
  cases b; simp [ByteArray.set, ByteArray.size]

theorem get_set_ne (b : ByteArray) (i j : Nat) (v : UInt8) (h : i < b.size) (hne : i ≠ j) :
    (b.set i v h)[j]? = b[j]? := by
  cases b with | mk d =>
  simp only [ByteArray.set, getElem?_def, ByteArray.getElem_eq_getElem_data, ByteArray.size,
    Array.size_set]
  split <;> simp [Array.getElem_set, hne]

theorem get_set_eq (b : ByteArray) (i : Nat) (v : UInt8) (h : i < b.size) :
    (b.set i v h)[i]? = some v := by
  rw [getElem?_pos (b.set i v h) i (by rw [size_set]; exact h)]
  cases b with | mk d => simp [ByteArray.set, ByteArray.getElem_eq_getElem_data]

/-- Reads `w` bytes at `a`, least significant first. -/
def readLE (b : ByteArray) (a : Nat) : (w : Nat) → a + w ≤ b.size → Nat
  | 0, _ => 0
  | w + 1, h => (b[a]'(by omega)).toNat + 256 * readLE b (a + 1) w (by omega)

/-- Writes the low `w` bytes of `v` at `a`, least significant first. -/
def writeLE (b : ByteArray) (a : Nat) : (w : Nat) → Nat → a + w ≤ b.size → ByteArray
  | 0, _, _ => b
  | w + 1, v, h =>
    writeLE (b.set a (UInt8.ofNat v) (by omega)) (a + 1) w (v / 256) (by rw [size_set]; omega)

theorem writeLE_size (b : ByteArray) (a w v : Nat) (h : a + w ≤ b.size) :
    (writeLE b a w v h).size = b.size := by
  induction w generalizing b a v with
  | zero => rfl
  | succ w ih => simp only [writeLE]; rw [ih, size_set]

theorem writeLE_outside (b : ByteArray) (a w v : Nat) (h : a + w ≤ b.size) (i : Nat)
    (ho : i < a ∨ a + w ≤ i) : (writeLE b a w v h)[i]? = b[i]? := by
  induction w generalizing b a v with
  | zero => rfl
  | succ w ih =>
    simp only [writeLE]
    rw [ih _ _ _ _ (by omega), get_set_ne _ _ _ _ _ (by omega)]

theorem readLE_congr (b c : ByteArray) (a w : Nat) (hb : a + w ≤ b.size) (hc : a + w ≤ c.size)
    (heq : ∀ i, a ≤ i → i < a + w → b[i]? = c[i]?) : readLE b a w hb = readLE c a w hc := by
  induction w generalizing a with
  | zero => rfl
  | succ w ih =>
    have h0 := heq a (Nat.le_refl a) (by omega)
    rw [getElem?_pos b a (by omega), getElem?_pos c a (by omega)] at h0
    simp only [readLE, Option.some.inj h0]
    rw [ih (a + 1) (by omega) (by omega) (fun i h1 h2 => heq i (by omega) (by omega))]

theorem readLE_writeLE (b : ByteArray) (a w v : Nat) (h : a + w ≤ b.size) :
    readLE (writeLE b a w v h) a w (by rw [writeLE_size]; exact h) = v % 256 ^ w := by
  induction w generalizing b a v with
  | zero => simp [readLE, Nat.mod_one]
  | succ w ih =>
    have h' : a + 1 + w ≤ (b.set a (UInt8.ofNat v) (by omega)).size := by rw [size_set]; omega
    have hd := writeLE_outside _ (a + 1) w (v / 256) h' a (Or.inl (by omega))
    have hsz : a < (writeLE _ (a + 1) w (v / 256) h').size := by
      rw [writeLE_size, size_set]; omega
    rw [get_set_eq, getElem?_pos (writeLE _ (a + 1) w (v / 256) h') a hsz] at hd
    simp only [readLE, writeLE]
    have hv : (UInt8.ofNat v).toNat = v % 256 := UInt8.toNat_ofNat'
    rw [ih _ (a + 1) (v / 256) h', Option.some.inj hd, hv, Nat.pow_succ' (n := w) (m := 256), Nat.mod_mul]

/-- Copies `src[k..]` over `b` starting at `a + k`. -/
def blitFrom (b : ByteArray) (a : Nat) (src : ByteArray) (k : Nat) (h : a + src.size ≤ b.size) :
    ByteArray :=
  if hk : k < src.size then
    blitFrom (b.set (a + k) src[k] (by omega)) a src (k + 1) (by rw [size_set]; exact h)
  else b
termination_by src.size - k

theorem blitFrom_size (b : ByteArray) (a : Nat) (src : ByteArray) (k : Nat)
    (h : a + src.size ≤ b.size) : (blitFrom b a src k h).size = b.size := by
  fun_induction blitFrom with
  | case1 b k h hk ih => rw [ih, size_set]
  | case2 => rfl

theorem blitFrom_outside (b : ByteArray) (a : Nat) (src : ByteArray) (k : Nat)
    (h : a + src.size ≤ b.size) (i : Nat) (ho : i < a + k ∨ a + src.size ≤ i) :
    (blitFrom b a src k h)[i]? = b[i]? := by
  fun_induction blitFrom with
  | case1 b k h hk ih => rw [ih (by omega), get_set_ne _ _ _ _ _ (by omega)]
  | case2 => rfl

theorem blitFrom_inside (b : ByteArray) (a : Nat) (src : ByteArray) (k : Nat)
    (h : a + src.size ≤ b.size) (i : Nat) (h1 : k ≤ i) (h2 : i < src.size) :
    (blitFrom b a src k h)[a + i]? = src[i]? := by
  fun_induction blitFrom with
  | case1 b k h hk ih =>
    by_cases hki : k = i
    · subst hki
      rw [blitFrom_outside _ _ _ _ _ _ (Or.inl (by omega)), get_set_eq, getElem?_pos src k hk]
    · exact ih (by omega)
  | case2 => omega

/-- Appends `n` zero bytes. -/
def pushZeros (b : ByteArray) : Nat → ByteArray
  | 0 => b
  | n + 1 => pushZeros (b.push 0) n

theorem get_push (b : ByteArray) (v : UInt8) (i : Nat) :
    (b.push v)[i]? = if i = b.size then some v else b[i]? := by
  cases b with | mk d =>
  simp only [ByteArray.push, getElem?_def, ByteArray.getElem_eq_getElem_data, ByteArray.size,
    Array.size_push]
  split <;> split <;> simp_all [Array.getElem_push] <;> omega

theorem pushZeros_size (b : ByteArray) (n : Nat) : (pushZeros b n).size = b.size + n := by
  induction n generalizing b with
  | zero => rfl
  | succ n ih => simp only [pushZeros]; rw [ih, ByteArray.size_push]; omega

/-- Old bytes stay, and new bytes are zero. -/
theorem pushZeros_get (b : ByteArray) (n i : Nat) :
    (pushZeros b n)[i]? = if b.size ≤ i ∧ i < b.size + n then some 0 else b[i]? := by
  induction n generalizing b with
  | zero => simp only [pushZeros]; split <;> first | rfl | omega
  | succ n ih =>
    simp only [pushZeros]
    rw [ih, get_push, ByteArray.size_push]
    repeat' split
    all_goals first | rfl | omega

end Bytes

/-! ## Linear memory -/

/-- Linear memory, and the greatest number of pages that its module allows. -/
structure Mem where
  bytes : ByteArray
  max   : Nat

namespace Mem

/-- Number of whole pages. -/
def pages (m : Mem) : Nat := m.bytes.size / pageBytes

/-- Reads `w` bytes at `a` as a little-endian number. Widths are 1, 2, 4 and 8. -/
def read (m : Mem) (a w : Nat) (h : a + w ≤ m.bytes.size) : UInt64 :=
  UInt64.ofNat (Bytes.readLE m.bytes a w h)

/-- Writes the low `w` bytes of `v` at `a`, least significant first. -/
def write (m : Mem) (a w : Nat) (v : UInt64) (h : a + w ≤ m.bytes.size) : Mem :=
  { m with bytes := Bytes.writeLE m.bytes a w v.toNat h }

/-- Copies `n` bytes out of memory, for host requests. -/
def slice (m : Mem) (a n : Nat) (_h : a + n ≤ m.bytes.size) : ByteArray :=
  m.bytes.extract a (a + n)

/-- Copies `src` into memory at `a`, for host replies and data segments. -/
def blit (m : Mem) (a : Nat) (src : ByteArray) (h : a + src.size ≤ m.bytes.size) : Mem :=
  { m with bytes := Bytes.blitFrom m.bytes a src 0 h }

/-- Adds `n` zeroed pages. The caller checks the limits. -/
def grow (m : Mem) (n : Nat) : Mem :=
  { m with bytes := Bytes.pushZeros m.bytes (n * pageBytes) }

/-- A write keeps the size. -/
theorem write_size (m : Mem) (a w v h) : (m.write a w v h).bytes.size = m.bytes.size :=
  Bytes.writeLE_size ..

/-- A write changes no byte outside its range. -/
theorem write_outside (m : Mem) (a w v h) (i : Nat) (ho : i < a ∨ a + w ≤ i) :
    (m.write a w v h).bytes[i]? = m.bytes[i]? :=
  Bytes.writeLE_outside _ _ _ _ _ _ ho

/-- Reading back a write returns the bytes that were written. -/
theorem read_write (m : Mem) (a w v h) :
    (m.write a w v h).read a w (by rw [write_size]; exact h) = UInt64.ofNat (v.toNat % 256 ^ w) :=
  congrArg UInt64.ofNat (Bytes.readLE_writeLE ..)

/-- A read depends only on the bytes in its range. -/
theorem read_congr (m m' : Mem) (a w : Nat) (h : a + w ≤ m.bytes.size) (h' : a + w ≤ m'.bytes.size)
    (heq : ∀ i, a ≤ i → i < a + w → m.bytes[i]? = m'.bytes[i]?) : m.read a w h = m'.read a w h' :=
  congrArg UInt64.ofNat (Bytes.readLE_congr _ _ _ _ _ _ heq)

/-- A copy into memory keeps the size. -/
theorem blit_size (m : Mem) (a src h) : (m.blit a src h).bytes.size = m.bytes.size :=
  Bytes.blitFrom_size ..

/-- A copy into memory changes no byte outside its range. -/
theorem blit_outside (m : Mem) (a : Nat) (src : ByteArray) (h) (i : Nat)
    (ho : i < a ∨ a + src.size ≤ i) : (m.blit a src h).bytes[i]? = m.bytes[i]? :=
  Bytes.blitFrom_outside _ _ _ _ _ _ (by omega)

/-- A copy into memory places every source byte. -/
theorem blit_inside (m : Mem) (a : Nat) (src : ByteArray) (h) (i : Nat) (hi : i < src.size) :
    (m.blit a src h).bytes[a + i]? = src[i]? :=
  Bytes.blitFrom_inside _ _ _ _ _ _ (Nat.zero_le i) hi

/-- Growth adds exactly the new pages. -/
theorem grow_size (m : Mem) (n : Nat) : (m.grow n).bytes.size = m.bytes.size + n * pageBytes :=
  Bytes.pushZeros_size ..

/-- Growth keeps old bytes, and new bytes are zero. -/
theorem grow_get (m : Mem) (n i : Nat) : (m.grow n).bytes[i]? =
    if m.bytes.size ≤ i ∧ i < m.bytes.size + n * pageBytes then some 0 else m.bytes[i]? :=
  Bytes.pushZeros_get ..

end Mem
end Hematome
