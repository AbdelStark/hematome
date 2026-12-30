# Lean model

The reference model of the hematome machine, in Lean 4.37.0 without external libraries. [RFC-0011](../docs/rfcs/RFC-0011-lean-specification.md) describes the design and what the theorems do and do not say.

| Path | Contents |
|---|---|
| `Hematome.lean`, `Hematome/` | The model and its proofs |
| `Statements.lean` | Every protected theorem, restated in full and proven by the model's theorem |
| `Gate.lean` | Checks the axioms of everything in `Statements.lean` |
| `Tests.lean` | Evaluated examples |
| `gate/` | Script that runs all proof gates, and its tests |

## Gates

```sh
cd spec
lake build                          # the model and the statements
lake exe hematome-spec-tests        # evaluated examples
node gate/gate.mjs                  # all proof gates
node --test 'gate/*.test.mjs'       # tests of the gates themselves
```

`gate.mjs` fails if:

1. A `.lean` file uses `sorry`, `admit`, `axiom`, `native_decide`, `unsafe`, `partial`, `implemented_by` or `extern` outside a comment.
2. `lake build` reports an error or a warning. This includes a theorem in `Statements.lean` that its proof no longer matches, so a theorem cannot be weakened unnoticed.
3. A theorem in `Statements.lean` depends on an axiom other than `propext`, `Classical.choice` and `Quot.sound`.

A protected theorem is one that `Statements.lean` restates. Adding or changing a statement there needs the same care as changing the claim in RFC-0011.
