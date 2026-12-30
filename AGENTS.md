# AGENTS.md

For coding agents, and for people in a hurry. [CONTRIBUTING.md](CONTRIBUTING.md) is the long version and wins if the two differ.

## What this is

A WebAssembly sandbox in Blood. A guest reaches the host only through capabilities that a manifest grants, and an executable Lean 4 model decides what "correct" means. It is pre-alpha and not a security boundary. Do not write anything that says or implies otherwise.

## Which source wins

The Lean model in `spec/` over the specification in `docs/spec/` and `docs/rfcs/`, the specification over the code, the code over the README. If two of them disagree, say so in the pull request.

## Commands

Blood 0.0.27, a C compiler (Clang 16 or later on Linux) and Node.js 22 or later:

```sh
blood toolchain install 0.0.27
blood check
blood lint
blood test
blood test vm -k fuel                       # one package, tests whose name contains the text
node tools/core-purity.mjs
node tools/links.mjs                        # relative links and anchors
node --test 'tools/*.test.mjs'
node tools/spec-lock.mjs origin/main
```

Lean 4.37.0, only for `spec/`: `(cd spec && lake exe hematome-spec-tests)` and `node spec/gate/gate.mjs`.

## Hard rules

1. One pull request never changes both the reference (`spec/`, `parity/golden/`) and a core package. The gate has no override.
2. The core (`wasm`, `vm`, `taint`, `cap`, `trace`, `sandbox`) keeps `caps: []`, no `ffi`, no floats and no `std.sys`.
3. The interpreter loop in `vm/machine.blood` does not allocate. `.clone()` and `Vec.get` do.
4. Never skip a test, loosen a gate or edit a golden file by hand to get a green run.
5. No `sorry`, and no new axioms.
6. A theorem is about the model. Never write that the implementation is proven.
7. Put no secret, real host name or personal data in a fixture, a manifest or a log.

If you find a way out of the sandbox, stop and follow [SECURITY.md](SECURITY.md). Do not put it in an issue or a pull request.

## A pull request

One issue, one branch. Problem, solution, the commands that you ran with their results, caveats. A line in [CHANGELOG.md](CHANGELOG.md) if a user would notice.

## Style

Short sentences, plain words, no dashes as punctuation. The name is always lowercase. Numbers carry their conditions, and no speed is claimed until it is measured. [branding/README.md](branding/README.md) has the rest.
