# The demo

[The front page](https://abdelstark.github.io/hematome/#escape) runs guests in hematome, and hematome in your browser. This page says what you see and what it does not show.

> [!WARNING]
> hematome is not a security boundary. The guests in the demo are test modules from the repository. Do not take the demo as evidence that hostile code is safe to run.

## What runs

`site/demo/site.blood` is a small shim around the packages `wasm` and `vm`. It is compiled to `hematome-site.wasm`, which has no imports, so the module can compute and cannot act. The page starts it in a Web Worker, with a new instance for each run. Your browser does not execute the guest: it executes hematome, and hematome interprets the guest.

The guests are the modules of the [golden vectors](../../parity/README.md#golden-vectors).

| Attempt | Vector | Ending |
|---|---|---|
| Outlast the budget | `fuel` | Trap 8 |
| Reach past the end of memory | `memory-end` | Trap 4 |
| Grow beyond the page limit | `grow-limit` | Trap 11 |
| Call yourself forever | `depth` | Trap 9 |
| Fill the value stack | `slots` | Trap 10 |
| Call a function as another type | `table-type` | Trap 7 |
| Ask the host for something | `host-none` | Trap 12 |
| Behave | `grow` | It returns |

## How to read the drawing

- **The ring** is the limit. It never moves.
- **The discs** are the fuel spent, the memory pages, the value slots and the call depth. The fuel disc has contour lines, so that it stays readable under the others. A disc reaches its full size when the resource reaches its limit. The scale is logarithmic, because 3 slots of 65,536 would be invisible otherwise. The discs sit off centre as in the mark, and their position has no meaning.
- **The ticks** are the instructions that the guest reached, in program order. The red disc is at the instruction that the current step ran.

Move through the run with the slider, the buttons or the arrow keys.

## The hash

The page computes the SHA-256 of the whole trace. If you keep the original argument and fuel, it compares the hash with the one that the Lean model produced for the same run. If you change them, there is nothing to compare with, and the page says so.

## What the demo is not

The planned demo has capability switches, share links and recorded runs. Those need parts of hematome that do not exist yet. [RFC-0013](../../docs/rfcs/RFC-0013-browser-build-and-demo.md) describes it.
