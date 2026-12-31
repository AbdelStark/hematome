# Contributing

## Workflow

1. Pick an open issue. It names the specification section or RFC that it implements. If the change is not in the specification, open an issue first.
2. Work on a branch and open one pull request for that issue. Name the issue in the description with `Closes #n`.
3. Describe the problem, the solution, how you validated it, and any caveats.
4. All gates must pass. Do not skip a test or loosen a gate to get there.

User-visible changes add a line to the Unreleased section of [CHANGELOG.md](CHANGELOG.md). Report vulnerabilities as described in [SECURITY.md](SECURITY.md), not in a pull request. The [code of conduct](CODE_OF_CONDUCT.md) applies everywhere in the project.

## Changes to machine behavior

The Lean model in `spec/` is the reference, and the Blood implementation follows it. A change to what the machine does takes two pull requests:

1. First, a maintainer tags the last commit with the old model as `spec-vN`, for example `spec-v1`. The spec change then updates the model, the proofs and `spec/VERSION`, and writes the golden vectors of the new version with [`node parity/golden.mjs`](parity/README.md#golden-vectors).
   Until step 2, the `parity` gate builds the model from that tag, and fails without it.
2. The implementation change moves the pinned version in `vm/spec_version.blood` and makes parity pass.

One pull request never changes both `spec/` or `parity/golden/` and a core package. CI computes this from the changed paths, there is no override, and a file moved out of `spec/` counts as a change to it. Check a branch with `node tools/spec-lock.mjs origin/main`. [RFC-0012](docs/rfcs/RFC-0012-differential-parity-and-spec-lock.md#spec-lock) gives the reasons.

## Run the gates

CI runs the `blood` commands on Linux x86-64 and macOS arm64, and the others on Linux. They need Blood 0.0.27, a C compiler (Clang 16 or later on Linux) and Node.js 22 or later.

```sh
blood check
blood lint
blood test
blood run examples
blood run escapes
node tools/core-purity.mjs
node tools/links.mjs
node --test 'tools/*.test.mjs'
node --test escapes/refusals.test.mjs escapes/coverage.test.mjs
```

The last command checks that the compiler refuses misuse of the API, and that a case or a golden vector ends with each trap code. [escapes/README.md](escapes/README.md) explains it and the escape cases that `blood run escapes` runs.

The proof gates need Lean 4.37.0, which `elan` installs from `spec/lean-toolchain`. [spec/README.md](spec/README.md) explains them:

```sh
(cd spec && lake exe hematome-spec-tests)
node spec/gate/gate.mjs
node --test 'spec/gate/*.test.mjs'
```

The conformance corpus needs `wast2json` and `wasm-objdump` from WABT 1.0.42. [parity/README.md](parity/README.md) explains it:

```sh
node parity/corpus.mjs
node --test parity/corpus.test.mjs
```

The parity gate runs the machine and the Lean model on the golden vectors and on 2,000 generated modules. It takes one to two minutes:

```sh
tools/pinned-model.sh
blood run --release parity -- golden
blood run --release parity -- fuzz --coverage
```

### Reproduce a failing seed

The gate prints the seed of each difference, and the nightly run compares 50,000 modules with new seeds. To see one again, use the commit of the run and its seed:

```sh
tools/pinned-model.sh
blood run --release parity -- fuzz --seed SEED --count 1
```

This prints the first record that differs, writes the module to `.cache/parity/SEED.wasm`, and writes a version with few instructions to `SEED.min.wasm`. The traces of both sides are next to them, in `.model` and `.machine` files. The failed run has the same files in its artifact `parity`. If the machine crashed, there is no report for its seed, which is the name of the `.wasm` file that the log does not mention.

[parity/README.md](parity/README.md#generated-modules) describes the modes and the report. A fix comes with a unit test or a [golden vector](parity/README.md#golden-vectors) for the case, because a later change of the generator gives the seed another module.

The Wasm build needs a Clang with the `wasm32` backend and a `wasm-ld` of the same major version, LLVM 18 or later. Apple Clang has no such backend. On macOS:

```sh
brew install llvm lld
export BLOOD_CC="$(brew --prefix llvm)/bin/clang"
export BLOOD_WASM_LD="$(brew --prefix lld)/bin/wasm-ld"
```

On Ubuntu 24.04, install `clang-18` and `lld-18`, and set the variables to `/usr/bin/clang-18` and `/usr/bin/wasm-ld-18`. Then build and check the module:

```sh
blood build hematome.web --target wasm32-unknown-unknown --emit cdylib --release -o hematome.wasm
node tools/wasm-imports.mjs hematome.wasm
node tools/wasm-size.mjs hematome.wasm
node web/test.mjs
node --test 'site/*.test.mjs'
BROWSER=chrome node --test site/browser/browser.test.mjs      # see site/README.md
node --test site/docs/examples.test.mjs                      # needs wat2wasm of WABT 1.0.42
```

With the same variables and the converted corpus, `node parity/wasm/run.mjs` compares the machine as WebAssembly with native code. [parity/README.md](parity/README.md#webassembly) explains it. `node escapes/wasm.mjs` does the same for the escape cases. `node escapes/replay.mjs` records the escape cases, the example and runs with planned faults on both targets, and replays the transcripts of each target on the other.

CI downloads the compilers with `tools/fetch.sh`, which refuses an archive that does not match `tools/downloads.sha256`.

## Deployment

Each commit on `main` publishes the website, if all jobs of `ci.yml` pass. Nobody starts it by hand, and a pull request never publishes. The job `deploy` needs every other job except `spec-lock`, which only compares pull requests. A new job has to be added to its list, and `tools/ci.test.mjs` fails if you forget.

The published `hematome.wasm` is the file that the job `wasm-build` tested. The footer of the website shows its SHA-256, and `deploy` fails if the published file has another one. To check it yourself:

```sh
curl -s https://abdelstark.github.io/hematome/hematome.wasm | shasum -a 256
```

To take back a bad deployment, revert the commit on `main` with a pull request.

## Release

1. With a pull request, move the entries of `CHANGELOG.md` from "Unreleased" to a section for the version. [Section 09](docs/spec/09-release-and-versioning.md#milestones) has the versions.
2. Wait until `ci.yml` has passed on `main` for the merged commit.
3. Push a signed tag on that commit: `git tag -s v0.1.0 -m v0.1.0 && git push origin v0.1.0`.
4. `release.yml` makes a draft with an archive for Linux x86-64, Linux arm64 and macOS arm64, `hematome.wasm` and `SHA256SUMS`. It fails if `ci.yml` has not passed on `main` for the commit. A tag with a hyphen, such as `v0.1.0-alpha.1`, makes a pre-release.
5. Finish the [checklist](.github/release-checklist.md) in the draft, replace it with the section of the changelog, and publish.

Nobody sees the draft before that, except those with write access. If something is wrong, delete the draft and the tag, and start again at step 1. Do not move a tag after its release is published.

`tools/archive.sh 0.0.0 out` builds the archive for your own platform and tests it. The command needs macOS 15 or later, or a Linux with glibc 2.34 or later, such as Ubuntu 22.04. It runs on any x86-64 or arm64 processor.

## Core rules

`wasm`, `vm`, `taint`, `cap`, `trace` and `sandbox` are the core. They run the same way everywhere and cannot reach the host by themselves. [RFC-0001](docs/rfcs/RFC-0001-effect-boundary-and-packages.md#the-hole-that-caps-leaves) gives the reasons. In these packages:

- The manifest has `caps: []` and no `ffi`.
- Code outside `*_tests.blood` does not name `std.sys`, `std.os`, `std.ffi`, `std.perf` or `std.Unsafe`, does not declare foreign functions, and does not use `f16`, `f32` or `f64`.

The interpreter loop in `vm/machine.blood` is the hot path. [Section 08](docs/spec/08-performance-budget.md#rules-for-hot-paths) has the rules for it:

- It performs no heap allocation. `vm/budget_tests.blood` runs a workload under `@budget(max_heap_allocs: 0)`, which traps at the first one. In Blood, `.clone()` and the accessors that return owned values, such as `Vec.get`, allocate. An instruction that the workload does not reach needs to be added to it.
- `memory.grow` is the exception, because new pages have to come from somewhere. The guest pays for them.
- `bench/unmetered/` is a copy without charges for fuel. After a change of `vm/`, write it again with `node bench/unmetered.mjs`.
- Work for tracing goes into the `Tracer` implementation of `vm/trace.blood`, not into the loop.

Three names open a deliberate hole, and the gate limits their use in every package, tests included:

| Name | Only used in |
|---|---|
| `Vault.attach` | `host` |
| `Tainted.peek_uninspected` | `cap` |
| `hematome.unmetered`, the machine without fuel | `bench` |

## License

Contributions are accepted under the [Apache License 2.0](LICENSE), the license of the project.
