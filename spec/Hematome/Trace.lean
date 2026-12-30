import Hematome.Module
import Hematome.Safety

/-!
# Step traces and host scripts

The binary formats of RFC-0012. Integers are little-endian.
-/

namespace Hematome

/-- Version of the cost table (RFC-0004). -/
def costVersion : Nat := 1

namespace Trace

/-- Appends `v` as `width` bytes. -/
def le (width v : Nat) (out : ByteArray) : ByteArray :=
  width.fold (fun i _ out => out.push (UInt8.ofNat (v >>> (8 * i)))) out

/-- The number that the first bytes of `b` encode. -/
def ofLe (b : ByteArray) : Nat := b.data.foldr (fun byte n => byte.toNat + 256 * n) 0

/-- The opcode of a flat instruction. It is the one of WebAssembly, except for the two branches
that `if` and `else` become. -/
def opcode : Instr → Nat
  | .unreachable => 0x00 | .nop => 0x01 | .br _ => 0x0C | .brIf _ => 0x0D | .brTable .. => 0x0E
  | .ret _ => 0x0F | .call _ => 0x10 | .callIndirect _ => 0x11 | .drop => 0x1A | .select => 0x1B
  | .localGet _ => 0x20 | .localSet _ => 0x21 | .localTee _ => 0x22
  | .globalGet _ => 0x23 | .globalSet _ => 0x24
  | .memorySize => 0x3F | .memoryGrow => 0x40
  | .const .w32 _ => 0x41 | .const .w64 _ => 0x42
  | .brUnless _ => 0x104 | .jump _ => 0x105
  | .unary (.eqz .w32) => 0x45 | .unary (.eqz .w64) => 0x50
  | .unary (.count .w32 op) => 0x67 + Read.countOps.idxOf op
  | .unary (.count .w64 op) => 0x79 + Read.countOps.idxOf op
  | .unary .wrap => 0xA7 | .unary .extendS => 0xAC | .unary .extendU => 0xAD
  | .rel .w32 op => 0x46 + Read.relOps.idxOf op
  | .rel .w64 op => 0x51 + Read.relOps.idxOf op
  | .bin .w32 op => 0x6A + Read.binOps.idxOf op
  | .bin .w64 op => 0x7C + Read.binOps.idxOf op
  | .load w bytes signed offset => access (.load w bytes signed offset) offset
  | .store w bytes offset => access (.store w bytes offset) offset
where
  access (i : Instr) (offset : Nat) : Nat :=
    0x28 + (List.range 23).findIdx fun k => (Read.access (UInt8.ofNat (0x28 + k))).any (· offset == i)

/-- What a step wrote outside the operand stack. -/
structure Write where
  kind  : Nat := 0
  at_   : Nat := 0
  value : Nat := 0
  width : Nat := 0

/-- The write of the instruction `i`, which took the machine from `s` to `t`. -/
def write (cfg : Config) (env : Env) (s t : State) (i : Instr) : Write :=
  let top := (s.slots.back?.getD 0).toNat
  match i with
  | .store _ bytes _ =>
    { kind := 1, at_ := (writes cfg env s).addr, value := top % 2 ^ (8 * bytes), width := bytes }
  | .localSet n | .localTee n => { kind := 2, at_ := n, value := top }
  | .globalSet n => { kind := 3, at_ := n, value := top }
  | .memoryGrow => if t.slots.back? = some 0xFFFFFFFF then {} else { kind := 4, at_ := t.mem.pages }
  | .call _ | .callIndirect _ =>
    let r := writes cfg env s
    if r.len = 0 then {} else
      let written := t.mem.bytes.extract r.addr (r.addr + r.len)
      { kind := 5, at_ := r.addr, value := ofLe ((sha256 written).extract 0 8), width := r.len }
  | _ => {}

/-- The top operand of the running function, or 0 if it has none. -/
def topOperand (cfg : Config) (s : State) : UInt64 :=
  match s.frames.back?, cfg.funcs[s.func]? with
  | some frame, some (.guest f) =>
    if s.slots.size > frame.base + f.type.params.length + f.locals then s.slots.back?.getD 0 else 0
  | _, _ => 0

def header (module : ByteArray) : ByteArray :=
  "HMST".toUTF8 |> le 2 1 |> le 2 costVersion |> (· ++ sha256 module)

