# Build from source

There is no release yet, and no `hematome` command. You can build the packages, run the tests and compare the machine with the model.

## What you need

- [Blood](https://github.com/anomalyco/blood) 0.0.27, the version that `workspace.blood` pins
- A C compiler (on Linux, Clang 16 or later)
- Node.js 22 or later, for the repository gates
- Lean 4.37.0, only for the model

## Check and test

```sh
git clone https://github.com/AbdelStark/hematome
cd hematome
blood toolchain install 0.0.27
blood check
blood test
```

`blood test` includes the golden vectors. It repeats runs of the Lean model in the Blood machine and compares the traces.

## Run the conformance corpus

The corpus is made from the WebAssembly specification tests. It needs `wast2json` and `wasm-objdump` from WABT 1.0.42.

```sh
node parity/corpus.mjs
blood run parity -- conformance
```

[Conformance and parity](../../parity/README.md) explains which assertions run and which are skipped.

## Run the Lean model

```sh
cd spec
lake exe hematome-spec-tests
node gate/gate.mjs
```

The second command refuses a proof that uses `sorry`, an unexpected axiom or a weakened statement. See [the model's own guide](../../spec/README.md).

## Build this site

The demo is the Blood machine, compiled to WebAssembly. You need Clang 18 and `wasm-ld` 18, as [Contributing](../../CONTRIBUTING.md#run-the-gates) describes.

```sh
site/demo/build.sh
node site/build.mjs --serve
```
