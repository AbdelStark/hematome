# Conformance and parity

[RFC-0012](../docs/rfcs/RFC-0012-differential-parity-and-spec-lock.md) and [07-testing-strategy](../docs/spec/07-testing-strategy.md) describe what is tested and why.

## Conformance

```sh
node parity/corpus.mjs
blood run parity -- conformance
tools/pinned-model.sh && blood run parity -- conformance --engine lean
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

The third command runs the same commands with the same expected results in the Lean model. If the machine and the model share a bug, the parity runs below cannot see it, and this one can. The model links guests to `hematome_v1` and to nothing else, so it skips another 96 assertions about modules that import from `spectest` or from another module, and runs 3,238. They have `"engine": "lean"` in `skipped.json`:

| Script | Assertions |
|---|---|
| `imports` | 43 |
| `linking` | 40 |
| `elem` | 5 |
| `data` | 4 |
| `func_ptrs` | 3 |
| `names` | 1 |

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
blood run parity -- conformance --engine lean --supplement
```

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

## Generated modules

```sh
tools/pinned-model.sh                                        # build the model
blood run --release parity -- fuzz --count 2000              # seeds 0 to 1,999
blood run --release parity -- fuzz --seed 1234 --count 1     # one module again
blood run --release parity -- fuzz --mode invalid            # one mode: typed, mutated or invalid
```

`fuzz` builds one module for each seed, runs it with 20,000 units of fuel in the machine and in the model, and compares the outcomes. At the end it lists the opcodes and traps that no module reached, which is a failure with `--coverage`. The seed also decides the mode, unless `--mode` does:

| Mode | Share | Module |
|---|---|---|
| `typed` | 70% | Valid, from the grammar below |
| `mutated` | 20% | A typed module with 1 to 8 changed bytes |
| `invalid` | 10% | A typed module with one deliberate error. Three of four have an error for one of the 18 validation codes, and the others a section that is repeated, missing, moved, renamed, resized or cut off |

If both sides run the module, the traces with state hashes must be equal. If both refuse it, the class must be the same: malformed, float, invalid, or not started, which is a valid module without a matching `run` or with too much memory. Codes and offsets are not compared, because the decoders may notice a problem at different bytes. A crash of the model is always a difference.

