import Lean.Elab.Command
import Lean.Util.CollectAxioms
import Statements

/-!
Fails if a theorem in `Statements` depends on an axiom outside Lean's three standard ones. This
rejects unfinished proofs and proofs that trust compiled code. Run with `lake env lean Gate.lean`.
-/

open Lean

run_cmd
  let env ← getEnv
  let some module := env.getModuleIdx? `Statements | throwError "Statements is not imported"
  let names := env.header.moduleData[module]!.constNames.filter fun n =>
    !n.isInternal && (env.find? n).any (·.isTheorem)
  for name in names do
    for used in ← collectAxioms name do
      unless [``propext, ``Classical.choice, ``Quot.sound].contains used do
        throwError "{name} depends on {used}"
  logInfo m!"axioms: ok ({names.size} theorems)"
