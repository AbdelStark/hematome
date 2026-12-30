# Conformance and parity

[RFC-0012](../docs/rfcs/RFC-0012-differential-parity-and-spec-lock.md) and [07-testing-strategy](../docs/spec/07-testing-strategy.md) describe what is tested and why.

## Conformance

```sh
node parity/corpus.mjs
blood run parity -- conformance
```

The second command runs the converted corpus with the decoder, the validator and the machine. It prints each command that did not do what its script says, as `SCRIPT.wast:LINE: REASON`, and fails if there is one. It also fails if the number of assertions that passed or were skipped is not the `retained` total of [`corpus.json`](corpus.json).

A refusal counts only if it has the right reason: a module with floats must fail with `UnsupportedFloat`, and an invalid module must pass the decoder. The texts of traps map to the trap codes of [RFC-0003](../docs/rfcs/RFC-0003-interpreter-and-trap-model.md); `call stack exhausted` is trap 9 or 10.

[`link.blood`](link.blood) links modules with each other and with `spectest`. It exists only for this runner. Core packages cannot use it, because `tools/core-purity.mjs` allows them to depend on core packages only.

[`skipped.json`](skipped.json) lists the commands that do not run, by script and line, with the reason. They contain 73 of the 3,407 retained assertions:

| Script | Assertions | Reason |
|---|---|---|
| `imports` | 34 | They import from the module `test`, which has floats |
| `linking`, `elem` | 38 | They need a memory, a table or a mutable global that two instances share |
| `binary` | 1 | The malformed module also has a float type, which is refused first |

## Supplements

Fifteen scripts of the corpus have assertions but no retained one, because each of their modules has a float somewhere. The cases in them that are not about floats are written again for integers in `supplement/`:

| Supplement | Replaces | Cases |
|---|---|---|
| [`left-to-right`](supplement/left-to-right.wast) | `left-to-right` | Order of evaluation of operands, for every integer operator, store, call and `select` |
| [`unwind`](supplement/unwind.wast) | `unwind` | Operands that a branch or `return` removes, and unreachable code after it |
| [`unreachable`](supplement/unreachable.wast) | `unreachable` | `unreachable` in place of each kind of operand |
| [`memory_redundancy`](supplement/memory_redundancy.wast) | `memory_redundancy` | Loads after overlapping stores |
| [`endianness`](supplement/endianness.wast) | `endianness` | Byte order of loads and stores |
| [`conversions`](supplement/conversions.wast) | `conversions` | Wrap and extend |

The other nine test floats only and have no supplement: `f32`, `f32_bitwise`, `f32_cmp`, `f64`, `f64_bitwise`, `f64_cmp`, `float_exprs`, `float_memory` and `float_misc`.

Both implementations run them:

```sh
node parity/corpus.mjs
blood run parity -- conformance --supplement
(cd spec && lake build hematome-spec) && node --test parity/supplement.test.mjs
```

The model starts a new instance for each call, and the runner does not. A function in a supplement must therefore set up all the state that it reads.

## Golden vectors

`golden/VERSION/` has runs of the model at that version. `blood run parity -- golden` repeats them in the machine and compares the traces, for the version that [`vm/spec_version.blood`](../vm/spec_version.blood) pins. `blood test` does the same. Together the vectors execute every opcode and end with every trap code.

| File | Contents |
|---|---|
| `index.json` | For each vector: module, arguments, fuel, ending code, and SHA-256 of the trace |
| `MODULE.wasm` | A module that exports `run`. Several vectors can share one |
| `VECTOR.hmhs` | The [host script](../docs/rfcs/RFC-0012-differential-parity-and-spec-lock.md#host-scripts), if the vector has one. Without one, every host call is denied |
| `VECTOR.hmst` | The [trace](../docs/rfcs/RFC-0012-differential-parity-and-spec-lock.md#step-trace-format), if it has at most 4,096 steps |

To add a vector, write a module in [`vectors/`](vectors/) and add a line to the list in [`golden.mjs`](golden.mjs). Then write the directory again:

```sh
node parity/golden.mjs                 # needs lake, and wat2wasm from WABT 1.0.42
node --test parity/golden.test.mjs     # every opcode and trap code still occurs
```

`golden.mjs` refuses to run if `spec/` has changes that are not committed. Never edit the directory by hand: CI writes it again and fails if the result differs. [The spec lock](../docs/rfcs/RFC-0012-differential-parity-and-spec-lock.md#spec-lock) applies to it.

## Differences

```sh
blood run parity -- diff A B
```

This prints the first record in which two step traces differ, the names of the fields that differ, and the five records before it, which are equal. For example, with a machine that compares unsigned numbers in `i32.lt_s`:

```
     step=17 func=0 op=17 opcode=local.get write=none slots=4 fuel=999982 top=2147483648 at=0 value=0 width=0 depth=1
     step=18 func=0 op=18 opcode=i32.ne write=none slots=3 fuel=999981 top=1 at=0 value=0 width=0 depth=1
     step=19 func=0 op=19 opcode=drop write=none slots=2 fuel=999980 top=0 at=0 value=0 width=0 depth=1
     step=20 func=0 op=20 opcode=local.get write=none slots=3 fuel=999979 top=0 at=0 value=0 width=0 depth=1
     step=21 func=0 op=21 opcode=local.get write=none slots=4 fuel=999978 top=2147483648 at=0 value=0 width=0 depth=1
record 22, different: top
  A  step=22 func=0 op=22 opcode=i32.lt_s write=none slots=3 fuel=999977 top=0 at=0 value=0 width=0 depth=1
  B  step=22 func=0 op=22 opcode=i32.lt_s write=none slots=3 fuel=999977 top=1 at=0 value=0 width=0 depth=1
```

[RFC-0012](../docs/rfcs/RFC-0012-differential-parity-and-spec-lock.md#step-trace-format) explains the fields. The exit code is 0 if the traces are equal, 1 if they differ, and 2 if a file cannot be read or is not a trace. `golden` prints the same report.

## Corpus

The WebAssembly 1.0 test suite is the check that is independent of both hematome implementations.

```sh
node parity/corpus.mjs            # fetch, convert, classify, and compare with corpus.json
node parity/corpus.mjs --update   # write corpus.json again
```

The script needs `wast2json` and `wasm-objdump` from WABT 1.0.42. It downloads the corpus at the commit of tag `wg-1.0`, checks it against [`tools/downloads.sha256`](../tools/downloads.sha256), and writes to `.cache/corpus/converted/`. For each script there is a JSON file in the format of `wast2json`, next to its modules. Every command in it except `register` has one more field, `class`:

| `class` | Meaning | Expected result |
|---|---|---|
| `retained` | The module has no `f32` or `f64` type or opcode, or is a malformed binary | That of the specification |
| `float` | The module has one | Load fails with `UnsupportedFloat` |
| `text` | `assert_malformed` on quoted text | Skipped |

A command that calls a function has the class of the module that it calls. `wasm-objdump` finds the floats, not the decoder of hematome, so a bug in the decoder cannot move an assertion to another class.

[`corpus.json`](corpus.json) has the number of assertions in each class and the number of modules, for each script. Look at the difference before you commit an update: a smaller `retained` means less coverage.

The totals are those of the survey in [07-testing-strategy](../docs/spec/07-testing-strategy.md#conformance-profile): 14,601 assertions are float-bearing, and 3,407 retained and 430 text-only ones make up the other 3,837.

WABT no longer reads `assert_return_canonical_nan` and `assert_return_arithmetic_nan`. The script turns them into `assert_return` before the conversion. All 1,894 are float-bearing.
