# hematome

hematome runs a WebAssembly module that you do not trust and controls what the module can observe or change. It is written in [Blood](https://github.com/anomalyco/blood), and an executable model in Lean 4 defines what it must do.

> [!WARNING]
> hematome is pre-alpha and is not a security boundary. Do not use it to isolate hostile code. [Status](status.md) lists what exists.

## The idea

A sandbox makes two promises. Before a run, it can tell you everything that the guest may touch. After the run, it can show you everything that the guest did touch. hematome is designed to keep both:

- **Fuel** bounds every run. Each instruction costs at least one unit, so no loop is free.
- **Capabilities** are the only way out. A guest reaches the host through imports, and an import works only if a manifest grants it. The drawing on the front page grants nothing. The page [Try to escape](https://abdelstark.github.io/hematome/escape.html) grants some, on files and hosts that exist only in memory.
- **Determinism** makes a run repeatable. The same module, inputs and limits stop at the same instruction on every machine.
- **A formal model** says what "correct" means. Theorems hold for the model, and traces connect the implementation to it.

## Where to go

| You want to | Read |
|---|---|
| Watch guests hit their limits | [The demo](demo.md) |
| Build it and run the tests | [Build from source](start.md) |
| Write a module that runs in it | [Write a guest](guest.md) |
| Say what a module may use | [The manifest](manifest.md) |
| Look up an option or an exit code | [The command](command.md) |
| Run guests in a Blood program | [Embed the sandbox](embedding.md) |
| Write a layer that handles secrets | [Secrets and uninspected data](secrets.md) |
| Repeat a run | [Record and replay](replay.md) |
| Understand fuel, traps and traces | [How a run works](how-a-run-works.md) |
| Know which claims are proven, and which are not | [What is proven](what-is-proven.md) |
| See what is missing | [Status](status.md) |
| Look up a rule | [Specification](../../docs/spec/00-overview.md) |
| Know why a decision was made | [Design records](../../docs/rfcs/RFC-0001-effect-boundary-and-packages.md) |
