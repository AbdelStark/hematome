# 07. Testing Strategy

## Layers

| Layer | Question it answers | Location |
|---|---|---|
| Proofs | Is the model safe? | `spec/` |
| Unit and property tests | Does each function meet its contract? | `*_tests.blood` beside the code |
| Conformance | Does the VM implement Wasm? | `parity/` |
| Parity | Does Blood equal the model, step by step? | `parity/` |
| Refusal tests | Does the compiler reject misuse? | `escapes/refusals/` |
| Escape suite | Do hostile modules end as expected? | `escapes/` |
| Replay | Does a recorded run reproduce on each target? | `trace/`, `web/` |
| Site tests | Does the demo work from a share link? | `site/` |

Property tests use `std.Tape` seeds and the first-party `verify` package as a test dependency. A failing seed is added to the regression list in the same change that fixes it.

## Conformance profile

The corpus is `test/core` from the WebAssembly specification at tag `wg-1.0`, commit `977f97014c962f7bd1291fcc6d28b41a924882bf`. Scripts are converted by `wast2json` from WABT 1.0.42 with every post-1.0 proposal disabled. Converted files are a build product and are not committed; the corpus hash is.

The scope excludes floating point, so each command is classified mechanically:

| Class | Rule | Expected result |
|---|---|---|
| Retained | Its module contains no `f32` or `f64` type or opcode | Same result as the specification |
| Float-bearing | Its module contains one | Load fails with `UnsupportedFloat` |
| Text-only | `assert_malformed` on quoted text | Skipped: hematome has no text parser |

A survey of the corpus at that commit counted 18,438 assertions: 3,837 in float-free modules, of which 430 are text-only, and 14,601 float-bearing. The converted corpus has the same counts. [`parity/corpus.json`](../../parity/corpus.json) records them for each file, and any change to them fails CI. This prevents a classifier bug from silently shrinking coverage.

Fifteen corpus files retain nothing, among them `left-to-right`, `unwind`, `unreachable` and `memory_redundancy`. Integer-only equivalents of the control-flow cases in those files are written by hand and stored in [`parity/supplement/`](../../parity/README.md#supplements). Both implementations run them.

Two mappings need care. The corpus expects `call stack exhausted`, which corresponds to trap 9 or 10. Its spectest imports are provided by a test-only linker table that is not reachable from `sandbox`.

## Parity

Per pull request: all golden vectors plus 2,000 generated modules. Nightly: 50,000 generated modules with a fresh seed, which the job prints. Both compare accept or reject decisions, step traces and final memory hashes. See [RFC-0012](../rfcs/RFC-0012-differential-parity-and-spec-lock.md).

## Cross-target determinism

The same runner executes conformance, golden vectors and replay on native code and on `wasm32-unknown-unknown` under Node.js. Outputs are compared as bytes.

The `replay` gate records every escape case, the example and 20 runs with planned faults on both targets. The transcripts must be equal as bytes, and each target replays those of the other with the same outcome. A replay takes the time from the transcript, so only the comparison of the transcripts can find a clock that differs. The gate therefore also records with a clock that is wrong by one nanosecond, and fails if it does not see that.

## CI gates

| Gate | Blocks merge | Blocks deployment |
|---|---|---|
| `spec`: build, no `sorry`, axiom allowlist | yes | yes |
| `check`: `blood check`, `blood lint` (Blood 0.0.27 has no formatter) | yes | yes |
| `core-purity`: no FFI, no `std.Unsafe`, `caps: []`, no ambient system access and no floats in core | yes | yes |
| `docs`: relative links and heading anchors resolve | yes | yes |
| `unit`: unit and property tests on Linux and macOS | yes | yes |
| `corpus`: the class of every assertion is the recorded one | yes | yes |
| `conformance`: native and Wasm | yes | yes |
| `parity`: golden vectors and fuzz budget | yes | yes |
| `refusals`: expected compiler diagnostics | yes | yes |
| `escapes`: traps and canary scan | yes | yes |
| `replay`: record on each target, replay on the other | yes | yes |
| `wasm-build`: empty import section, size limit | yes | yes |
| `spec-lock`: no mixed spec and implementation changes | yes | n/a |
| `site`: build, link check, scenario links and accessibility in Chrome and Firefox | yes | yes |
| `bench`: schema check; speed changes warn only | schema only | schema only |

## Test hygiene

- No test uses the live network. HTTP tests use a loopback server in `host/` only.
- Golden files change only through a named regeneration command, and the diff is reviewed.
- Each fixed bug adds a test that fails without the fix.