For a [difference](#differences), `fuzz` prints the seed and arguments and keeps the module in `.cache/parity/SEED.wasm`. It then removes functions, and after them instructions, for as long as the two sides still differ in the same classes, and writes the result to `SEED.min.wasm`. The traces of the two sides are in `.model` and `.machine` files next to each module. After 10 differences it stops. Mutated modules and those with a broken section are not minimized. If the machine crashes, `fuzz` ends without a report, and the file that is left belongs to the seed that did it.

A typed module comes from a type-directed grammar, so it is always valid. It has no imports.

| Part | Choice |
|---|---|
| Types | 1 to 5, with up to 3 parameters and at most 1 result. Equal types can occur twice |
| Functions | 1 to 6. Function 0 is `run`. Each has up to 9 locals and about 60 nodes, 5 levels deep |
| Globals | 0 to 4, of which 75% are mutable |
| Table, memory | In 80% and 95% of the modules. One segment of 200 ends one item too late |
| Start function | In 30% of the modules that have a function of the right type |

| Expression | Weight | Statement | Weight |
|---|---|---|---|
| Binary operator | 20 | `local.set` | 25 |
| Constant, local or global | 14 | Store | 20 |
| Load | 13 | `block`, `loop` or `if` | 15 |
| `block`, `loop` or `if` | 12 | `drop` | 12 |
| Comparison | 10 | `global.set` | 12 |
| Unary operator or conversion | 9 | Call | 10 |
| Call | 13 | Switch: `br_table` in nested blocks | 6 |
| Division or remainder | 6 | `br_if` | 5 |
| `select` | 5 | `br`, `br_table`, `return` or `unreachable` | 2 |
| `local.tee` | 4 | `nop` | 1 |
| `memory.size` or `memory.grow` | 4 | | |
| `br_if` with a value | 3 | | |
| `br`, `br_table`, `return` or `unreachable` | 1 | | |

Most traps end a run early and hide the code after them, so the grammar makes them rare: 88% of the addresses are cut to the first 32 KiB, 9% are close to the end of the first page, and 3% are arbitrary. 85% of the divisors are odd. Loops count a local down, and 93% of the direct calls go to a later function. In 3% of the functions the first instruction is a call of the function itself, which reaches the limit on frames, or the one on slots if there are thousands of locals.

A change of the grammar changes the module of every seed. A test in `fuzz_tests.blood` has the hash of the first 100 modules, which must be the same on every platform.

## Planted bugs

```sh
tools/pinned-model.sh
node parity/mutants.mjs                               # all 20, in about 13 minutes
node parity/mutants.mjs 'i32.le_s excludes equal'     # one of them
```

A parity suite that finds nothing looks the same as one that works. The script plants one bug at a time in a copy of the repository, runs the golden vectors and the 2,000 modules of a pull request, and fails if neither notices. The copy has to pass without a bug first, and a bug that does not compile is an error.

The numbers are the vectors and modules that differ. `fuzz` stops after 10.

| Bug | Golden | Fuzz |
|---|---|---|
| `i32.lt_s` compares unsigned | 2 | 10 or more |
| `i32.le_s` excludes equal | none | 10 or more |
| `i64.gt_u` compares signed | 1 | 6 |
| `i32.shr_s` shifts in zeros | 2 | 10 or more |
| `i64` shift counts are modulo 32 | 1 | 10 or more |
| `i32.rem_s` traps for MIN / -1 | 1 | 9 |
| `i64.div_s` wraps for MIN / -1 | 1 | 6 |
| `i64.extend_i32_s` does not extend the sign | 1 | 10 or more |
| `i32.load8_s` does not extend the sign | 1 | 4 |
| `i64.store32` writes 8 bytes | 2 | 10 or more |
| The last byte of the memory is out of bounds | 1 | 10 or more |
| Addresses wrap at 32 bits | none | 2 |
| `memory.grow` cannot reach the maximum | 2 | 10 or more |
| The price of locals rounds down | 1 | 10 or more |
| Locals are not zeroed | none | 10 or more |
| One frame more than the limit | 1 | 10 or more |
| `call_indirect` does not check the type | 1 | crash |
| `br_table` uses the default for the last entry | 1 | 10 or more |
| A branch over one operand loses its value | none | 10 or more |
| A call that cannot be paid for costs its step | none | 2 |

The bugs are text replacements in [`mutants.mjs`](mutants.mjs). A test in CI fails if one of them no longer applies, and then the replacement has to follow the source.

## WebAssembly

```sh
node parity/corpus.mjs
node parity/wasm/run.mjs          # and the first 500 generated modules
node parity/wasm/run.mjs 5000     # or more
```

The machine must give the same results as native code and as WebAssembly. The script builds this package for `wasm32-unknown-unknown`, checks that the module has no imports, and runs it in Node.js. It compares the outputs with those of `blood run parity -- outputs COUNT` as bytes. There is one line for each run:

| Run | Contents of the line |
|---|---|
| Script of the corpus or a supplement | Assertions that passed and were skipped, modules that were refused, and all failures |
| Golden vector | Length and SHA-256 of the trace |
| Generated module, in the mode of its seed | SHA-256 of the module, and the trace with state hashes or the reason of the refusal |

The generator runs on both sides, so this also shows that a seed gives the same module everywhere. [`outputs.blood`](outputs.blood) has the code that both targets share, and [`exports.blood`](exports.blood) the exports, which only this script uses. The build needs the Clang and `wasm-ld` of [CONTRIBUTING.md](../CONTRIBUTING.md#run-the-gates).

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
