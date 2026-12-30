import Hematome.Run
import Hematome.Validate

/-!
# Linking

Turns a valid module into a configuration and a program for the machine. RFC-0005 gives the rules
for imports. The rule that an import needs a grant is not modelled: a policy without the grant
denies every call.
-/

namespace Hematome

inductive LinkCode where | unknownModule | unknownImport | importType
deriving DecidableEq, Repr

/-- Why a valid module cannot run: an import, or more initial memory than the run limit allows. -/
inductive LinkError where
  | link (index : Nat) (code : LinkCode)
  | limit
deriving DecidableEq, Repr

def HostFn.named (name : String) : Option HostFn :=
  [("net_send", .netSend), ("fs_read", .fsRead), ("fs_write", .fsWrite), ("fs_stat", .fsStat),
   ("fs_list", .fsList), ("clock_now", .clockNow), ("secret_open", .secretOpen),
   ("secret_sign", .secretSign), ("fuel_remaining", .fuelRemaining)].lookup name

/-- Only functions can be imported, so no constant expression refers to a global. -/
def Init.value : Init → UInt64
  | .const v => v
  | .global _ => 0

def Valid.link (v : Valid) (policy : Policy) (limits : Limits := {}) :
    Except LinkError (Config × Program) := do
  let m := v.module
  let hosts ← m.imports.mapIdxM fun index i => do
    unless i.module == "hematome_v1" do throw (.link index .unknownModule)
    match HostFn.named i.name with
    | none => throw (.link index .unknownImport)
    | some fn => match i.kind with
      | .func type => if m.types[type]? = some fn.type then return Callee.host fn
                      else throw (.link index .importType)
      | _ => throw (.link index .importType)
  let memory := m.memories[0]?.getD { min := 0, max := some 0 }
  if memory.min > limits.pages then throw .limit
  let config := { policy with
    funcs := hosts ++ v.funcs.map fun f => .guest f.func, types := m.types, limits }
  return (config, {
    pageMin := memory.min
    pageMax := memory.max.getD 65536
    tableMin := (m.tables[0]?.map (·.min)).getD 0
    glob := v.globals.map (·.value)
    elements := (v.elements.zipWith (fun i e => (i.value.toNat, e.funcs.toList)) m.elements).toList
    data := (v.data.zipWith (fun i d => (i.value.toNat, d.bytes)) m.data).toList
    start := m.start })

/-- The index of the function exported as `name`, if the module defines it itself. -/
def Valid.entry (v : Valid) (name : String) : Option (Nat × FuncType) := do
  let e ← v.module.exports.find? fun e => e.kind = .func && e.name = name
  guard (e.index ≥ v.module.imports.size)
  let f ← v.funcs[e.index - v.module.imports.size]?
  return (e.index, f.func.type)

end Hematome
