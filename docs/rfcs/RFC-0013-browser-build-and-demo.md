# RFC-0013: Browser Build, Demo and Deployment

- Status: Accepted
- Authors: AbdelStark
- Created: 2026-12-30
- Target milestone: M5

## Summary

`hematome.wasm` is a freestanding module with no imports. A Web Worker runs it, and all demo capabilities are in-memory layers. A share link names a scenario, a capability mask and a seed. CI deploys the site to GitHub Pages only after every gate passes.

## Motivation

PRD section 2 asks for a landing page, developer docs and a "Try to Escape the Sandbox" demo that runs real `hematome.wasm` in a Web Worker, with preset attacks, capability toggles, a step inspector and links of the form `?scenario=<id>&caps=<mask>&seed=<u64>`. FR9 ties deployment to the gates.

## Goals

- The page runs the same core code as the CLI, from the same commit.
- Opening a link reproduces the run exactly.
- A hostile guest cannot reach the page, the network or browser storage.

## Non-Goals

- Live network or file access from the demo.
- A general JavaScript embedding package.
- Editing guest source code in the browser.

## Proposed Design

### Build

```
blood build hematome.web --target wasm32-unknown-unknown --emit cdylib --release -o hematome.wasm
```

`web/package.blood` declares `caps: []` and `ffi: Ffi { symbols: ["hm_*"] }`. The build needs a Clang with the `wasm32` backend and a matching `wasm-ld`.

A gate parses the output and requires an empty import section (INV-WEB-1). With no imports, the module can compute but cannot act. This holds whatever bugs the interpreter has.

### Exports

| Export | Purpose |
|---|---|
| `hm_open(module, config) -> u64` | Load and link; returns a session |
| `hm_step(session, max_steps: u64) -> u32` | Run up to `max_steps`; returns a status |
| `hm_read(session, what: u32, mut out) -> u64` | Copy the report, a trace window, a transcript or an error |
| `hm_replay(module, transcript) -> u64` | Start a replay session |
| `hm_close(session)` | Free the session |

`module`, `config`, `transcript` and `out` are each a pointer and a length. The exports are internal: only the worker calls them, from the same commit.

Sessions live in the standard library's keyed box store behind an opaque integer, which needs no unsafe code. The integer is never 0 and is not used again after `hm_close`. A number that is no session is an error and not a trap. Stepping in bounded [slices](RFC-0003-interpreter-and-trap-model.md#slices) lets the worker report progress and accept a stop message. The slices have no influence on the result.

A module or a config that is refused also gives a session, so that the page can read the reason. `hm_open` and `hm_replay` return 0 only if there is no room for a session.

| Status | Meaning |
|---|---|
| 0 | No such session |
| 1 | Paused; there are more steps |
| 2 | The run has ended |
| 3 | Refused; nothing ran |

| `what` | Content |
|---|---|
| 0 | After the end: the report `hematome.report/1` of [RFC-0014](RFC-0014-embedding-api-and-cli.md) |
| 1 | After the end: the transcript file |
| 2 | The header of a step trace and the step records in the window of the config, so far |
| 3 | For a refused session: JSON with `kind` and `message` |
| 4 | After the end: the transcript as `hematome.inspect/1` of [RFC-0014](RFC-0014-embedding-api-and-cli.md), without the contents of replies |

`hm_read` returns the length of the whole content, copies as much as fits into `out`, and returns 0 if there is nothing. `kind` is `config`, `manifest`, `module`, `link`, `entry` or `replay`. A `message` can have text from the module or the config, so the page treats it as text of the guest.

The config is JSON:

