# 08. Performance Budget

## Position

hematome is an interpreter chosen for clarity and checkability. It will be much slower than a JIT. The budget protects two properties: the demo stays responsive, and overheads stay explainable.

## Metrics

| ID | Metric | Unit | Target status |
|---|---|---|---|
| P1 | Cold start: load, link and instantiate a 10 KiB module | microseconds, median and IQR | Provisional: 1,000 or less, native |
| P2 | Metered throughput, integer loop workload | instructions per second | Provisional: 100 million native, 20 million in browser |
| P3 | Metering overhead against the unmetered loop | percent | Provisional: 15 or less |
| P4 | Peak host memory per instance, excluding guest pages | bytes | Provisional: 2 MiB or less |
| P5 | Transcript size per 1,000 host calls, 64-byte replies | bytes | Derived from the format: at most 160,000 |
| P6 | `hematome.wasm`, gzip level 9 | bytes | Hard limit: 63,324, 110% of the baseline of 57,568 |

"Provisional" means the number is a design target that nobody has measured. The first complete benchmark run on the reference runner replaces it with a measured baseline, and the change is recorded in the changelog. P1 to P4 remain warnings.

P6 is a gate on every change: `node tools/wasm-size.mjs hematome.wasm` fails above the limit. The baseline is the size that the `wasm-build` job measured on 2026-12-30, with Clang 18 on Linux. At that time the module had only the exports that probe the toolchain, and not the interpreter. The change that adds the session exports of [RFC-0013](../rfcs/RFC-0013-browser-build-and-demo.md#exports) therefore sets a new baseline, here and in the script. The design target for the complete module stays 512 KiB. Any other change that exceeds the limit has to give its reason in the changelog when it raises the baseline.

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
