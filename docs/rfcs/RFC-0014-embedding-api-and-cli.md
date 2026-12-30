# RFC-0014: Embedding API and CLI

- Status: Accepted
- Authors: AbdelStark
- Created: 2026-12-30
- Target milestone: M3, M4

## Summary

`hematome.sandbox` offers `load`, `invoke` and `replay`. The CLI is a thin program over them with three commands and fixed exit codes. Untrusted files never select host paths, secrets or network permissions beyond what the operator passes on the command line.

## Motivation

PRD section 4 lists "`hematome run`, `hematome inspect`, and `hematome replay` commands". The developer docs must cover "custom effect handlers" and "embedding sanguine / bloodtorch plugins". Both need one documented entry point.

## Goals

- An embedder needs about 20 lines to run a module.
- Scripts can tell a rejected module, a trap and a divergence apart by exit code.
- The operator, not the manifest, binds names to real resources.

## Non-Goals

- A daemon, a server mode or a plugin registry.
- Keeping an instance alive between calls.

## Proposed Design

### Library

Signatures are in [02-public-api](../spec/02-public-api.md#embedding-api). Typical use:

```blood
let config = hematome.sandbox.Config.new(manifest)
let program = hematome.sandbox.load(bytes, config)?
provide { hematome.sandbox.Offline, hematome.cap.Fuel.Fixed(config.limits.fuel) } {
    let outcome = provide { hematome.cap.NetTransport.Mock(move fixtures), hematome.cap.Net.Policed(config.manifest) } {
        program.invoke("run", [.I32 { bits: 7 }])?
    }
}
```

`Offline` denies every host call. The layers for what the manifest grants go in an inner block, because a `provide` cannot replace a member of a bundle beside it. [`examples/embed.blood`](../../examples/embed.blood) is a whole program, and CI runs it.

`load` validates and links, so an embedder can check a plugin at install time and run it later. `Program` is immutable and reusable. `Program.invoke_recorded` also returns the [transcript](RFC-0010-transcript-and-replay.md#recorder), and `Program.invoke_machine` the machine too, for tests that search the final memory.

`Program.start` gives a `Run` for a caller that has other work to do while a guest runs. `Run.step(program, max_steps)` returns `None` until the run ends, and then the `Outcome`. A call after that is a mistake of the embedder, and traps. The slices have no influence on it. The layers are those of each call of `step`, so a layer that counts starts again in each slice, and the caller has to give it the count of the slices before. `start_replay` and `Replaying.step` do the same for a replay. `invoke_recorded` and `replay` are one step without a limit.

`Report.json` writes the report of `hematome run --json`.

An embedder writes a custom handler as a layer for a host-facing service such as `NetTransport`. Implementing a guest-facing service directly bypasses the policy, and the documentation warns about it.

To see how a plugin handles a host that fails, put the fault layers below the policy. This gives a fault to about 100 of 1,000 requests, and the same ones for the same seed:

```blood
provide { hematome.trace.FaultPlan.Seeded(7, 100), hematome.cap.NetTransport.Mock(move fixtures) } {
    provide { hematome.trace.NetTransport.Faulted } {
        provide { hematome.cap.Net.Policed(config.manifest) } { program.invoke_recorded("run", [])? }
    }
}
```

`hematome.trace.FsStore.Faulted` does this for files. An own plan is a layer for `FaultPlan`. [RFC-0010](RFC-0010-transcript-and-replay.md#fault-injection) has the rules. The transcript replays without the plan.

### Commands

```
hematome run MODULE --manifest FILE [--entry NAME] [--arg TYPE:VALUE]...
             [--fuel N] [--mount NAME=DIR]... [--secret-env NAME=VAR]... [--secret-file NAME=FILE]...
             [--live] [--record FILE] [--json]
hematome inspect FILE [--show-replies] [--json]
hematome replay MODULE TRANSCRIPT [--check-policy] [--json]
```

- `--entry` defaults to `run`. `--arg` accepts `i32:7` or `i64:-1`. A number without a sign can use all bits, so `i32:4294967295` is `i32:-1`. Results are printed in the same form, with a sign.
- Without `--live`, network calls use an empty mock and return `UNREACHABLE`. With it, the CLI prints which hosts are allowed and that TLS is unaudited, then runs.
- `--mount` and `--secret-*` bind names from the manifest. A name in the manifest without a binding is an error, and so is a binding without a name. Both end with exit code 2, as does a name that is bound twice.
- One line break at the end of a bearer token is removed, because editors add it. The key of a `sign` grant is used as it is.
- `--fuel` can only lower the manifest's limit.
- `--record` refuses to overwrite a file and creates it with mode `0600`. It creates the file before the run, and removes it if nothing ran.
- `replay` prints what `run` would print, and its report has the same fields. `transcript_sha256` is then the hash of the file that was replayed. A replay that ends in the trap of the recorded run has matched, so the exit code is 0.
- `inspect` accepts a module or a transcript, recognized by its magic. For a module it prints imports, the grants they need, exports, and memory and table sizes. For a transcript it prints the header, the records and the ending. Replies are shown as length and SHA-256 unless `--show-replies` is given.
- Text from files is escaped before printing, so a module cannot send terminal control sequences. It is printed as a JSON string of printable ASCII, and every other character is written as `\uXXXX`.
- Messages about a secret name its place, such as `secret.grants[0]`, and not its name. [05-observability](../spec/05-observability.md#redaction-rules) requires that.

### Exit codes

| Code | Meaning |
|---|---|
| 0 | The guest returned, or the replay matched |
| 1 | Host error, for example an unreadable file |
| 2 | Usage error |
| 3 | Module, manifest or transcript rejected |
| 4 | Guest trap |
| 5 | Capability trap: code 12 or 13 |
| 6 | Replay diverged |
| 101 | Internal defect: a Blood trap |

Results go to standard output, one value per line, or as a report with `--json`. Everything else goes to standard error, also with `--json`.

### Output of inspect

`inspect --json` prints one object with the schema `hematome.inspect/1`. `kind` says what the file is. Integers and values have the form that they have in the [run report](../spec/05-observability.md#run-report).

| `kind` | Fields |
|---|---|
| both | `schema`, `kind`, `bytes`, `sha256` |
| `module` | `imports`, `exports`, `memories`, `tables`, `start` |
| `transcript` | `module_sha256`, `manifest_sha256`, `cost_table`, `limits`, `entry`, `args`, `records`, `ending`, `steps`, `fuel_left`, `memory` |

- An import has `module`, `name`, `kind`, `needs` and `problem`. `needs` is the section of the manifest that grants it. `problem` is the name of a [link code](../spec/03-data-model.md#link-codes), and one of the two is null. An export has `name` and `kind`. A function also has `type`, with `params` and `results`.
- A record has `import`, `reason`, `fuel_before`, `request`, `result` and `reply`. `reason` is the number of the [reason code](../spec/03-data-model.md#verdicts). `request` and `reply` have `bytes` and `sha256`. The digest of a request that the scanner blocked is null.
- With `--show-replies`, a reply also has `hex`, its contents. The text form then has them at the end of the line.

### Failure modes

| Failure | Response |
|---|---|
| `--record` target cannot be written | Checked before the run by creating the file; exit 1 |
| Disk fills while writing the transcript | The partial file is removed; exit 1; the outcome is still printed |
| Unset environment variable | Exit 2, naming the variable but no value |

## Alternatives Considered

- **Secrets as argument values.** Rejected: other local processes can read them.
- **Live network by default.** Rejected: running an unknown module should be harmless with no flags.
- **Host paths in the manifest.** Convenient for one machine. Rejected: the manifest often ships with the plugin.
- **One exit code for all traps.** Rejected: scripts need to separate a buggy guest from a blocked one.

## Drawbacks

- The number of layers to provide makes the smallest example long. The bundle `hematome.sandbox.Offline` groups the denying ones.
- Fresh instances per call make many small calls costly.

## Migration / Rollout

`run` and `inspect MODULE` arrive in M3. `--record`, `inspect TRANSCRIPT` and `replay` arrive in M4.

## Testing Strategy

- Golden standard output and exit code for each command and each row of the exit-code table.
- `--json` output is validated against the schema in [05-observability](../spec/05-observability.md#run-report).
- An export name containing an escape sequence is printed escaped.
- Overwrite refusal, file mode, and removal of a partial transcript.
- The documentation's example program is compiled and run in CI.

## Open Questions

None.

## References

- PRD section 4, `cli`
- [04-error-model](../spec/04-error-model.md), [RFC-0006](RFC-0006-capability-manifest-and-policy.md)
