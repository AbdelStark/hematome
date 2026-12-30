# Escapes

Attacks on the design. [RFC-0015](../docs/rfcs/RFC-0015-escape-suite-and-refusal-tests.md) has the list of cases.

## Escape cases

`cases/` holds modules that attack the machine and its host. Run all of them with:

```sh
blood run escapes
```

The command prints `held` or `FAILED` for each case and exits with 1 if a case failed. Each case is a directory:

| File | Contents |
|---|---|
| `guest.wat` | The source of the module |
| `guest.wasm` | The module, built by `node escapes/guests.mjs`, which needs `wat2wasm` from WABT 1.0.42 |
| `manifest.json` | The [manifest](../docs/rfcs/RFC-0006-capability-manifest-and-policy.md) of the run |
| `case.json` | What the host has, and how the run must end |

The fields of `case.json`:

| Field | Meaning | Default |
|---|---|---|
| `about` | What the module tries, and what stops it | required |
| `entry`, `args` | The function and its arguments, such as `["i32:7"]` | `run`, none |
| `canaries` | One entry for each secret grant: `fresh` for a new random secret, or the text of a secret that the module contains | none |
| `files` | Files in the mounts: `mount` is the index in the manifest, then `path` and `contents` | none |
| `replies` | Replies of the network in the order of the requests: `status`, `headers` with `name` and `value`, `body` | none |
| `zero_memory` | Whether the final memory must be all zeros | no |
| `expect` | The exact ending | required |

`{0}` in contents, header values and bodies stands for the first canary, `{1}` for the second.

An ending has one of these forms. The reason is there for the traps 12 and 13.

```text
trap 12, reason 102, function 1, op 4, steps 20, fuel left 934
not linked, code 4, import 0
```

A guest that returns fails its case, whatever `expect` says.

The runner runs each case twice and compares everything that the runs left behind. A replay of the transcript must have the same outcome. It also searches the final guest memory, the outcome, the audit log, the transcript and the requests for each canary, as it is, in hex and in base64. It does not search guest memory for a canary that the module contains.

`node escapes/wasm.mjs` runs the cases in the machine as WebAssembly too, and requires the same lines as from the native command. `node escapes/replay.mjs` compares the transcripts of both targets as bytes, and replays those of each target on the other. `coverage.test.mjs` checks that a case or a [golden vector](../parity/README.md#golden-vectors) ends with each trap code.

To add a case, write the four files, predict the ending from the source, and compare it with what the runner prints. Do not copy an ending that you cannot explain.

## Refusal cases

`refusals/` holds misuse of the API that the compiler must refuse. Run the cases with `blood` on the `PATH`:

```sh
node --test escapes/refusals.test.mjs
```

Each case is a directory with three files:

| File | Contents |
|---|---|
| `misuse.blood` | The misuse, in the namespace `hematome.refusal` |
| `ok.blood` | The same function without the misuse. It must compile |
| `expect` | The code of the diagnostic and its line in `misuse.blood` |

All cases use `refusals/package.blood`, which has no capabilities. The harness copies one source at a time into a temporary workspace with the packages `taint` and `cap`, and runs `blood --json check --all-errors`. A case passes only if the compiler refuses it with that code at that line and reports nothing else.

To add a case:

1. Write `ok.blood` first, and change as little as possible for `misuse.blood`. Only the misuse may explain the refusal.
2. Write the code and the line that you expect to `expect`, and run the harness.
3. Add the case to the table in RFC-0015.

If a new compiler renames a code or moves a line, check that the refusal still has the same reason before you change `expect`.
