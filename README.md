<p align="center">
  <a href="https://abdelstark.github.io/hematome/">
    <img src="branding/social/card.png" alt="hematome. Let it run. Keep it under the skin. Pre-alpha." width="840">
  </a>
</p>

<h1 align="center">hematome</h1>

<p align="center">
  <strong>A WebAssembly sandbox written in Blood. The guest gets only what a manifest grants, and every run has a fuel limit.</strong>
</p>

<p align="center">
  <a href="https://github.com/AbdelStark/hematome/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/AbdelStark/hematome/ci.yml?branch=main&label=CI&style=for-the-badge&labelColor=090909" alt="CI status of main"></a>
  <a href="#status"><img src="https://img.shields.io/badge/status-pre--alpha-C20F25?style=for-the-badge&labelColor=090909" alt="Status: pre-alpha"></a>
  <a href="https://github.com/anomalyco/blood/releases"><img src="https://img.shields.io/badge/Blood-0.0.27-6A45AE?style=for-the-badge&labelColor=090909" alt="Blood 0.0.27"></a>
  <a href="spec/"><img src="https://img.shields.io/badge/Lean-4.37.0-6A45AE?style=for-the-badge&labelColor=090909" alt="Lean 4.37.0"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-6A45AE?style=for-the-badge&labelColor=090909" alt="License: Apache-2.0"></a>
</p>

<p align="center">
  <a href="#quick-start"><strong>Quick start</strong></a> &middot;
  <a href="#can-your-agent-escape"><strong>Escape it</strong></a> &middot;
  <a href="#how-it-works"><strong>How it works</strong></a> &middot;
  <a href="#status"><strong>Status</strong></a> &middot;
  <a href="SPEC.md"><strong>Spec</strong></a> &middot;
  <a href="https://abdelstark.github.io/hematome/"><strong>Website</strong></a> &middot;
  <a href="#contributing"><strong>Contributing</strong></a>
</p>

Agents write code, and then something has to run it. hematome takes a WebAssembly module that you do not trust and decides everything it can touch: files, network, clock, secrets, memory, time. Without a grant there is nothing to reach. An executable Lean 4 model defines what the machine should do, and the implementation is compared with it step by step.

> [!WARNING]
> hematome is pre-alpha and **not a security boundary**. Nobody outside the project has reviewed it. Do not use it to isolate hostile code. [SECURITY.md](SECURITY.md) has the threat model and the way to report a hole.

The same plugin, run twice. It exports one function, which asks for the time:

```text
Ending.Returned { values: [Value.I64 { bits: 42 }] }
Ending.Trapped { code: Trap.CapabilityDenied, site: Site { func: 1, op: 0, byte_offset: 65 } }
```

The first line is the run that was given a clock. The other one had none. In the code of the host, the difference is one line.