/-- The record of step `n`, which executed `i` in `s` and led to `t`. -/
def record (cfg : Config) (env : Env) (n : Nat) (s t : State) (i : Instr) : ByteArray :=
  let w := write cfg env s t i
  ByteArray.emptyWithCapacity 64 |> le 8 n |> le 4 s.func |> le 4 s.op |> le 2 (opcode i)
    |> le 2 w.kind |> le 4 t.slots.size |> le 8 t.fuel |> le 8 (topOperand cfg t).toNat
    |> le 8 w.at_ |> le 8 w.value |> le 4 w.width |> le 4 t.frames.size

/-- The last record: where and how the run ended, and the memory it left. -/
def final (ending : Nat) (s : State) : ByteArray :=
  let result := if ending = 0 then s.slots[0]?.getD 0 else 0
  ByteArray.emptyWithCapacity 64 |> le 8 0xFFFFFFFFFFFFFFFF |> le 4 s.func |> le 4 s.op
    |> le 2 ending |> le 2 0 |> le 4 s.slots.size |> le 8 s.fuel |> le 8 result.toNat
    |> le 8 s.mem.pages |> (· ++ (sha256 s.mem.bytes).extract 0 16)

/-- Steps between two state records. -/
def stateInterval : Nat := 4096

/-- Hashes of the memory and of the slots in use, after `n` steps. -/
def stateRecord (n : Nat) (s : State) : ByteArray :=
  let slots := s.slots.foldl (fun out v => le 8 v.toNat out) .empty
  ByteArray.emptyWithCapacity 64 |> le 8 0xFFFFFFFFFFFFFFFE |> le 8 n
    |> (· ++ (sha256 s.mem.bytes).extract 0 24) |> (· ++ (sha256 slots).extract 0 24)

variable {m : Type → Type} [Monad m]

/-- Like `run`, but passes a record to `emit` for every successful step, and with `hashes` also the
state records. The state counts steps. -/
def steps (emit : ByteArray → m Unit) (hashes : Bool) (cfg : Config) (env : Env) (s : State) :
    StateT Nat m Result := do
  match _h : step cfg env s with
  | .next t =>
    let n ← getModify (· + 1)
    if let some i := cfg.fetch s then emit (record cfg env n s t i)
    if hashes && (n + 1) % stateInterval = 0 then emit (stateRecord (n + 1) t)
    steps emit hashes cfg env t
  | r => return r
termination_by s.fuel
decreasing_by exact step_fuel_lt _h

/-- Like `execute`, but passes the trace to `emit`. Also returns the number of steps. -/
def execute (emit : ByteArray → m Unit) (module : ByteArray) (cfg : Config) (env : Env) (p : Program)
    (func : Nat) (args : Array UInt64) (fuel : Nat) (hashes : Bool := false) : m (Result × Nat) := do
  emit (header module)
  let (r, n) ← (executeWith (steps emit hashes cfg env) cfg p func args fuel).run 0
  match r with
  | .done s | .next s => emit (final 0 s)
  | .trap t s => emit (final t.code s)
  return (r, n)

end Trace

/-! ## Host scripts -/

/-- The replies of a host, in order. A call after the last one is denied. If `credential` is not
empty, a request or reply that contains it is blocked. -/
structure Script where
  credential : ByteArray := .empty
  replies    : Array Reply := #[]

namespace Script

def read : Read Script := do
  let start ← Read.pos
  if (← Read.take 6) ≠ ⟨#[0x48, 0x4D, 0x48, 0x53, 1, 0]⟩ then Read.fail start .badMagic
  let bytes : Read ByteArray := do Read.take (Trace.ofLe (← Read.take 4))
  let credential ← bytes
  -- Every reply takes at least twelve bytes.
  let mut replies := #[]
  for _ in [0:(← Read.remaining) / 12 + 1] do
    if (← Read.remaining) = 0 then break
    let result := UInt64.ofNat (Trace.ofLe (← Read.take 8))
    replies := replies.push { result, bytes := ← bytes }
  return { credential, replies }

def env (s : Script) : Env := fun hist _ => s.replies[hist.length]?.getD { result := 0, bytes := .empty }

/-- Allows as many calls as there are replies: every request uses a secret with that many uses. -/
def policy (s : Script) : Policy where
  manifest := { secret := some [{ use := .sign 0, maxUses := s.replies.size }] }
  parse _ := some (.sign 0 0)
  scan b := s.credential.size > 0 &&
    (List.range (b.size + 1)).any fun i => b.extract i (i + s.credential.size) == s.credential

end Script

end Hematome
