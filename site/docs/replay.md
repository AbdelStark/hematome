# Record and replay

A run depends on the module, the manifest, the arguments and what the host answers. A transcript has all of these except the module. With both files, the run can be repeated on another machine, without the files, the network or the secrets of the first one.

[The command](command.md#record-and-replay) records with `--record` and replays with `replay`. This page shows the same in a program, and says how to handle the files. A test runs the examples.

> [!WARNING]
> hematome is pre-alpha and is not a security boundary. Do not use it to isolate hostile code.

## In a program

```wat file=guest.wat
(module
  (import "hematome_v1" "clock_now" (func $now (result i64)))
  (func (export "run") (result i64) (i64.add (call $now) (call $now))))
```

```blood file=guide/package.blood
Package {
    name: "guide"
    entry: "guide.main"
    deps: [Dep { name: "hematome.sandbox" }, Dep { name: "hematome.vm" }, Dep { name: "hematome.cap" }, Dep { name: "hematome.taint" }, Dep { name: "hematome.trace" }]
    caps: [.Fs, .Stdio]
}
```

```blood file=guide/main.blood
namespace guide

const MANIFEST: str = "{\"schema\":\"hematome.manifest/1\",\"clock\":{\"start_ns\":1000,\"tick_ns\":7}}"

pub fn main() -> u8 needs { std.sys.Fs, std.sys.Stdio } {
    try {
        let module = std.sys.Fs.read("guest.wasm")?
        let (outcome, file) = record(module)?
        // No layer here: a replay has no way to the host.
        let again = hematome.sandbox.replay(module, file, false)?
        std.sys.Stdio.write_out("${outcome.ending}\nthe same outcome: ${again == outcome}\n")?
        0
    } catch {
        _ => {
            std.sys.Stdio.eprintln("it did not run")
            1
        }
    }
}

priv fn record(module: [u8]) -> (hematome.sandbox.Outcome, Vec<u8>)
fails { hematome.cap.ManifestError, hematome.sandbox.LoadError, hematome.sandbox.InvokeError } {
    let config = hematome.sandbox.Config.new(hematome.cap.Manifest.parse(std.bytes.of_str(MANIFEST))?)
    let program = hematome.sandbox.load(module, config)?
    let (outcome, transcript) = provide { hematome.sandbox.Offline, hematome.cap.Fuel.Fixed(config.limits.fuel) } {
        provide { hematome.cap.ClockSource.Virtual(0, 0), hematome.cap.Clock.Policed(config.manifest) } { program.invoke_recorded("run", [])? }
    }
    (move outcome, transcript.encode())
}
```

Put the package `guide` into a clone of the repository, and add it to the members in `workspace.blood`. Then:

```console
$ wat2wasm guest.wat
$ blood run guide
Ending.Returned { values: [Value.I64 { bits: 2007 }] }
the same outcome: true
```

## What a replay checks

A replay runs the module and gives it the recorded answers. At each host call, it compares the function, the fuel and the request with the record, and at the end the ending, the steps, the fuel and the memory. The first difference ends it.

A module that is not the recorded one is refused before it runs:

```wat file=other.wat
(module
  (func (export "run") (result i64) (i64.const 2007)))
```

```json file=clock.json
{"schema": "hematome.manifest/1", "clock": {"start_ns": 1000, "tick_ns": 7}}
```

```console
$ wat2wasm other.wat
$ hematome run guest.wasm --manifest clock.json --record run.hmtr
i64:2007
$ hematome replay guest.wasm run.hmtr
i64:2007
$ hematome replay other.wasm run.hmtr
hematome: the transcript is of another module
```

- The verdicts are those of the recorded run. With `--check-policy`, or `true` as the last argument of `replay`, the rules for the network and for files are checked again. The scanner is not, because the secrets are not there.
- A transcript names the version of the table of fuel costs. A build with another table refuses it.

## What is in the file

| In the transcript | Form |
|---|---|
| The replies of the host: contents of files, replies of servers, signatures | **In full** |
| The manifest, with the names of hosts, folders and secrets | In full |
| The name of the function and its arguments | In full |
| The requests of the guest | Length and SHA-256 |
| A request that the scanner stopped | Only its length |
| A reply that the scanner stopped | The verdict. No contents |
| Secrets that a grant names | Not there, unless the scanner missed one in a reply |

So a transcript is as sensitive as everything that the guest was allowed to read.

- Store it like that data, and delete it when you no longer need it. The command creates the file so that only its owner can read it. A program that writes the bytes itself has to do the same.
- Do not attach one to a public issue. Send the output of `hematome inspect`, after you have read it. It has the hash and the length of each reply in place of the contents. It still has the function name, the arguments and the hashes, and a hash gives away contents that someone can guess.
- `--show-replies` prints the contents. Do not use it where the output is kept, such as in CI.

## What a replay does not show

- **Who made the file.** It has a checksum against damage, and no signature. Someone who can change the file can write a consistent one about a run that never happened. If a transcript has to serve as evidence, sign the file with another tool.
- **That the host told the truth.** It has what the host answered, and not whether that was right.
- **That a file from someone else is harmless.** It has its own limits, so it decides how much memory and time the replay takes. Run it in a process with limits of its own.
