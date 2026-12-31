# Build from source

To embed the sandbox in your own package, add the pre-alpha version. Any interface can still change. A host names types of all four packages:

```sh
for p in sandbox vm cap taint; do
  blood pkg add github:AbdelStark/hematome@v0.1.0-alpha.0 --path $p --name hematome.$p
done
```

From a clone, you can run a module, build the packages, run the tests and compare the machine with the model.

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

## Run a module

A manifest says what the module may use. This one grants nothing:

```sh
echo '{"schema":"hematome.manifest/1"}' > none.json
blood run hematome.cli.main -- run parity/golden/1/depth.wasm --manifest none.json
```

The module calls itself forever, so the run ends with `trap 9 CallDepthExceeded in function 0, instruction 0, byte 32`. To see the imports of a module and the grants that they need, without running it:

```sh
blood run hematome.cli.main -- inspect parity/golden/1/host.wasm
```

[The command](command.md) has all options, [Write a guest](guest.md) is a tutorial, and [The manifest](manifest.md) has an example for each capability.

To embed the sandbox in a Blood program, read [Embed the sandbox](embedding.md), or start from [the example](../../examples/embed.blood), which `blood run examples` runs.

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

The demo is the Blood machine, compiled to WebAssembly. You need Clang and a `wasm-ld` of the same major version, 18 or later, as [Contributing](../../CONTRIBUTING.md#run-the-gates) describes.

```sh
site/demo/build.sh
blood build hematome.web --target wasm32-unknown-unknown --emit cdylib --release -o hematome.wasm
node site/build.mjs --serve
```
