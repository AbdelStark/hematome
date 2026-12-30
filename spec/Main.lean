import Hematome

/-! The `hematome-spec` executable. `README.md` describes the commands. -/

open Hematome

def usage := "usage: hematome-spec check MODULE...
       hematome-spec run   MODULE [--entry NAME] [--arg TYPE:VALUE]... [--fuel N] [--host SCRIPT]
       hematome-spec trace MODULE [the same options] [--state-hashes] -o FILE
       hematome-spec session MODULE COMMANDS"

structure Options where
  entry  : String := "run"
  args   : Array (ValType × UInt64) := #[]
  fuel   : Nat := 100000000
  host   : Option String := none
  output : Option String := none
  hashes : Bool := false

/-- `i32:7` or `i64:-1`. Signed and unsigned values are accepted. -/
def parseArg (s : String) : Option (ValType × UInt64) := do
  let [type, value] := s.splitOn ":" | none
  let (type, bits) ← [("i32", ValType.i32, 32), ("i64", .i64, 64)].lookup type
  let v ← value.toInt?
  guard (-2 ^ (bits - 1) ≤ v ∧ v < 2 ^ bits)
  return (type, Read.slot bits v)

def parseOptions (o : Options) : List String → Option Options
  | [] => some o
  | "--entry" :: name :: rest => parseOptions { o with entry := name } rest
  | "--arg" :: arg :: rest => do parseOptions { o with args := o.args.push (← parseArg arg) } rest
  | "--fuel" :: n :: rest => do
    let fuel ← n.toNat?
    guard (fuel < 2 ^ 64)
    parseOptions { o with fuel } rest
  | "--host" :: file :: rest => parseOptions { o with host := some file } rest
  | "--state-hashes" :: rest => parseOptions { o with hashes := true } rest
  | "-o" :: file :: rest => parseOptions { o with output := some file } rest
  | _ => none

/-- The name of a constructor without its namespace. -/
def nameOf {α : Type} [Repr α] (a : α) : String := ((reprStr a).splitOn ".").getLast!

/-- Decodes and validates, and describes the outcome as JSON. -/
def check (bytes : ByteArray) : String × Option Valid :=
  let refused (kind : String) (code : Nat) (name : String) (at_ : Nat) :=
    s!"\{\"schema\":\"hematome.spec-check/1\",\"class\":\"{kind}\",\"code\":{code},\"name\":\"{name}\",\"at\":{at_}}"
  match decode bytes with
  | .error e => (refused "malformed" e.code.code (nameOf e.code) e.pos, none)
  | .ok m => match validate m with
    | .error e => (refused "invalid" e.code.code (nameOf e.code) e.pos, none)
    | .ok v => ("{\"schema\":\"hematome.spec-check/1\",\"class\":\"valid\"}", some v)

def rejected (message : String) : IO UInt32 := do IO.eprintln message; return 3

def misused (message : String) : IO UInt32 := do IO.eprintln message; return 2

/-- Runs an exported function. The trace goes to `emit`, and a summary to standard output. -/
def invoke (file : String) (o : Options) (emit : ByteArray → IO Unit) : IO UInt32 := do
  let bytes ← IO.FS.readBinFile file
  let (report, valid) := check bytes
  let some v := valid | rejected report
  let script : Except DecodeError Script ← match o.host with
    | none => pure (.ok {})
    | some file => do pure (Script.read.eval (← IO.FS.readBinFile file))
  let .ok script := script | misused "the host script is malformed"
  let (cfg, program) ← match v.link script.policy with
    | .ok linked => pure linked
    | .error (.link index code) => return ← rejected s!"import {index}: {nameOf code}"
    | .error .limit => return ← rejected "the initial memory exceeds the limit of the run"
  let some (func, type) := v.entry o.entry | misused s!"the module defines no function {repr o.entry}"
  unless type.params = (o.args.map (·.1)).toList do
    return ← misused s!"the arguments do not match the type of {repr o.entry}"
  let (r, steps) ← Trace.execute emit bytes cfg script.env program func (o.args.map (·.2)) o.fuel o.hashes
  let (ending, s) := match r with
    | .done s | .next s => (0, s)
    | .trap t s => (t.code, s)
  let result := if ending = 0 then (s.slots[0]?.map fun v => s!"\"{v}\"").getD "null" else "null"
  IO.println s!"\{\"schema\":\"hematome.spec-run/1\",\"ending\":{ending},\"result\":{result},\"steps\":\"{steps}\",\"fuel\":\"{s.fuel}\",\"func\":{s.func},\"op\":{s.op},\"pages\":{s.mem.pages}}"
  return 0

