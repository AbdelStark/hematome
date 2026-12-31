# Embed the sandbox

A Blood program can run guests itself, and answer their requests with its own code. This page builds one that does both. A test compiles and runs it.

> [!WARNING]
> hematome is pre-alpha and is not a security boundary. Do not use it to isolate hostile code. The embedding API can change with every version.

## Two kinds of service

A host call passes through two services:

| Capability | The guest calls | The policy forwards to |
|---|---|---|
| Network | `Net` | `NetTransport` |
| Files | `Fs` | `FsStore` |
| Clock | `Clock` | `ClockSource` |
| Secrets | `Secret` | `Signer`, for `sign` grants |

The layers `Net.Policed`, `Fs.Policed`, `Clock.Policed` and `Secret.Policed` connect the two. They check the manifest, and look for secrets in both directions.

**Write layers for the right column, and never for the left one.** A layer of your own for `Net` replaces the policy. It gets every request of the guest, allowed or not, and nothing has looked for secrets in it. The types help: a service of the left column gets bytes as `Tainted`, and one of the right column gets them as `Cleared`, which only an inspection can make.

## A transport of your own

This transport sends nothing. It answers each request in the same process, with a score for the body:

```blood file=guide/scores.blood
namespace guide

/// Answers with one byte, which is the score of the body.
pub layer Scores: hematome.cap.NetTransport {
    fn send(move request: hematome.taint.Cleared, max_reply: u32) -> Vec<u8> fails { hematome.cap.CapError } {
        let answer = scored(request.view())
        request.finish()
        let reply = answer ?? fail hematome.cap.CapError.Invalid
        if reply.len() > max_reply.to_u64() { fail hematome.cap.CapError.TooLarge }
        move reply
    }
}

priv fn scored(bytes: [u8]) -> Option<Vec<u8>> {
    let request = hematome.cap.NetRequest.decode(bytes) ?? return .None
    let sum = 0u32
    for b in request.body { sum = (sum + b.to_u32()) % 100 }
    hematome.cap.encode_reply(200, [], [sum.to_u8()])
}
```

- The policy has checked the URL, the method, the headers and the size before `send` runs. The body is still whatever the guest wrote, so read it with care.
- `request` is linear. The compiler refuses a transport that forgets to call `finish`.
- A request with a handle for a bearer token has the handle in `auth`. This transport ignores it. `HttpTransport` in the package `host` attaches the token.
- What `send` returns is inspected too, before the guest gets it.

## The program

```blood file=guide/package.blood
Package {
    name: "guide"
    entry: "guide.main"
    deps: [Dep { name: "hematome.sandbox" }, Dep { name: "hematome.vm" }, Dep { name: "hematome.cap" }, Dep { name: "hematome.taint" }]
    caps: [.Fs, .Stdio]
}
```

```blood file=guide/main.blood
namespace guide

pub fn main() -> u8 needs { std.sys.Fs, std.sys.Stdio } {
    try {
        let manifest = hematome.cap.Manifest.parse(std.sys.Fs.read("plugin.json")?)?
        let outcome = run(std.sys.Fs.read("plugin.wasm")?, hematome.sandbox.Config.new(move manifest))?
        std.sys.Stdio.write_out("${outcome.ending}\n")?
        0
    } catch {
        _ => {
            std.sys.Stdio.eprintln("the plugin did not run")
            1
        }
    }
}

/// Nothing here can touch the host, and the signature says so.
priv fn run(module: [u8], config: hematome.sandbox.Config) -> hematome.sandbox.Outcome
fails { hematome.sandbox.LoadError, hematome.sandbox.InvokeError } {
    let program = hematome.sandbox.load(module, config)?
    // Everything is denied, except what the inner block provides.
    provide { hematome.sandbox.Offline, hematome.cap.Fuel.Fixed(config.limits.fuel) } {
        provide { Scores, hematome.cap.Net.Policed(config.manifest) } { program.invoke("run", [])? }
    }
}
```

