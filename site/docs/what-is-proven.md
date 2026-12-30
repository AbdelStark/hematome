# What is proven, and what is not

Proofs are useful only if you know what they talk about. This page draws that line.

## The model

`spec/` holds a definition of the machine in Lean 4. It decodes, validates and runs modules, and it is a program that you can execute. The theorems below are about this definition. The design records call the first four claims T1 to T4.

| Theorem | In words |
|---|---|
| `step_fuel_lt` (T1) | Every step lowers the fuel, whatever the instruction and whatever the host answers |
| `run_halts` (T2) | Every run ends, after at most as many steps as it has fuel |
| `step_mem_safe` (T3) | A step touches guest memory only inside its bounds, and bytes that it does not write keep their value |
| `denied_noninterference` (T4) | If two hosts give equal replies to every allowed request, the runs are equal. What a denied request would have returned cannot matter |
| `execute_noninterference` | The same for a whole invocation, from instantiation to the end |
| `secret_independence` | Without a `secret` section in the manifest, a run does not depend on any secret that the embedder holds |

[`spec/Statements.lean`](../../spec/Statements.lean) has the exact statements. A gate in CI refuses `sorry`, unexpected axioms and changes that weaken a statement.

## What the theorems leave out

- **They are not about the Blood code.** The interpreter that you run is a different program. Nothing extracts one from the other.
- **They say nothing about tables, globals or the stack.** `step_mem_safe` covers the guest's linear memory.
- **They do not cover allowed requests.** A reply to an allowed request may tell the guest anything.
- **The scanner is outside them.** With a `secret` grant, a run ends when credential material appears in a request or reply. That ending tells the guest's author one bit. The scanner knows some encodings and not all, as [Secrets and uninspected data](secrets.md#what-the-scanner-finds) says.
- **They do not cover hardware.** Timing and other side channels are out of scope.

## How the Blood machine is connected to the model

By testing, on the same inputs:

1. **Golden vectors.** The repository stores traces of the model. Together they execute every opcode and end with every trap code. The Blood machine must produce the same bytes.
2. **Fuzzing.** A generator makes modules. Both machines run them, and a tool reports the first step that differs.
3. **Conformance.** The integer part of the WebAssembly specification tests, with a reason for each skipped assertion.

A test can miss a difference, and a proof about the model cannot find it. That is one reason why hematome is not a security boundary. The [security section](../../docs/spec/06-security.md) lists the others.

## The specification lock

A pull request may change the model or the implementation, and never both. A wrong optimization therefore cannot be hidden by a matching change to the model. CI computes this from the changed files, and there is no override.
