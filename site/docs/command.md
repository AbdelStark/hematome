# The command

`hematome` runs modules, shows what is in a file, and repeats a run. Build it from a clone:

```sh
blood build hematome.cli.main --release -o hematome
```

A test runs the examples of this page and compares the output.

> [!WARNING]
> hematome is pre-alpha and is not a security boundary. Do not use it to isolate hostile code.

## run

```
hematome run MODULE --manifest FILE [options]
```

| Option | Meaning |
|---|---|
| `--manifest FILE` | What the module may use. [The manifest](manifest.md) describes it. Required |
| `--entry NAME` | The exported function to call. `run` if you leave it out |
| `--arg TYPE:VALUE` | An argument, such as `i32:7` or `i64:-1`. Repeat it for more |
| `--fuel N` | Less fuel than the manifest gives |
| `--mount NAME=DIR` | The directory for a `source` of the manifest |
| `--secret-env NAME=VAR` | The environment variable with a secret of the manifest |
| `--secret-file NAME=FILE` | The file with a secret of the manifest |
| `--live` | Use the network. Without it, each allowed request is `UNREACHABLE` |
| `--record FILE` | Write a transcript of the run to a new file |
| `--json` | Print a report in place of the results |

Each directory and secret that the manifest names needs one binding, and there can be no others. There is no option that takes a secret itself, because other processes can read the arguments of a command.

This guest divides 100 by its argument:

```wat file=divide.wat
(module
  (import "hematome_v1" "clock_now" (func $now (result i64)))
  (func (export "run") (param i32) (result i32)
    (drop (call $now))
    (i32.div_u (i32.const 100) (local.get 0))))
```

```json file=divide.json
{"schema": "hematome.manifest/1", "limits": {"fuel": 1000}, "clock": {}}
```

```console
$ wat2wasm divide.wat
$ hematome run divide.wasm --manifest divide.json --arg i32:7
i32:14
$ hematome run divide.wasm --manifest divide.json --arg i32:0
trap 2 IntegerDivideByZero in function 1, instruction 4, byte 73
$ echo $?
4
```

Results go to standard output, one in a line, in the form that `--arg` takes. Everything else goes to standard error.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | The guest returned, or the replay matched |
| 1 | An error of the host, such as a file that cannot be read |
| 2 | Wrong use of the command |
| 3 | The module, the manifest or the transcript is refused |
| 4 | The guest ended in a trap |
| 5 | The guest ended in trap 12 or 13: it asked for something that it may not have |
| 6 | The replay did not match |
| 101 | A defect in hematome. Please [report it](../../CONTRIBUTING.md) |

## Reports

With `--json`, the command prints one object. Its numbers and hashes are the same for the same run on each machine. [Section 05](../../docs/spec/05-observability.md#run-report) describes the fields.

```console
$ hematome run divide.wasm --manifest divide.json --arg i32:7 --json
{"schema":"hematome.report/1","module_sha256":"644d437f475fd96780768143d77c327b3232fd727ce8d7c9d9a0c4bab5919335","manifest_sha256":"4e38f668f816dfcb25ab2303eed5596af694d113555aa66eb6c9494c0ec870b5","ending":{"kind":"returned","values":[{"type":"i32","value":14}]},"steps":5,"fuel":{"limit":1000,"left":930},"memory":{"pages":0,"sha256":"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"},"host_calls":{"total":1,"allowed":1,"denied":0},"transcript_sha256":null}
```

## Record and replay

A transcript has the manifest, the arguments and what the host answered. With it, a run can be repeated without the files, the network and the secrets:

```console
$ hematome run divide.wasm --manifest divide.json --arg i32:7 --record run.hmtr
i32:14
$ hematome replay divide.wasm run.hmtr
i32:14
```

`replay` takes `--json` too. With `--check-policy`, it also decides each host call again and compares the verdicts.

A transcript has each reply of the host in full, so keep it as safe as the data that the guest could read. The command makes the file readable only for you, and never writes over a file:

```console
$ hematome run divide.wasm --manifest divide.json --arg i32:7 --record run.hmtr
hematome: cannot create "run.hmtr": File exists
```

## inspect

`inspect` takes a module or a transcript, and runs nothing. For a module, it shows the imports with the section of the manifest that each needs, and the exports:

```console
$ hematome inspect divide.wasm
module 75 bytes, SHA-256 644d437f475fd96780768143d77c327b3232fd727ce8d7c9d9a0c4bab5919335
import "hematome_v1" "clock_now" function () -> (i64), needs clock
export "run" function (i32) -> (i32)
```

For a transcript, it shows each host call with its verdict, and the ending:

```console
$ hematome inspect run.hmtr
transcript 572 bytes, SHA-256 6b69255d63c962487558f09d92d4072800d3f451773024c72e206cd8c5778eff
module SHA-256 644d437f475fd96780768143d77c327b3232fd727ce8d7c9d9a0c4bab5919335
manifest SHA-256 4e38f668f816dfcb25ab2303eed5596af694d113555aa66eb6c9494c0ec870b5
cost table 1
limits fuel 1000, memory pages 256, call depth 1024, value slots 65536, host calls 10000, transcript bytes 67108864
entry "run" (i32:7)
record 0 clock_now Allowed, fuel 1000, request 0 bytes SHA-256 e77b9a9ae9e30b0dbdb6f510a264ef9de781501d7b6b92ae89eb059c5ab743db, result 0, reply 0 bytes SHA-256 e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
returned (i32:14)
steps 5, fuel left 930
memory 0 pages, SHA-256 e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
```

Replies are shown only with `--show-replies`. With `--json`, the output is one object, which [RFC-0014](../../docs/rfcs/RFC-0014-embedding-api-and-cli.md#output-of-inspect) describes. Names from a file are printed with escapes, so a module cannot send control characters to your terminal.
