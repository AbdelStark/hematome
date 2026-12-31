# Changelog

Notable changes, newest first. Versions follow the rules in [09-release-and-versioning](docs/spec/09-release-and-versioning.md).

## Unreleased

### Added

- Recorded runs: `hematome run --record` writes a transcript of the host calls, `hematome replay` runs the module again from it without any host service, and `hematome inspect` shows what is in it. `--json` works with all three commands
- The same in a program: `Program.invoke_recorded` and `hematome.sandbox.replay`
- Runs and replays in slices: `Program.start`, `Run.step`, `start_replay` and `Replaying.step`
- Fault layers for tests: `hematome.trace.NetTransport.Faulted` and `FsStore.Faulted`, with a plan from a seed
- [Try to escape](https://abdelstark.github.io/hematome/escape.html): the escape suite in the browser, with switches for capabilities, a seed, a link for each run, an inspector for its host calls and steps, and a choice for your own module, which stays in the page
- `hematome.wasm` runs and replays modules in sessions, with a host in memory. The exports are internal to the demo page
- Guides for writing a guest, the manifest, the command, embedding, secrets and replay, with examples that a test runs
- Benchmarks with five fixed guests, for the native build and for `hematome.wasm`, and `node bench/compare.mjs` to compare two reports
- The front page shows the result of the proof gate for its commit, and figures from the benchmark baselines
- A version tag makes a draft release with the command for Linux x86-64, Linux arm64 and macOS arm64, `hematome.wasm` and `SHA256SUMS`

### Changed

- Measured baselines replace the provisional targets in section 08 of the specification. The target for the metering overhead is 20% in place of 15%, and the section has the reason
- The interpreter always inlines its loads, stores and arithmetic. The workload `loop` ran 17% more instructions per second on an Apple M4 Max with Clang 23
- Errors of the command name the import, the grant, the types of the parameters or the option that is missing, in place of a number. `escapes/escape.mjs` says why it refuses a module
- `hematome run --help` and `-h` print the usage
- `hematome.wasm` has the complete interpreter. The baseline for its size is 266,329 bytes after gzip

### Fixed

- The memory and the time of a host call no longer grow far beyond what the guest pays for a long path, URL or name
- With a `secret` section, a compressed reply is the error `IO`, and the scanner reads the escapes of JSON
- The challenge script and the attack page pass an `i32` argument to the guest with 32 bits. A larger number kept its upper half
- The benchmark of the metering overhead also measured a difference in inlining. Its first baseline of 30% was wrong, and the new one is 17%

## 0.1.0-alpha.0 (2026-12-30)

The first version that a Blood package can depend on.

### Added

- Apache License 2.0
- Website with a landing page, a demo in the browser and guides, published from `main`
- `escapes/escape.mjs` runs your own module in the machine of the website and checks its trace against the limits
- Specification corpus, RFCs 0001 to 0016 and the implementation tracker
- Blood workspace with the package graph of section 01
- Lean project for the reference model, with gates for forbidden words, warnings, axioms and weakened theorems
- Reference model in Lean: decoder, validator, machine, capability policy, and the executable `hematome-spec` that checks and runs modules and writes step traces
- Proofs for the model: fuel decreases with each step, every run ends, memory accesses stay in bounds, and denied resources cannot influence a run
- Gates for core purity, documentation links and the spec lock
- Decoder and validator for the integer profile of WebAssembly 1.0, and the metered interpreter with step traces
- Parity suite: the conformance corpus in the machine and in the model, golden vectors, generated modules that are compared with the model on each pull request and every night, and the same results from native code and WebAssembly
- Capabilities for the network, files, the clock and secrets, with a manifest, policies, taint types and a scanner for leaks
- The format of transcripts, with a codec in `hematome.trace`
- `hematome.sandbox` to load and run a module in a Blood program, and the commands `hematome run` and `hematome inspect`
- Escape suite: 29 modules that attack the sandbox and ten kinds of misuse that the compiler must refuse, on each pull request
- `hematome.wasm` build for `wasm32-unknown-unknown`, with a gate for an empty import section and one for its size. The baseline is 57,568 bytes after gzip, for a module without the interpreter
- CI on Linux x86-64 and macOS arm64 with a verified compiler archive
