# Benchmarks

Measures hematome with fixed guests. [RFC-0016](../docs/rfcs/RFC-0016-benchmarks.md) has the design.

```sh
blood run bench --release > bench.json     # about a minute
node bench/schema.mjs bench.json           # checks the report against schema.json
```

`node bench/wasm/run.mjs` prints a report of the same format for `hematome.wasm` in Node.js. It uses the file in the root of the repository, so [build it](../CONTRIBUTING.md) first, and set `BLOOD_CC` to the Clang that built it. The report has the version of Node.js, whose engine compiles the module. The browser is not measured.

The report has the commit, the versions of the tools, the processor and the size of the memory. It has no name of the machine or of its user. `BENCH_RUNNER` sets the class of the runner, which is `local` without it. Two reports can only be compared if the class and the processor are equal.

If a workload gives a wrong result, also in the warmup, the harness says so, prints no report and exits with 1.

## Comparison

```sh
node bench/compare.mjs bench/results/native.json bench.json
```

This names each metric whose median moved by more than 10% if the quartiles do not overlap either. It compares only reports with the same target, runner class and processor, and else says "not comparable". CI does this on each pull request and shows changes as warnings. They never fail a job: a new layout of the same code can be enough for one.

`results/` has the baselines, which [section 08](../docs/spec/08-performance-budget.md#metrics) and the front page show. To replace them, take the artifact `bench` of a CI run on `main` with the same processor, and change section 08 and the changelog in the same pull request.

## Metrics

| Metric | Unit | What is measured |
|---|---|---|
| `instructions_per_second` | 1/s | Completed steps in a second of `Program.invoke`, which also creates the instance and hashes its memory. In WebAssembly, of `hm_step`, which hashes the memory and records the host calls |
| `metering_overhead` | percent | How much longer the machine takes for `loop` than the same machine without charges for fuel, in pairs of runs |
| `cold_start` | ns | From the bytes of `tiny` to its result: `load` and `invoke`, or `hm_open` and `hm_step` |
| `memory_per_instance` | bytes | Peak memory of a process that holds 100 instances of `tiny`, less that of a process that holds none, divided by 100 |
| `transcript_per_1000_calls` | bytes | Size of the transcript of `calls`, for 1,000 host calls. It is the same in each run, so there is one sample |
| `module_gzip` | bytes | Size of `hematome.wasm` after `gzip -9 -n`. Only in the report for WebAssembly |

`metering_overhead` and `memory_per_instance` are only in the native report. `hematome.wasm` has no machine without charges, and the memory of a WebAssembly instance only grows.

`metering_overhead` is only right if the compiler treats both loops alike. A helper of the loop in `vm` therefore needs `@inline(always)`: with the hint `@inline`, Clang inlined it in `unmetered`, which has one caller, and not in `vm`. To check this, compare the machine with an identical copy: leave out all replacements in `unmetered.mjs`, write the package again, and remove the check of the fuel in `time_unmetered`. The result should be about 0. It was −3.7% on an Apple M4 Max with Clang 23, so a change of a few points says nothing.

Each result has the median and the quartiles of its samples. A noisy machine gives wide quartiles, so close other programs first.

The machine without charges is `unmetered/`, a copy of `vm/` that `unmetered.mjs` writes. Only this package may use it, and a gate checks that. After a change of `vm/`, write it again with `node bench/unmetered.mjs`. A test fails if you forget.

## Workloads

| Id | Guest | Full size | Reduced size |
|---|---|---|---|
| `fib` | Recursive Fibonacci | 27 | 10 |
| `sieve` | Counts the primes below a number, with one byte for each number | 1,048,576 | 1,000 |
| `loop` | Mixes integers in a loop, without calls or memory | 10,000,000 | 1,000 |
| `tiny` | Returns a constant. The module has 10 KiB of other functions, for the cold start | none | none |
| `calls` | Reads the clock and 64 bytes of a file in each round | 1,000 | 5 |

Every workload has a fixed budget of fuel and a known result, so a broken interpreter cannot look fast. `blood test bench` runs both sizes and compares:

- The result of the full size with that of the WebAssembly engine of Node.js. For all but `loop`, `workloads.mjs` also has the value from arithmetic.
- The result, the steps and the remaining fuel of the reduced size with those of the Lean model.

## Files

| File | Contents |
|---|---|
| `workloads/ID.wat`, `workloads/ID.wasm` | Source and module. `workloads.mjs` generates the source of `tiny` |
| `workloads/manifest.json` | The [manifest](../docs/rfcs/RFC-0006-capability-manifest-and-policy.md) of all workloads |
| `schema.json` | The format of a report, as a JSON Schema |
| `results/native.json`, `results/wasm32.json` | The baselines |
| `workloads.json` | Arguments, fuel and expected results. Written by `workloads.mjs` |

After a change of a workload, write the modules and the results again:

```sh
node bench/workloads.mjs     # needs lake, and wat2wasm from WABT 1.0.42
```

Never edit `workloads.json` by hand. CI writes it again and fails if the result differs.