The guest sends `abc` to a host that exists only for it:

```wat file=plugin.wat
(module
  (import "hematome_v1" "net_send" (func $send (param i32 i32 i32 i32) (result i64)))
  (memory 1)
  ;; POST, no secret, the URL, no headers, the body.
  (data (i32.const 0) "\03" "\ff\ff\ff\ff" "\24\00\00\00" "https://scores.example.com/v1/scores" "\00\00" "\03\00\00\00" "abc")
  ;; Returns the first byte of the body of the reply, or the error.
  (func (export "run") (result i64)
    (local $got i64)
    (local.set $got (call $send (i32.const 0) (i32.const 54) (i32.const 1024) (i32.const 64)))
    (if (result i64) (i64.lt_s (local.get $got) (i64.const 0))
      (then (local.get $got))
      (else (i64.load8_u offset=1024 (i32.const 8))))))
```

```json file=plugin.json
{
  "schema": "hematome.manifest/1",
  "net": {
    "allow": [
      {"scheme": "https", "host": "scores.example.com", "methods": ["POST"], "path_prefix": "/v1"}
    ]
  }
}
```

This page describes `main`, which has more than the published `v0.1.0-alpha.0`. Put the package `guide` into a clone of the repository, and add it to the members in `workspace.blood`. Then:

```console
$ wat2wasm plugin.wat
$ blood run guide
Ending.Returned { values: [Value.I64 { bits: 94 }] }
```

- `load` checks the module and its imports, and runs nothing. Do it when a plugin is installed, and keep the `Program` for many runs.
- Each `invoke` starts with a new instance. Nothing of one run gets to the next.
- An ending of the guest, also a trap, is an `Outcome`. The errors are mistakes of the module, the manifest or your program.
- `Program.start` and `Run.step` run a guest in slices, for a program with other work to do. [RFC-0014](../../docs/rfcs/RFC-0014-embedding-api-and-cli.md#library) describes this, and has layers that make a host fail on purpose.

## Sign with keys that are elsewhere

`Signer.HmacSha256` signs with a key that your program gave to hematome. To keep a key in another process or device, write a layer for `Signer`. It gets the index of the grant in the manifest and a message that was inspected:

```blood file=guide/signer.blood
namespace guide

pub layer Elsewhere: hematome.cap.Signer {
    fn sign(key: u32, message: [u8], max_signature: u32) -> Vec<u8> fails { hematome.cap.CapError } {
        // A grant without a key.
        if key != 0 { fail hematome.cap.CapError.Invalid }
        let signature = ask(message) ?? fail hematome.cap.CapError.Io
        if signature.len() > max_signature.to_u64() { fail hematome.cap.CapError.TooLarge }
        move signature
    }
}

/// The place where your program talks to the device. There is none here, so no message gets a signature.
priv fn ask(message: [u8]) -> Option<Vec<u8>> {
    let _ = message
    .None
}
```

- Provide it below `Secret.Policed`, which checks the grant and counts the uses.
- The manifest limits how many messages the guest can have signed, and how long they are. It does not limit what they mean.
- hematome does not know the key, so it cannot find it in a reply. A signer that returns its own key gives it to the guest.
- An adapter for [sanguine](https://github.com/AbdelStark/sanguine) is specified and not built. [Issue 74](https://github.com/AbdelStark/hematome/issues/74) says what it waits for.

## Models built with bloodtorch

[bloodtorch](https://github.com/AbdelStark/bloodtorch) computes with floating point. hematome refuses every module with floating point, so a plugin built with bloodtorch **does not load**, and there is no option that changes this.

Keep the model on the side of the host. Let your program call it in a transport, as `scored` does above, and let the guest send a request with the input. The manifest then says which guest may ask it, how long an input can be, and the transcript has each answer. The guest can also run elsewhere with a different transport, without a change.

The model is then part of your program, and not in the sandbox. Do this only with a model that you trust like your own code. Its answers can differ between machines, and a replay uses the recorded ones.
