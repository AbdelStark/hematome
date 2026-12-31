# 08. Performance Budget

## Position

hematome is an interpreter chosen for clarity and checkability. It will be much slower than a JIT. The budget protects two properties: the demo stays responsive, and overheads stay explainable.

## Metrics

| ID | Metric | Unit | Design target | Baseline, native | Baseline, wasm32 |
|---|---|---|---|---|---|
| P1 | Cold start: load, link and instantiate a 10 KiB module | microseconds | 1,000 or less | 106 (104 to 108) | 239 (234 to 248) |
| P2 | Metered throughput, `loop` | million instructions per second | 100 native, 20 in a browser | 246 (245 to 247) | 274 (273 to 274) |
| P2 | Metered throughput, `fib` | million instructions per second | none | 208 (207 to 208) | 165 (164 to 166) |
| P2 | Metered throughput, `sieve` | million instructions per second | none | 278 (277 to 279) | 273 (267 to 275) |
| P3 | Metering overhead against the unmetered loop | percent | 20 or less | 17.0 (16.5 to 17.3) | not measured |
| P4 | Peak host memory per instance, excluding guest pages | bytes | 2 MiB or less | 132,505 (132,474 to 132,546) | not measured |
| P5 | Transcript size per 1,000 host calls of `calls`, 64-byte replies | bytes | at most 160,000, derived from the format | 92,303 | 92,303 |
| P6 | `hematome.wasm`, gzip level 9 | bytes | Hard limit: 292,961, which is 110% of the 266,329 measured when the gate was set | none | 276,902 |

A baseline is the median, with the quartiles in parentheses. It comes from a run of `main` on the reference runner, which is `github-ubuntu-24.04-x64` with an AMD EPYC 7763, on 2026-12-30. The compilers are Blood 0.0.27 and Clang 18.1.3, and wasm32 ran in Node.js 24.22.3. The reports are [`native.json`](../../bench/results/native.json) and [`wasm32.json`](../../bench/results/wasm32.json) in `bench/results/`. No browser is measured.

P1 to P4 are warnings and never block a change. The target of P3 was 15 until the first correct measurement. That number was a guess. Seven reports of one commit in CI have medians from 14.6 to 19.6, depending on the processor. What is left is one comparison and one subtraction in each step, which [RFC-0004](../rfcs/RFC-0004-fuel-metering.md#rule) requires, next to a counter of the steps. A probe without that counter was faster, but the number of steps would then have to be derived from the fuel, and that accounting is harder to check. Clarity wins here. An earlier baseline of 30.3 was wrong, because it also measured a [difference in inlining](../../bench/README.md#metrics).

P6 is a gate on every change: `node tools/wasm-size.mjs hematome.wasm` fails above the limit. The baseline is the size that the `wasm-build` job measured on 2026-12-30, with Clang 18 on Linux. It is the first one with the interpreter and the session exports of [RFC-0013](../rfcs/RFC-0013-browser-build-and-demo.md#exports). The design target for the complete module stays 512 KiB. A change that exceeds the limit has to give its reason in the changelog when it raises the baseline.

## Evidence available today

A prototype loop with 200 million iterations was run three times on one Apple silicon laptop with Blood 0.0.27, release mode. The loop calls a small non-inlined mixing function.

| Variant | Time (ms), three runs |
|---|---|
| No metering | 307, 465, 463 |
| Fuel in a local register | 376, 458, 429 |
| Fuel through a stateful service on every iteration | 2,636, 2,588, 2,463 |

The register variant is within run-to-run noise. The service variant is 5 to 6 times slower than the register variant. This motivates [RFC-0004](../rfcs/RFC-0004-fuel-metering.md). It is a microbenchmark, not an interpreter measurement.

## Rules for hot paths

- The dispatch loop performs no heap allocation. A budgeted test wrapper enforces it with `@budget(max_heap_allocs: 0)`.
- Operand and frame stacks are allocated once per instance.
- Branch targets are resolved during validation; execution never scans for `end`.
- Tracing, metering and unmetered variants are separate compile-time instantiations. The unmetered variant exists only in `bench/`.

## Measurement protocol

[RFC-0016](../rfcs/RFC-0016-benchmarks.md) fixes workloads, warmup, sample counts and JSON output. Two rules apply everywhere: report the median with the interquartile range, and never compare results from different runner classes.