/-- How a run ended: 0 or the code of the trap, and the state. -/
def ended : Result → Nat × State
  | .done s | .next s => (0, s)
  | .trap t s => (t.code, s)

/-- A name as hexadecimal UTF-8, so that a command line can hold any name. -/
def hexName (s : String) : String :=
  s.toUTF8.foldl (fun out b => out ++ String.ofList [Nat.digitChar (b.toNat / 16), Nat.digitChar (b.toNat % 16)]) ""

/-- Instantiates a module without imports and runs the lines of `commands` on that one instance.
Its memory, table and globals live on from call to call, also after a trap. Each call has its own
fuel. Prints a line for the instantiation, and one for each command. -/
def session (file commands : String) : IO UInt32 := do
  let fuel := 2 ^ 62
  let (report, valid) := check (← IO.FS.readBinFile file)
  let some v := valid | rejected report
  -- The machine of the conformance runner has the same limit.
  let .ok (cfg, program) := v.link {} { pages := 65536 } | rejected "the module cannot be linked"
  let print (ending : Nat) (result : Option UInt64) : IO Unit :=
    IO.println s!"\{\"ending\":{ending},\"result\":{(result.map fun r => s!"\"{r}\"").getD "null"}}"
  let call (func : Nat) (args : Array UInt64) (s : State) : Nat × State :=
    match enter cfg func args { s with fuel, slots := #[], frames := #[] } with
    | .next s => ended (run cfg (Script.env {}) s)
    | r => ended r
  let mut (ending, s) := ended (instantiate program fuel)
  if ending = 0 then if let some f := program.start then (ending, s) := call f #[] s
  print ending none
  if ending ≠ 0 then return 0
  for line in (← IO.FS.lines commands) do
    match line.splitOn " " with
    | ["get", name] =>
      let some e := v.module.exports.find? fun e => e.kind = .global && hexName e.name = name
        | return ← misused s!"no such global: {line}"
      print 0 s.glob[e.index]?
    | "call" :: name :: args =>
      let some e := v.module.exports.find? fun e => e.kind = .func && hexName e.name = name
        | return ← misused s!"no such function: {line}"
      let some args := args.mapM parseArg | return ← misused s!"malformed arguments: {line}"
      let some (.guest f) := cfg.funcs[e.index]? | return ← misused s!"no such function: {line}"
      unless f.type.params = args.map (·.1) do return ← misused s!"the arguments do not match: {line}"
      (ending, s) := call e.index (args.map (·.2)).toArray s
      print ending (if ending = 0 then s.slots[0]? else none)
    | _ => return ← misused s!"not a command: {line}"
  return 0

def main : List String → IO UInt32
  | "check" :: files@(_ :: _) => do
    let mut code : UInt32 := 0
    for file in files do
      let (report, valid) := check (← IO.FS.readBinFile file)
      IO.println report
      if valid.isNone then code := 3
    return code
  | "run" :: file :: rest => match parseOptions {} rest with
    | some o@{ output := none, hashes := false, .. } => invoke file o fun _ => pure ()
    | _ => misused usage
  | ["session", file, commands] => session file commands
  | "trace" :: file :: rest => match parseOptions {} rest with
    | some o@{ output := some output, .. } => do
      -- The file appears under its name only when the run has ended.
      let part := output ++ ".part"
      let code ← IO.FS.withFile part .write fun h => invoke file o h.write
      if code = 0 then IO.FS.rename part output else IO.FS.removeFile part
      return code
    | _ => misused usage
  | _ => misused usage
