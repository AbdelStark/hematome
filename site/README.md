# Website

The source of [abdelstark.github.io/hematome/](https://abdelstark.github.io/hematome/).

```sh
site/demo/build.sh
node site/build.mjs --serve
```

The first command builds what the front page runs. The second one writes the site to `site/dist`, checks every internal link and serves it on http://localhost:4173. It needs Node.js 22 or later and no packages.

| Path | Content |
|---|---|
| `site.mjs` | The pages, the menu and the warning on every page |
| `pages/` | The landing page |
| `docs/` | Guides. The rest of the documentation comes from `docs/` and the other files that `site.mjs` lists |
| `assets/`, `js/` | Styles and scripts. Colours, fonts and logos come from `branding/` |

`js/host.mjs` runs guests in `hematome.wasm` inside a worker, and `js/runner.mjs` is what a page uses to talk to it. [RFC-0013](../docs/rfcs/RFC-0013-browser-build-and-demo.md#worker-protocol) has the messages. No page uses them yet. The tests need `hematome.wasm` in the root of the repository, which [CONTRIBUTING.md](../CONTRIBUTING.md) says how to build:

```sh
node --test 'site/*.test.mjs'
```

`demo/` holds the exports that the page needs. They are built with the interpreter into one WebAssembly module, which needs Clang and `wasm-ld` with the same major version (`BLOOD_CC`, `BLOOD_WASM_LD`).

`build.mjs`, `markdown.mjs`, `assets/base.css`, `assets/docs.css` and `js/docs.mjs` are the same in the five projects that the footer lists. Change them in all five.
