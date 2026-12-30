# Benchmarks

The guests that hematome is measured with. [RFC-0016](../docs/rfcs/RFC-0016-benchmarks.md) has the design. There is no harness yet, so there are no numbers.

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
| `workloads.json` | Arguments, fuel and expected results. Written by `workloads.mjs` |

After a change of a workload, write the modules and the results again:

```sh
node bench/workloads.mjs     # needs lake, and wat2wasm from WABT 1.0.42
```

Never edit `workloads.json` by hand. CI writes it again and fails if the result differs.
