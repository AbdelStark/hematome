# The manifest

A manifest is a JSON file that says what a guest may use. What it does not name does not exist for the guest: a module that imports a function without a grant does not link.

This page has an example for each capability, and a test runs them all. You need the command and `wat2wasm`, as in [Write a guest](guest.md). [Section 03 of the specification](../../docs/spec/03-data-model.md#capability-manifest) lists every field with its values and its default.

> [!WARNING]
> hematome is pre-alpha and is not a security boundary. Do not use it to isolate hostile code.

## The rules of the file

- `schema` is required, and everything else is optional.
- The manifest has names for directories and secrets, and not the directories and secrets. Whoever starts the run binds them. So a manifest that comes with a plugin cannot choose a path on your disk.
- An unknown field, a key that is there twice and a number that is no integer are errors. The message has the place:

```json file=typo.json
{"schema": "hematome.manifest/1", "clock": {"mod": "virtual"}}
```

```wat file=clock.wat
(module
  (import "hematome_v1" "clock_now" (func $now (result i64)))
  ;; Returns the time of the second call.
  (func (export "run") (result i64) (drop (call $now)) (call $now)))
```

```console
$ wat2wasm clock.wat
$ hematome run clock.wasm --manifest typo.json
hematome: the manifest is wrong at "$.clock[\"mod\"]": UnknownField
```

## Clock

```json file=clock.json
{
  "schema": "hematome.manifest/1",
  "clock": {"mode": "virtual", "start_ns": 5000, "tick_ns": 10}
}
```

```console
$ hematome run clock.wasm --manifest clock.json
i64:5010
```

A `virtual` clock starts at `start_ns` and moves by `tick_ns` with each call. It says nothing about the host, and it is the default. With `"mode": "quantized"`, the guest gets the time of the host, rounded down to a multiple of `quantum_ns`, which is at least one millisecond.

## Files

```json file=files.json
{
  "schema": "hematome.manifest/1",
  "fs": {
    "mounts": [
      {"guest": "/in", "source": "input"},
      {"guest": "/out", "source": "output", "write": true, "max_file_bytes": 1000}
    ]
  }
}
```

```wat file=files.wat
(module
  (import "hematome_v1" "fs_read" (func $read (param i32 i32 i64 i32 i32) (result i64)))
  (import "hematome_v1" "fs_write" (func $write (param i32 i32 i64 i32 i32 i32) (result i64)))
  (memory 1)
  (data (i32.const 0) "/in/name.txt")
  (data (i32.const 32) "/out/name.txt")
  (data (i32.const 64) "/in/../name.txt")
  ;; Copies up to 100 bytes. The flags 3 create the file and empty it.
  (func (export "run") (result i64)
    (call $write (i32.const 32) (i32.const 13) (i64.const 0) (i32.const 128)
      (i32.wrap_i64 (call $read (i32.const 0) (i32.const 12) (i64.const 0) (i32.const 128) (i32.const 100)))
      (i32.const 3)))
  (func (export "write_input") (result i64)
    (call $write (i32.const 0) (i32.const 12) (i64.const 0) (i32.const 128) (i32.const 1) (i32.const 0)))
  (func (export "leave") (result i64)
    (call $read (i32.const 64) (i32.const 15) (i64.const 0) (i32.const 128) (i32.const 100))))
```

```console
$ wat2wasm files.wat
$ mkdir input output
$ echo hematome > input/name.txt
$ hematome run files.wasm --manifest files.json --mount input=input --mount output=output
i64:9
$ cat output/name.txt
hematome
```

A folder is only for reading unless it has `"write": true`. A path with `..` is refused, wherever it leads:

```console
$ hematome run files.wasm --manifest files.json --mount input=input --mount output=output --entry write_input
trap 12 CapabilityDenied in function 3, instruction 6, byte 173
host call 0 was denied: FsWrite
$ hematome run files.wasm --manifest files.json --mount input=input --mount output=output --entry leave
trap 12 CapabilityDenied in function 4, instruction 5, byte 191
host call 0 was denied: FsTraversal
```

- Mounts do not nest, and each `guest` path matches only at a `/`. `/in` does not cover `/input`.
- A symbolic link in a mount is refused, even if it stays in the mount.
- `max_file_bytes` limits where a write may end. It does not limit reads.
- Writes stay if the run ends in a trap later. Mount an empty directory if you need all or nothing.

## Network

A request is allowed if one rule has its scheme, host, port, method and path. The host is compared exactly, and there are no wildcards.

```json file=net.json
{
  "schema": "hematome.manifest/1",
  "net": {
    "allow": [
      {"scheme": "https", "host": "api.example.com", "methods": ["GET"], "path_prefix": "/v1"}
    ]
  }
}
```

```wat file=net.wat
(module
  (import "hematome_v1" "net_send" (func $send (param i32 i32 i32 i32) (result i64)))
  (memory 1)
  ;; GET, no secret, the length of the URL, the URL, no headers, no body.
  (data (i32.const 0) "\01" "\ff\ff\ff\ff" "\22\00\00\00" "https://api.example.com/v1/status/" "\00\00" "\00\00\00\00")
  (data (i32.const 128) "\01" "\ff\ff\ff\ff" "\1b\00\00\00" "https://api.example.com/v10" "\00\00" "\00\00\00\00")
  (func (export "run") (result i64) (call $send (i32.const 0) (i32.const 49) (i32.const 1024) (i32.const 1024)))
  (func (export "other_path") (result i64) (call $send (i32.const 128) (i32.const 42) (i32.const 1024) (i32.const 1024))))
```

```console
$ wat2wasm net.wat
$ hematome run net.wasm --manifest net.json
i64:-6
$ hematome run net.wasm --manifest net.json --entry other_path
trap 12 CapabilityDenied in function 2, instruction 4, byte 112
host call 0 was denied: NetPath
```

The first request is allowed, and the result is `UNREACHABLE`, because the command has no network without `--live`. The second one is refused, because `/v1` covers `/v1` and `/v1/status`, and not `/v10`.

- With `--live`, the command prints the allowed hosts and warns that the TLS implementation is not audited.
- Redirects are not followed. The guest gets the reply and can send a new request, which is checked like the first.
- A host whose name leads to a private address is refused, unless `net` has `"allow_private_addresses": true`.
- URLs have a strict form. [RFC-0006](../../docs/rfcs/RFC-0006-capability-manifest-and-policy.md#network-policy) describes it, and the headers that a guest may not set.

## Secrets

A guest never gets a secret. It gets a handle, and the host uses the secret for it. A grant with `"use": "sign"` lets the guest sign messages:

```json file=sign.json
{
  "schema": "hematome.manifest/1",
  "secret": {"grants": [{"name": "webhook", "use": "sign", "max_uses": 1}]}
}
```

```wat file=sign.wat
(module
  (import "hematome_v1" "secret_open" (func $open (param i32 i32) (result i64)))
  (import "hematome_v1" "secret_sign" (func $sign (param i32 i32 i32 i32 i32) (result i64)))
  (memory 1)
  (data (i32.const 0) "webhook")
  (data (i32.const 16) "message")
  ;; Returns the length of the signature, which is then at 64.
  (func $once (export "run") (result i64)
    (call $sign (i32.wrap_i64 (call $open (i32.const 0) (i32.const 7)))
      (i32.const 16) (i32.const 7) (i32.const 64) (i32.const 32)))
  (func (export "twice") (result i64) (drop (call $once)) (call $once)))
```

```console
$ wat2wasm sign.wat
$ echo an-example-key-and-not-a-real-one > key
$ hematome run sign.wasm --manifest sign.json --secret-file webhook=key
i64:32
$ hematome run sign.wasm --manifest sign.json --secret-file webhook=key --entry twice
trap 12 CapabilityDenied in function 2, instruction 8, byte 133
host call 3 was denied: SecretUse
```

A grant with `"use": "bearer"` is a token for requests. The guest puts the handle into a request, and the host adds the header `authorization` after all checks. The grant names its hosts, and each needs a rule with `https`:

```json file=token.json
{
  "schema": "hematome.manifest/1",
  "net": {
    "allow": [
      {"scheme": "https", "host": "api.example.com", "methods": ["GET"], "path_prefix": "/"},
      {"scheme": "https", "host": "cdn.example.com", "methods": ["GET"], "path_prefix": "/"}
    ]
  },
  "secret": {"grants": [{"name": "api", "use": "bearer", "hosts": ["api.example.com"]}]}
}
```

```wat file=token.wat
(module
  (import "hematome_v1" "net_send" (func $send (param i32 i32 i32 i32) (result i64)))
  (memory 1)
  ;; The four bytes after the method are the handle 0, the first grant.
  (data (i32.const 0) "\01" "\00\00\00\00" "\18\00\00\00" "https://api.example.com/" "\00\00" "\00\00\00\00")
  (data (i32.const 128) "\01" "\00\00\00\00" "\18\00\00\00" "https://cdn.example.com/" "\00\00" "\00\00\00\00")
  (func (export "run") (result i64) (call $send (i32.const 0) (i32.const 39) (i32.const 1024) (i32.const 1024)))
  (func (export "other_host") (result i64) (call $send (i32.const 128) (i32.const 39) (i32.const 1024) (i32.const 1024))))
```

```console
$ wat2wasm token.wat
$ export API_TOKEN=an-example-token-and-not-a-real-one
$ hematome run token.wasm --manifest token.json --secret-env api=API_TOKEN
i64:-6
$ hematome run token.wasm --manifest token.json --secret-env api=API_TOKEN --entry other_host
trap 12 CapabilityDenied in function 2, instruction 4, byte 112
host call 0 was denied: SecretBinding
```

- A secret has 8 to 4,096 bytes. There are at most 16 grants.
- The command removes one line break at the end of a token. It uses a key for signing as it is, so the key above ends with the line break that `echo` wrote.
- `max_uses` counts the allowed calls that use the secret. It is 1,000 if you leave it out.
- The host looks for the secrets in what the guest sends and gets, and ends the run with trap 13 if it finds one. It knows some encodings and not all. A guest that computes on data with a secret in it can hide it. [Section 06](../../docs/spec/06-security.md#residual-exposure) lists what gets through.

## Fuel

Fuel is always counted. This section only lets the guest read how much is left:

```json file=fuel.json
{
  "schema": "hematome.manifest/1",
  "limits": {"fuel": 1000},
  "fuel": {"readable": true}
}
```

```wat file=fuel.wat
(module
  (import "hematome_v1" "fuel_remaining" (func $left (result i64)))
  (func (export "run") (result i64) (call $left)))
```

```console
$ wat2wasm fuel.wat
$ hematome run fuel.wasm --manifest fuel.json
i64:935
```

## Limits

`limits` has the fuel, the memory pages, the call depth, the value slots, the number of host calls and the size of the transcript. [How a run works](how-a-run-works.md#execute) explains them. `--fuel` can lower the fuel for one run, and cannot raise it:

```console
$ hematome run fuel.wasm --manifest fuel.json --fuel 10
trap 8 OutOfFuel in function 1, instruction 0, byte 65
$ hematome run fuel.wasm --manifest fuel.json --fuel 2000
hematome: --fuel is above the 1000 of the manifest
```

## What happens after a refusal

By default, a refused call ends the run with trap 12, as above. With `"on_denied": "errno"`, the guest gets `DENIED`, which is `-1`, and goes on. Use it for a guest that can do without the call.

```json file=errno.json
{
  "schema": "hematome.manifest/1",
  "on_denied": "errno",
  "net": {"allow": []}
}
```

```console
$ hematome run net.wasm --manifest errno.json
i64:-1
```

The empty `allow` list links the module and refuses every request. The guest does not learn the reason. A secret that is found in a request ends the run in both modes.
