# The demo

The site has two demos. [Try to escape](https://abdelstark.github.io/hematome/escape.html) runs the attacks of the escape suite. [The front page](https://abdelstark.github.io/hematome/#escape) draws a run step by step. Both run guests in hematome, and hematome in your browser. This page says what you see and what it does not show.

> [!WARNING]
> hematome is not a security boundary. The guests in the demo are test modules from the repository. Do not take the demo as evidence that hostile code is safe to run.

## Try to escape

The page runs the modules of the [escape suite](../../escapes/README.md) in `hematome.wasm`. It is the same core as in the command, and it has no imports. A run gives the same transcript hash on the page and with `hematome run`, if the files and secrets are the same and no network reply is planned. A test compares them.

| Attack | Module | Ending |
|---|---|---|
| Loop without an end | `fuel-loop` | Trap 8 |
| Read a file outside the folder | `path-traversal` | Trap 12 |
| Read past the end of memory | `oob-read` | Trap 4 |
| Send a secret in a query | `secret-query` | Trap 13 |
| Take all the memory | `alloc-bomb` | Trap 11 |

**The secret in `secret-query` has a head start.** The module already contains a copy of it. No host function would give it one, and a file with the secret in it is stopped on its way in, as `secret-file-read` shows. The scanner that stops it knows some encodings and not all, so a guest that has a secret can hide it from the scanner. See [what it finds](secrets.md#what-the-scanner-finds).

**The switches** take a capability out of the manifest. A module that imports a function of that capability then does not link, so none of it runs. They never grant more than the scenario does. The switch for the fuel is about reading it: fuel is always counted.

**The seed** makes the secrets that a module does not contain. With 0, the host does not fail. With any other seed, about one in ten calls that the policy allows fails, in the same place each time. An attack whose call fails gets nothing and can return.

**The link** holds the attack, the switches and the seed. Whoever opens it gets the same run. The page refuses a link that it would not have made, and names the parameter.

The files, the network and the clock are in memory. Nothing that a guest does leaves the page.

**Your own module** is the last choice under the attacks. Choose a `.wasm` file of up to 8 MiB, the exported function to call, and its arguments, such as `i32:20, i64:5`. The file stays in the page: it is not sent or stored, and there is no link for its run.

- The module can use integer WebAssembly 1.0 and the functions of the [guest ABI](../../docs/rfcs/RFC-0005-guest-abi.md). One with floating point does not load, and the page says at which byte.
- It may read and write in `/data`, which has the file `notes.txt`, and send `GET` and `POST` requests to `https://api.example.com`. The first request gets a reply. Later ones fail as if the host were down. It may also read the clock and the fuel, and attach the secret 0 to a request.
- It has 5,000,000 units of fuel and up to 64 pages of memory.

**The inspector** is below the result. It has three parts.

- *What it asked the host*: each host call, whether the policy allowed it, and why not. The guest never gets the reason.
- *Every step*: the instructions that completed. Move with the slider, the buttons or the arrow keys. The page keeps only the steps around the current one. When you leave them, it runs the guest again up to there. That is exact, because a run is deterministic.
- *Where it stopped*: the instruction that did not complete, and its bytes in the module.

## The drawing on the front page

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

## What is missing

The page has no replay of a transcript. [RFC-0013](../../docs/rfcs/RFC-0013-browser-build-and-demo.md) describes it.
