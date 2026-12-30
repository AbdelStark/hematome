# Lean model

The reference model of the hematome machine, in Lean 4.37.0 without external libraries. [RFC-0011](../docs/rfcs/RFC-0011-lean-specification.md) describes the design and what the theorems do and do not say.

| Path | Contents |
|---|---|
| `Hematome.lean`, `Hematome/` | The model and its proofs |
| `Statements.lean` | Every protected theorem, restated in full and proven by the model's theorem |
| `Gate.lean` | Checks the axioms of everything in `Statements.lean` |
| `Tests.lean` | Evaluated examples |
| `Main.lean`, `cli.test.mjs` | The `hematome-spec` executable and its tests |
| `fixtures/` | A module, its host script and its trace, which the encoder in `vm/` must reproduce too |
| `VERSION` | Version of the model, which the implementation pins |
| `gate/` | Script that runs all proof gates, and its tests |

## Executable

`lake build hematome-spec` builds `.lake/build/bin/hematome-spec`.

```
hematome-spec check MODULE...
hematome-spec run   MODULE [--entry NAME] [--arg TYPE:VALUE]... [--fuel N] [--host SCRIPT]
hematome-spec trace MODULE [the same options] [--state-hashes] -o FILE
hematome-spec session MODULE COMMANDS
```

- `check` decodes and validates each module and prints one JSON line for it, with the class (`valid`, `malformed` or `invalid`), the error code and the byte offset.
- `run` calls an exported function and prints how the run ended. `ending` is 0 for a return and the trap code otherwise. 64-bit numbers are strings.
- `trace` does the same and writes a step trace. The file appears only when the run has ended. `--state-hashes` adds a record with hashes of the memory and the slots after every 4,096th step.
- `session` runs the lines of a file on one instance, whose memory, table and globals live on from call to call, also after a trap. `call NAME [TYPE:VALUE]...` calls an exported function and `get NAME` reads an exported global, with names in hexadecimal UTF-8. It prints one line for the instantiation, which is the last if that traps, and one for each command. Every call has 2^62 units of fuel, and a memory can have 65,536 pages.
- `--entry` defaults to `run`, and `--fuel` to 100,000,000. Arguments look like `i32:7` or `i64:-1`.
- `--host` names a host script. Without one, every host call is denied.

[RFC-0012](../docs/rfcs/RFC-0012-differential-parity-and-spec-lock.md#step-trace-format) defines the step trace and the host script.

| Exit code | Meaning |
|---|---|
| 0 | The modules are valid, or the run ended with a return or a trap |
| 1 | A file cannot be read or written |
| 2 | Wrong usage, unknown entry, wrong arguments or a malformed host script |
| 3 | A module was rejected |

`cli.test.mjs` defines the fixtures and compares them with the output of the executable. After a deliberate change of the format, run it with `UPDATE_FIXTURES=1` to write them again.

## Gates

```sh
cd spec
lake build                          # the model and the statements
lake exe hematome-spec-tests        # evaluated examples
lake build hematome-spec && node --test cli.test.mjs
node gate/gate.mjs                  # all proof gates
node --test 'gate/*.test.mjs'       # tests of the gates themselves
```

`gate.mjs` fails if:

1. A `.lean` file uses `sorry`, `admit`, `axiom`, `native_decide`, `unsafe`, `partial`, `implemented_by` or `extern` outside a comment.
2. `lake build` reports an error or a warning. This includes a theorem in `Statements.lean` that its proof no longer matches, so a theorem cannot be weakened unnoticed.
3. A theorem in `Statements.lean` depends on an axiom other than `propext`, `Classical.choice` and `Quot.sound`.

A protected theorem is one that `Statements.lean` restates. Adding or changing a statement there needs the same care as changing the claim in RFC-0011.
