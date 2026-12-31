# Website

The source of [abdelstark.github.io/hematome/](https://abdelstark.github.io/hematome/).

```sh
site/demo/build.sh
blood build hematome.web --target wasm32-unknown-unknown --emit cdylib --release -o hematome.wasm
node site/build.mjs --serve
```

The first command builds what the front page runs, and the second one what `escape.html` runs. The third one writes the site to `site/dist`, checks every internal link and serves it on http://localhost:4173. It needs Node.js 22 or later and no packages.

| Path | Content |
|---|---|
| `site.mjs` | The pages, the menu and the warning on every page |
| `pages/` | The landing page, and `escape.html` with the scenarios |
| `docs/` | Guides. The rest of the documentation comes from `docs/` and the other files that `site.mjs` lists |
| `llms.txt` | A short index of the documentation for language models |
| `assets/`, `js/` | Styles and scripts. Colours, fonts and logos come from `branding/` |

`js/host.mjs` runs guests in `hematome.wasm` inside a worker, and `js/runner.mjs` is what a page uses to talk to it. [RFC-0013](../docs/rfcs/RFC-0013-browser-build-and-demo.md#worker-protocol) has the messages. `js/scenario.mjs` reads share links and turns the cases of `escapes/` into runs, `js/own.mjs` does the same for a file of the visitor, and `js/lab.mjs` is the page. The tests need `hematome.wasm` and `blood`:

```sh
node --test 'site/*.test.mjs'
```

`browser/` tests the built site in Chrome or Firefox: each link of the demo, the controls, a module of the visitor, and the rules of WCAG 2.2 AA that a program can check, on every page. Run it after `node site/build.mjs`. It needs the driver of the browser, `chromedriver` or `geckodriver`, on the `PATH` and the file `axe.min.js` of [axe-core](https://github.com/dequelabs/axe-core) 4.14.1:

```sh
BROWSER=chrome AXE=path/to/axe.min.js node --test site/browser/browser.test.mjs
```

The front page shows two results of other jobs. Without them it says so:

- `site/demo/out/proofs.txt` is the commit and then the output of `node spec/gate/gate.mjs`. A result for another commit does not count.
- `bench/results/native.json` and `bench/results/wasm32.json` are [the baselines of the benchmarks](../bench/README.md#comparison). `figures.mjs` draws them.

`demo/` holds the exports that the page needs. They are built with the interpreter into one WebAssembly module, which needs Clang and `wasm-ld` with the same major version (`BLOOD_CC`, `BLOOD_WASM_LD`).

`build.mjs`, `markdown.mjs`, `assets/base.css`, `assets/docs.css` and `js/docs.mjs` started as one copy for the five projects that the footer lists. Keep what is special about this project in `site.mjs`, so that a fix can still be carried over.
