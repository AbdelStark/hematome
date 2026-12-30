# RFC-0016: Benchmarks

- Status: Accepted
- Authors: AbdelStark
- Created: 2026-12-30
- Target milestone: M5

## Summary

`bench/` runs fixed guest workloads on native and Wasm targets and writes one versioned JSON file per run. Size and schema are hard gates. Speed changes produce warnings.

## Motivation

FR9 requires "versioned JSON with fixed guest workloads, fuel budgets, and warmup counts". PRD section 6 warns about noisy shared runners and asks for median, interquartile range and runner metadata.

## Goals

- Another person can rerun a benchmark and know whether the results are comparable.
- A reader can see how each number was obtained.
- Noise cannot block a merge.

## Non-Goals

- Comparison with other Wasm engines. A fair one needs a separate protocol.
- Continuous profiling.

## Proposed Design

### Workloads

| Id | Guest | Fuel | Used for |
|---|---|---|---|
| `fib` | Recursive Fibonacci of 27 | 100,000,000 | Calls (P2) |
| `sieve` | Prime sieve over 1 MiB | 100,000,000 | Memory access (P2) |
| `loop` | Integer mixing loop, 10 million iterations | 200,000,000 | Dispatch (P2, P3) |
| `tiny` | Returns a constant | 100 | Cold start (P1) |
| `calls` | 1,000 `clock_now` and 1,000 `fs_read` calls of 64 bytes | 1,000,000 | Transcript size (P5) |

Sources and built modules are committed. Each workload checks its result, so a broken interpreter cannot look fast.

### Procedure

- 5 warmup runs, then 30 measured runs in one process. Cold start uses 100 warmup and 1,000 measured iterations.
- Time comes from `std.perf.now_ns()` on native and `performance.now()` around exports in Node.js. The browser is not benchmarked in CI.
- Overhead (P3) alternates metered and unmetered runs, and reports the median of paired ratios.
- Memory (P4) is the peak resident size of a process that holds 100 instances minus that of a process that holds none, divided by 100, with guest pages subtracted.
- Size (P6) is the length of `gzip -9 -n hematome.wasm`.

The unmetered loop is built only in `bench/` and cannot be selected through the public API. It is the package `hematome.unmetered`, a copy of `vm` that `bench/unmetered.mjs` writes by removing the charges. CI fails if the copy is out of date, or if a package other than `bench` names it.

| Metric in the report | Unit | Metric of section 08 |
|---|---|---|
| `cold_start` | ns | P1 |
| `instructions_per_second` | 1/s | P2 |
| `metering_overhead` | percent | P3 |
| `memory_per_instance` | bytes | P4, with `tiny`, which has no guest pages |
| `transcript_per_1000_calls` | bytes | P5 |
| `module_gzip` | bytes | P6, only for `wasm32` |

`bench/wasm/run.mjs` measures the exports of the module that is published. A report for `wasm32` has the version of Node.js in `toolchain`, and neither P3 nor P4.

### JSON

```json
{
  "schema": "hematome.bench/1",
  "commit": "<40 hex>",
  "created": "2026-12-30T00:00:00Z",
  "toolchain": {"blood": "0.0.27", "clang": "18.1.3"},
  "runner": {"class": "github-ubuntu-24.04-x64", "cpu": "<model>", "cores": 4, "memory_bytes": 0},
  "target": "native",
  "results": [
    {"id": "loop", "metric": "instructions_per_second", "unit": "1/s", "warmup": 5, "samples": 30,
     "median": 0, "q1": 0, "q3": 0, "fuel": 200000000}
  ]
}
```

A JSON Schema file in `bench/` defines the format. Snapshots for releases are committed under `bench/results/`; other runs are CI artifacts.

### Comparison

A change is reported when runner class and CPU model are equal, the median moved by more than 10%, and the interquartile ranges do not overlap. The report is a CI warning with both numbers. If the hardware differs, the tool says "not comparable" and prints no percentage. `bench/compare.mjs` is the tool. GitHub gives its hosted runners different processors, so CI often compares nothing.

### Failure modes

| Failure | Response |
|---|---|
| Workload returns a wrong result | The run fails and no JSON is written |
| Output does not match the schema | CI fails |
| `hematome.wasm` above its limit | CI fails; raising the limit is a reviewed change to [08-performance-budget](../spec/08-performance-budget.md) |

## Alternatives Considered

- **A switch for metering in `vm`.** Shorter than a copy. Rejected because the core would then contain a loop that nothing stops.
- **`blood bench`.** It is the built-in harness. Rejected as the reporter: it has no Wasm mode or matching JSON, and it refuses benchmarks that declare services, which host-call workloads need. Contributors may still use it for local work on kernels.
- **Dedicated hardware.** Stable numbers. Rejected for v0.1 because of cost and maintenance.
- **Instruction counts as the metric.** Less noise. Rejected as the main metric because the counters are not available on hosted runners.

## Drawbacks

- Real slowdowns below 10% go unnoticed in CI.
- Hosted runners change hardware, which breaks series.

## Migration / Rollout

The size check starts with the first Wasm build in M2. The harness lands in M5. The baselines in section 08 are from its first run on the reference runner.

## Testing Strategy

- Schema validation of real and deliberately malformed output.
- Comparison logic on synthetic data: overlap, shift, different CPU.
- Results of each workload are equal to those of the Lean model for a reduced size.
- Two consecutive runs on one machine report no change.

## Open Questions

None.

## References

- PRD FR9; section 6, noisy runners
- [08-performance-budget](../spec/08-performance-budget.md)
