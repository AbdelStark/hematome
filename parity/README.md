# Conformance and parity

[RFC-0012](../docs/rfcs/RFC-0012-differential-parity-and-spec-lock.md) and [07-testing-strategy](../docs/spec/07-testing-strategy.md) describe what is tested and why.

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
