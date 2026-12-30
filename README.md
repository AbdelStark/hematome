<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="branding/logo/lockup-dark.svg">
    <img src="branding/logo/lockup-light.svg" alt="hematome" height="64">
  </picture>
</h1>

A capability-safe, deterministic WebAssembly sandbox written in Blood, checked against an executable Lean 4 model.

hematome runs an untrusted WebAssembly module and controls everything that the module can observe or change. The guest reaches the host only through capabilities that a manifest grants, every run is bounded by fuel, and a recorded run replays offline with the same result.

> [!WARNING]
> The project is pre-alpha and cannot run a module yet. It is not a security boundary: do not use it to isolate hostile code. See [SECURITY.md](SECURITY.md).

- [SPEC.md](SPEC.md): the specification, its RFCs and the deviations from the [product requirements](PRD.md)
- [Website](https://abdelstark.github.io/hematome/): a demo in the browser, guides and the specification
- [IMPLEMENTATION.md](docs/roadmap/IMPLEMENTATION.md): the work items and their order
- [CONTRIBUTING.md](CONTRIBUTING.md): workflow, gates and core rules

## Can your agent escape?

There is no `hematome` command yet, but you can already attack the interpreter. Write a WebAssembly module, integers only, that exports `run` with at most one parameter. Then, with Node.js 22 or later:

```sh
node escapes/escape.mjs guest.wasm
```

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

## Repository layout

One Blood workspace (`workspace.blood`). Each Blood package is named `hematome.<directory>`.

| Directory | Contents |
|---|---|
| `spec/` | Lean 4 model and its proofs |
| `wasm/` | Binary decoder, validator, flat code |
| `vm/` | Interpreter, memory, tables, fuel, traps |
| `taint/` | Linear types for sensitive bytes, scanner, vault, audit sink |
| `cap/` | Capability services, manifest, policy, in-memory layers |
| `trace/` | Transcript codec, recorder, replayer, fault layers |
| `sandbox/` | Embedding facade; binds guest imports to capabilities |
| `host/` | Live adapters: directories, HTTP, wall clock |
| `cli/` | The `hematome` command |
| `web/` | Exports of `hematome.wasm` for the demo page |
| `bridge/` | Optional adapters for sibling libraries |
| `escapes/` | Adversarial modules, compile-refusal cases and the script that runs your own module |
| `parity/` | Conformance runner, module generator, trace comparison |
| `bench/` | Benchmark harness |
| `tools/` | Repository gates, run with Node.js |
| `docs/` | Specification, RFCs and roadmap |

`wasm`, `vm`, `taint`, `cap`, `trace` and `sandbox` are the core. Their manifests declare `caps: []` and no `ffi`, so they cannot reach the host by themselves. The dependency rules are in [01-architecture](docs/spec/01-architecture.md#package-graph).

## Build

The workspace pins Blood 0.0.27.

```sh
blood toolchain install 0.0.27
blood check
blood test
```

## License

[Apache License 2.0](LICENSE). [NOTICE](NOTICE) lists the third-party material.