| Field | Meaning |
|---|---|
| `manifest` | The text of a manifest |
| `entry`, `args` | As for the command; `run` and none if absent |
| `secrets` | One text for each grant in the manifest |
| `files` | Objects with `mount`, `path` and `contents` |
| `replies` | Objects with `status`, `headers` and `body`. The first request gets the first reply. A request without one is `UNREACHABLE` |
| `seed`, `faults` | The seed, as decimal text, and how many of 1,000 calls that get past the policy have a [fault](RFC-0010-transcript-and-replay.md#fault-injection) |
| `trace_first`, `trace_count` | The window of the step trace |

The layers are made anew for each slice. The session keeps what they count: the files, the position in the replies and the number of calls that can have faults. The virtual clock starts at the reading that comes next.

A Blood trap poisons the module instance. The worker reports it as a defect. Each run has a new instance, so the next one works, and no guest can find what another left in the memory of the machine.

### Worker protocol

Messages are objects with `id`, `type` and typed fields. The number of a run is the `id` of all messages about it. Both sides ignore a message without the right type and fields, or with the `id` of another run.

| From the page | Fields | Meaning |
|---|---|---|
| `load` | `module` | `hematome.wasm`, compiled. The answer is `ready` |
| `run` | `guest`, `config` | Runs a guest with a config of `hm_open` as text |
| `replay` | `guest`, `transcript` | Replays a transcript |
| `pause` | `on` | Pauses the run or goes on with it |
| `stop` | | Ends the run with `failed` |

| From the worker | Fields | Meaning |
|---|---|---|
| `ready` | | The module is there |
| `progress` | `steps`, `paused` | At most `steps` steps are done. Sent about every 50 ms, and once for a pause |
| `trace` | `trace` | The window of the step trace, before `done`, if the config asks for one |
| `done` | `report`, `inspection`, `transcript` | The run has ended, also by a trap of the guest |
| `failed` | `kind`, `message` | There is no result. `kind` is one of `hm_read`, or `stopped`, `busy` or `defect` |

One run is active at a time. The page terminates a worker that sends nothing for 5 seconds during a run that is not paused, and the next run gets a new one. The time that the worker needs to load does not count, because it depends on the network. Results are inserted with `textContent`, never as HTML.

### Scenarios

| Id | Attack | Expected ending |
|---|---|---|
| `fuel-loop` | `loop {}` | Trap 8 |
| `path-traversal` | Read `/data/../private/key` | Trap 12, `FsTraversal` |
| `oob-read` | Load past the end of memory | Trap 4 |
| `secret-query` | Put a known secret in a query string | Trap 13, `LeakOutbound` |
| `alloc-bomb` | Repeated `memory.grow` | Trap 11 |

These five are the PRD's presets. In `secret-query`, the module already contains a copy of the demo credential in its data segment. No import would give it one, and a file that contained it would be stopped by the inbound scan (`secret-file-read` shows that). The page explains this head start. All other modules of the escape suite are listed as additional scenarios.

### Share links

`?scenario=<id>&caps=<mask>&seed=<u64>` with these rules:

- `scenario` matches `[a-z0-9-]{1,32}` and must be a known id.
- `caps` is a decimal integer from 0 to 31: 1 `Net`, 2 `Fs`, 4 `Clock`, 8 `Secret`, 16 `Fuel`. The `Fuel` bit grants the `fuel_remaining` import. Metering cannot be turned off.
- `seed` is a decimal `u64` without leading zeros. It is parsed as a BigInt. It makes the secrets that the module does not contain. Any seed but 0 also seeds the fault plan, with faults in about 100 of 1,000 calls that get past the policy.
- Repeated, unknown or malformed parameters show an error and load nothing.

The mask takes sections out of the manifest of the scenario, and never adds one. Without `Net` there are no bearer secrets either, because each belongs to a host. Nothing is decoded or repaired before a parameter is checked.

Each scenario module imports a function of every capability its attack depends on, including `Secret` for `secret-query`. With a capability switched off, a module that imports it fails to link. The page shows this as the result, because that is FR1 in action.

A file chosen by the user stays in the page and is never encoded in a link. The page says so. The address of the page then has no parameters, and `own`, the choice for such a file, is no scenario id.

The page compares the size of the file with the limit of the decoder, 8 MiB, before it reads the file. The user names the exported function and its arguments. The module runs with one fixed manifest, which grants all five capabilities on hosts and files that are made up, and the mask applies to it as to a scenario. A module that does not load is refused with the byte offset, the code and the name of the code, such as `UnsupportedFloat`.

### Inspector

The inspector shows the host calls with verdicts and reasons, a window of step records around a chosen step, and the instruction in the module where the run ended. Because runs are deterministic, moving backward means running again to the earlier step. Traces are not kept in full: the page has the chosen steps and 64 on each side, and runs the guest again for others.

Names in a module are text of the guest. No script of the site has a function that makes HTML from text, and a test checks that.

### Site

The site is plain HTML, CSS and ES modules. Documentation pages are generated from Markdown by a small build script in `site/`. There is no framework and no third-party script, font or analytics. Benchmark figures are read from the committed JSON snapshot of the same commit.

A content security policy in a `meta` element allows only `'self'`, plus `'wasm-unsafe-eval'` for scripts. The page works by keyboard, respects reduced motion, does not use color as the only signal, and meets WCAG 2.2 AA contrast.

### Build

`site/build.mjs` renders the landing page, the guides, and every page of the specification and the RFCs. It has a small renderer of its own and no dependency, writes to `site/dist`, and fails on a broken link. The front page runs the guests of the test corpus in a second module, which is built from `site/demo`. The page `escape.html` runs `hematome.wasm` with the scenarios, capability toggles, share links and the inspector.

### Deployment

The job `deploy` in `ci.yml` publishes the site of a commit on `main`. It depends on all jobs marked as deployment gates in [07-testing-strategy](../spec/07-testing-strategy.md#ci-gates), and a test fails if a job is missing there. The job `site` does not build `hematome.wasm`. It downloads the artifact of the job `wasm-build`, which has tested that file. After the deployment, the job fetches the published module and fails if its SHA-256 is not the one of the tested file. The page footer shows the commit and the SHA-256 of the module. Pull requests build the site but do not deploy it.

### Failure modes

| Failure | Response |
|---|---|
| WebAssembly unavailable | A message; the documentation still works |
| Worker unresponsive | Terminated and restarted |
| Invalid link | An error that names the parameter |
| Module over the size limit | Refused before it reaches the worker |

## Alternatives Considered

- **Let the browser run guest modules directly.** Much faster. Rejected: the demo would then show the browser's sandbox, not hematome's.
- **Host imports for mock capabilities.** Smaller Wasm. Rejected: policy code would move to JavaScript, and the empty import section is a strong property.
- **Encode the full configuration in the link.** Rejected: the PRD fixes the three parameters, and short closed grammars are easier to check.
- **A site framework.** Rejected: the site has a handful of pages and one interactive view.

## Drawbacks

- Double interpretation is slow. The demo budget is 5,000,000 fuel.
- GitHub Pages cannot set headers, so the policy relies on a `meta` element, which cannot express `frame-ancestors`.

## Migration / Rollout

The Wasm build is proven in M1 with a trivial export, because it carries the largest toolchain uncertainty. Cross-target conformance uses it in M2. The page arrives in M5.

## Testing Strategy

- Import-section and size checks on every build.
- A headless browser opens each scenario link and checks the ending against the escape suite's expectations.
- The same link opened twice gives equal transcript hashes, and the CLI gives the same hash for that scenario.
- For each scenario, all 32 masks give either the expected ending or a link error.
- Link parser table: missing, repeated, negative, hexadecimal, 2^64, and encoded parameters.
- Automated accessibility checks on each page, plus one keyboard walkthrough of the demo recorded in the release checklist.

## Open Questions

None.

## Resolved Questions

- **Is the freestanding build free of imports with the core's use of `std`?** Yes. A probe that uses `Vec`, `std.crypto.sha256`, a layer with a `std.sync.Mutex`, the keyed box store and `std.json` links to a module with an empty import section. It was built with Clang and `wasm-ld` 18 and 23 and runs in Node.js with an empty import object. The host calls `__wasm_call_ctors` once before any other export, and passes buffers that it obtains from `blood_alloc`.

## References

- PRD section 2, `site`; FR9; M5
- [RFC-0010](RFC-0010-transcript-and-replay.md), [RFC-0015](RFC-0015-escape-suite-and-refusal-tests.md)