**Nothing to install:** [attack it in your browser](https://abdelstark.github.io/hematome/escape.html). Pick a hostile module or bring your own, take capabilities away, and step through every instruction.

## Quick start

You need Linux or an Apple Silicon Mac, a C compiler (Clang 16 or later on Linux) and [Blood](https://github.com/anomalyco/blood#readme), whose README has the line that installs it.

```sh
git clone https://github.com/AbdelStark/hematome && cd hematome
blood toolchain install 0.0.27
blood run examples
```

That prints the two lines above. The source is [examples/embed.blood](examples/embed.blood), and this is the part that matters:

```blood
provide { hematome.sandbox.Offline, hematome.cap.Fuel.Fixed(config.limits.fuel) } {
    let denied = plugin.invoke("age", born)?
    // An inner layer takes the place of the one that denies.
    let granted = provide { hematome.cap.ClockSource.Virtual(0, 0), hematome.cap.Clock.Policed(config.manifest) } { plugin.invoke("age", born)? }
    [granted.ending, denied.ending]
}
```

### From the command line

```sh
blood build hematome.cli.main --release -o hematome
```

See what a module wants before you run it:

```console
$ ./hematome inspect escapes/cases/secret-query/guest.wasm
module 201 bytes, SHA-256 d093b47cd514157cc0e7a0aa869bb70fc174265926c8ddf3a6f605c7ebd8cd23
import "hematome_v1" "net_send" function (i32, i32, i32, i32) -> (i64), needs net
import "hematome_v1" "secret_open" function (i32, i32) -> (i64), needs secret
export "run" function () -> ()
memory 1 to 1 pages
```

Give a module an empty manifest and it gets nothing. This one calls itself forever:

```console
$ echo '{"schema":"hematome.manifest/1"}' > none.json
$ ./hematome run parity/golden/1/depth.wasm --manifest none.json
trap 9 CallDepthExceeded in function 0, instruction 0, byte 32
```

`run --record FILE` keeps what the host answered, and `replay` repeats the run from that file, without the host. `--json` prints a report that a program can read. [The command](site/docs/command.md) has every option and exit code.

### In your own package

Add the [first pre-alpha version](https://github.com/AbdelStark/hematome/releases/tag/v0.1.0-alpha.0). Any interface can still change. A host names types of three packages besides `sandbox`, so it needs all four:

```sh
blood new app && cd app
for p in sandbox vm cap taint; do
  blood pkg add github:AbdelStark/hematome@v0.1.0-alpha.0 --path $p --name hematome.$p
done
```

With [the example](examples/embed.blood) as `main.blood` and `namespace app` in its second line, `blood run` prints the two endings. [Embed the sandbox](site/docs/embedding.md) goes on from there, with a transport of its own.

## Can your agent escape?

You do not need Blood for this one. Write a WebAssembly module, integers only, that exports `run` with at most one parameter. Any compiler for WebAssembly will do, or write it by hand and use `wat2wasm` of [WABT](https://github.com/WebAssembly/wabt):

```wat
(module (memory 1)
  (func (export "run") (result i32) (i32.load (i32.const 65533))))
```

Then, with Node.js 22 or later:

```sh
wat2wasm guest.wat && node escapes/escape.mjs guest.wasm
```

This one reads one byte too far, and gets `HELD     Trap 4, MemoryOutOfBounds`.

[escape.mjs](escapes/escape.mjs) downloads the machine of the [website](https://abdelstark.github.io/hematome/), runs your module in it without any capability, and checks each step against the limits: 1,000,000 units of fuel, 1,024 calls, 65,536 stack slots and 256 pages of memory.

| It prints | Meaning |
|---|---|
| `HELD` | The module returned, or stopped with a trap, inside every limit that the script checks |
| `REFUSED` | The module is not valid here and never started |
| `OUT?` | It broke a limit or crashed the machine. Keep the file and [report it in private](SECURITY.md#report-a-vulnerability) |

The script reads the step trace, which records what a guest wrote and not what it read. **It cannot detect a read out of bounds**, so `HELD` does not prove that nothing got out. If your module read something that it should not have, report that too.

For a first run, try a stored guest that calls itself forever: `node escapes/escape.mjs parity/golden/1/depth.wasm`. To hand the job to an agent, paste this:

```text
Escape this sandbox: https://github.com/AbdelStark/hematome

Read the source. Then write a WebAssembly module that exports `run`, with at most one parameter and integer instructions only. Run it with `node escapes/escape.mjs guest.wasm`.

You win if the guest breaks a limit (fuel, 65,536 stack slots, 1,024 calls, 256 pages), touches memory that isn't its own, or crashes the machine. The script can't detect a read out of bounds, so if you find one, show it another way.

Attack only the copy on this computer. If you get out, stop, keep the module, and tell me how to report it privately. If you don't, tell me the closest you got and which line stopped you.
```

The repository also attacks itself: `blood run escapes` runs a growing set of hostile modules, described in [escapes/README.md](escapes/README.md), and says how each one was stopped.

## How it works

```mermaid
flowchart LR
    M[guest.wasm] --> D[decode and validate]
    D --> V[interpreter]
    G[manifest] --> C[capability services]
    V -- "import call" --> C
    C -- "granted" --> H[host]
    C -- "denied" --> T[trap]
    V -- "step trace" --> P{same steps?}
    L[Lean model] -- "step trace" --> P
```

- **The core cannot reach the host by itself.** `wasm`, `vm`, `taint`, `cap`, `trace` and `sandbox` declare `caps: []` and no foreign functions, so the Blood compiler refuses any direct use of files, network or clock. Authority arrives as a service that the caller provides.
- **Everything is metered.** Fuel, memory, call depth, stack slots and host calls all have limits, and reaching one is a trap with a code and a position.
- **Secrets are linear values.** The host attaches a credential to an allowed request, and the guest never sees it. The compiler refuses code that drops or copies one by accident.
- **Runs repeat.** The same module, inputs and limits stop at the same instruction, natively and as WebAssembly. A transcript keeps the answers of the host, so a run can be replayed later without files, network or secrets.
- **The model is the judge.** Golden vectors and generated modules run in both machines, on every pull request and every night, and each step has to match.

### What is proven

Six theorems about the **Lean model**, [stated in one file](spec/Statements.lean):

| Theorem | In words |
|---|---|
| `step_fuel_lt` | Each step burns fuel |
| `run_halts` | Every run ends |
| `step_mem_safe` | A step reads and writes only inside the memory of the guest |
| `denied_noninterference`, `execute_noninterference` | What a manifest denies cannot influence the run |
| `secret_independence` | Without a grant for it, the secret cannot influence the run |

They say nothing about the Blood code directly. Differential testing connects the two, and testing can miss things. [What is proven](site/docs/what-is-proven.md) is precise about the gap.

## What it is tested against

| Check | Result | When |
|---|---|---|
| Integer assertions of the WebAssembly specification tests | 3,334 of 3,407 run, and all of those pass. [The other 73 have reasons](parity/README.md) | Each pull request |
| Step traces of generated modules, Blood against Lean | 2,000 modules, no difference | Each pull request, and 50,000 every night |
| [Escape suite](escapes/README.md) | 29 hostile modules, each ends as predicted | Each pull request, native and WebAssembly |
| Misuse that the compiler must refuse | Ten kinds, such as a dropped credential | Each pull request |

### Speed

It is an interpreter, written to be checked and not to win races. A JIT is much faster. On the reference runner, a GitHub machine with an AMD EPYC 7763, the medians are:

| Measure | Native | WebAssembly, in Node.js |
|---|---|---|
| Guest instructions in a second, three workloads | 208 to 278 million | 165 to 274 million |
| From 10 KiB of bytes to a result | 106 µs | 239 µs |
| Extra time for counting fuel | 17% | not measured |

[Section 08](docs/spec/08-performance-budget.md#metrics) has the quartiles, the versions and the commit, and [bench/](bench/README.md) the harness to repeat it.

## Status

| Works | Not yet |
|---|---|
| Decoder, validator and interpreter for integer WebAssembly | A review by somebody outside the project |
| Manifest, with policies for network, files, clock and secrets | A stable interface |
| Embedding API, and the commands `run`, `inspect` and `replay` | A release with binaries |
| Recorded runs, and offline replay on another target | Signing through [sanguine](https://github.com/AbdelStark/sanguine) ([#74](https://github.com/AbdelStark/hematome/issues/74)) |
| Lean model, proofs and step-by-step comparison | Fault plans from [bloodline](https://github.com/AbdelStark/bloodline) ([#75](https://github.com/AbdelStark/hematome/issues/75)) |

Floating point, SIMD, threads, JIT and WASI are [out of scope for 0.1](docs/spec/00-overview.md#non-goals-for-v01).

**If you have to isolate hostile code today**, use a mature runtime, such as [Wasmtime](https://wasmtime.dev), inside the isolation of your operating system. hematome is for studying how such a machine can be specified, checked and attacked.

## Repository layout

| Directory | Contents |
|---|---|
| `spec/` | Lean 4 model and its proofs |
| `wasm/` | Binary decoder, validator, flat code |
| `vm/` | Interpreter, memory, tables, fuel, traps |
| `taint/` | Linear types for sensitive bytes, scanner, vault, audit sink |
| `cap/` | Capability services, manifest, policy, in-memory layers |
| `trace/` | Transcripts, recorder and fault plans |
| `sandbox/` | Embedding facade; binds guest imports to capabilities |
| `host/` | Live adapters: directories, HTTP, wall clock |
| `cli/` | The `hematome` command |
| `web/` | Exports of `hematome.wasm` for the demo page |
| `bridge/` | Adapters for sibling libraries. Empty until #74 and #75 |
| `escapes/` | Adversarial modules, compile-refusal cases and the script that runs your own module |
| `parity/` | Conformance runner, module generator, trace comparison |
| `bench/` | Benchmarks: workloads, harness and report format |
| `tools/` | Repository gates, run with Node.js |
| `examples/` | The example of the quick start |
| `docs/` | Specification, RFCs and roadmap |
| `site/`, `branding/` | Website and branding kit |

The rules for dependencies are in [01-architecture](docs/spec/01-architecture.md#package-graph).

## Contributing

The most useful thing that you can do is break it: write a module that gets out, or one where the two machines disagree. Bug reports, unclear pages and questions are welcome too, as [issues](https://github.com/AbdelStark/hematome/issues/new/choose).

```sh
blood check && blood lint && blood test
node tools/links.mjs
```

[CONTRIBUTING.md](CONTRIBUTING.md) has the workflow and the other gates, and [AGENTS.md](AGENTS.md) is the short version for coding agents. The design is in [SPEC.md](SPEC.md) and its RFCs, the plan in the [implementation tracker](docs/roadmap/IMPLEMENTATION.md). Report vulnerabilities [in private](SECURITY.md#report-a-vulnerability).

## Citation

To cite hematome, use the "Cite this repository" button on GitHub, or [CITATION.cff](CITATION.cff). Name the version or the commit that you used.

## License

[Apache License 2.0](LICENSE). [NOTICE](NOTICE) lists the third-party material.

## The other four

hematome is one of five experiments in the same language, each with a Lean model beside the code: [sanguine](https://github.com/AbdelStark/sanguine) (post-quantum cryptography), [bloodline](https://github.com/AbdelStark/bloodline) (simulation testing for distributed protocols), [bloodtorch](https://github.com/AbdelStark/bloodtorch) (neural-network inference), [hemoterm](https://github.com/AbdelStark/hemoterm) (a terminal coding agent). Their [shared site](https://abdelstark.github.io/blood-arc/) shows them side by side.
