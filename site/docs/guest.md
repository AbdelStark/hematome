# Write a guest

A guest is a WebAssembly module with integer code. Any language that can produce one will do. This page uses the text format, so that nothing is hidden. It needs `wat2wasm` from WABT 1.0.42, and the command:

```sh
blood build hematome.cli.main --release -o hematome
```

The examples call it as `hematome`, so put it on your `PATH`. A test runs every example on this page and compares the output.

> [!WARNING]
> hematome is pre-alpha and is not a security boundary. Do not use it to isolate hostile code.

## Compute something

The host calls one exported function. It takes integers and returns at most one.

```wat file=double.wat
(module
  (func (export "run") (param i32) (result i32)
    (i32.mul (local.get 0) (i32.const 2))))
```

Each run needs a manifest. This one grants nothing:

```json file=none.json
{"schema": "hematome.manifest/1"}
```

```console
$ wat2wasm double.wat
$ hematome run double.wasm --manifest none.json --arg i32:21
i32:42
```

## Ask the host for something

A guest reaches the host only through functions that it imports from the module `hematome_v1`. This one reads a file. It passes pointers into its own memory, which are `i32`, and gets an `i64`.

```wat file=lines.wat
(module
  (import "hematome_v1" "fs_read"
    (func $fs_read (param $path i32) (param $path_len i32) (param $offset i64) (param $buf i32) (param $cap i32) (result i64)))
  (memory (export "memory") 1)
  (data (i32.const 0) "/data/words.txt")

  ;; Returns how many lines the file has, or a negative error code.
  (func (export "run") (result i64)
    (local $offset i64) (local $got i64) (local $i i32) (local $lines i64)
    (loop $chunks
      (local.set $got
        (call $fs_read (i32.const 0) (i32.const 15) (local.get $offset) (i32.const 1024) (i32.const 512)))
      (if (i64.lt_s (local.get $got) (i64.const 0)) (then (return (local.get $got))))
      ;; 0 is the end of the file.
      (if (i64.eqz (local.get $got)) (then (return (local.get $lines))))
      (local.set $i (i32.const 0))
      (loop $bytes
        (if (i32.eq (i32.load8_u offset=1024 (local.get $i)) (i32.const 10))
          (then (local.set $lines (i64.add (local.get $lines) (i64.const 1)))))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br_if $bytes (i32.lt_u (local.get $i) (i32.wrap_i64 (local.get $got)))))
      (local.set $offset (i64.add (local.get $offset) (local.get $got)))
      (br $chunks))
    (unreachable)))
```

`inspect` says what a module needs, without running it:

```console
$ wat2wasm lines.wat
$ hematome inspect lines.wasm
module 201 bytes, SHA-256 9447d0e43f71dc4d739613dc1420da0e394dcce263adf5e6a07e102f40d890d8
import "hematome_v1" "fs_read" function (i32, i32, i64, i32, i32) -> (i64), needs fs
export "memory" memory
export "run" function () -> (i64)
memory 1 or more pages
```

With a manifest that does not grant files, the module does not link, and none of it runs:

```console
$ hematome run lines.wasm --manifest none.json
hematome: the module imports "hematome_v1" "fs_read", and the manifest does not grant fs
```

This manifest grants the folder `/data`. The name `words` stands for a directory that you choose when you run it:

```json file=words.json
{
  "schema": "hematome.manifest/1",
  "fs": {"mounts": [{"guest": "/data", "source": "words"}]}
}
```

```console
$ mkdir words
$ printf 'one\ntwo\nthree\n' > words/words.txt
$ hematome run lines.wasm --manifest words.json --mount words=words
i64:3
```

## Handle errors

A result below 0 is an error of the host, such as `-3` for a file that does not exist:

```console
$ rm words/words.txt
$ hematome run lines.wasm --manifest words.json --mount words=words
i64:-3
```

| Value | Name | Value | Name |
|---|---|---|---|
| -1 | `DENIED` | -6 | `UNREACHABLE` |
| -2 | `INVALID` | -7 | `IO` |
| -3 | `NOT_FOUND` | -8 | `EXISTS` |
| -4 | `TOO_LARGE` | -9 | `NOT_DIR` |
| -5 | `TIMEOUT` | -10 | `IS_DIR` |

A call that failed has changed nothing in the memory of the guest.

If the policy refuses a call, the run ends with trap 12, unless the manifest says `"on_denied": "errno"`. The guest then gets `DENIED`, and no reason. [The manifest](manifest.md#what-happens-after-a-refusal) shows both.

A pointer or length that leaves the memory of the guest is always a trap, as for a load or a store.

## All functions

This module imports each function with its exact type. Another type does not link.

```wat file=all.wat
(module
  (import "hematome_v1" "net_send" (func (param $req i32) (param $req_len i32) (param $reply i32) (param $reply_cap i32) (result i64)))
  (import "hematome_v1" "fs_read" (func (param $path i32) (param $path_len i32) (param $offset i64) (param $buf i32) (param $cap i32) (result i64)))
  (import "hematome_v1" "fs_write" (func (param $path i32) (param $path_len i32) (param $offset i64) (param $buf i32) (param $len i32) (param $flags i32) (result i64)))
  (import "hematome_v1" "fs_stat" (func (param $path i32) (param $path_len i32) (param $out i32) (result i64)))
  (import "hematome_v1" "fs_list" (func (param $path i32) (param $path_len i32) (param $start i32) (param $buf i32) (param $cap i32) (result i64)))
  (import "hematome_v1" "clock_now" (func (result i64)))
  (import "hematome_v1" "secret_open" (func (param $name i32) (param $name_len i32) (result i64)))
  (import "hematome_v1" "secret_sign" (func (param $handle i32) (param $msg i32) (param $msg_len i32) (param $sig i32) (param $sig_cap i32) (result i64)))
  (import "hematome_v1" "fuel_remaining" (func (result i64)))
  (memory 1)
  (func (export "run")))
```

```console
$ wat2wasm all.wat
$ hematome inspect all.wasm
module 312 bytes, SHA-256 05659d26d150d1cedb889b69c083b4b19181af1c8ae4f3d0d2f6f58cd878fb2a
import "hematome_v1" "net_send" function (i32, i32, i32, i32) -> (i64), needs net
import "hematome_v1" "fs_read" function (i32, i32, i64, i32, i32) -> (i64), needs fs
import "hematome_v1" "fs_write" function (i32, i32, i64, i32, i32, i32) -> (i64), needs fs
import "hematome_v1" "fs_stat" function (i32, i32, i32) -> (i64), needs fs
import "hematome_v1" "fs_list" function (i32, i32, i32, i32, i32) -> (i64), needs fs
import "hematome_v1" "clock_now" function () -> (i64), needs clock
import "hematome_v1" "secret_open" function (i32, i32) -> (i64), needs secret
import "hematome_v1" "secret_sign" function (i32, i32, i32, i32, i32) -> (i64), needs secret
import "hematome_v1" "fuel_remaining" function () -> (i64), needs fuel
export "run" function () -> ()
memory 1 or more pages
```

| Function | Result | Note |
|---|---|---|
| `net_send` | Bytes of the reply | The request and the reply have a [binary form](../../docs/rfcs/RFC-0005-guest-abi.md#http-encoding) |
| `fs_read` | Bytes read, 0 at the end | |
| `fs_write` | Bytes written | `flags`: 1 creates the file, 2 empties it first, 3 does both |
| `fs_stat` | 0 | Writes 16 bytes: the size as `u64`, 1 for a file or 2 for a directory as `u32`, and a zero `u32` |
| `fs_list` | Bytes written, 0 at the end | Each entry: the kind as `u8`, the length of the name as `u16`, the name. `start` is the number of entries to skip |
| `clock_now` | Nanoseconds | |
| `secret_open` | A handle for a name | Never the secret |
| `secret_sign` | Length of the signature | HMAC-SHA-256 with the command |
| `fuel_remaining` | Fuel left | The call itself costs fuel |

A reply that does not fit the buffer is `TOO_LARGE`. All numbers in memory are little-endian. [RFC-0005](../../docs/rfcs/RFC-0005-guest-abi.md) has every rule.

## What a guest cannot use

- **Floating point.** A module with an `f32` or `f64` does not load, even if it never uses it.
- **WASI**, or any import that is not in the table above. A module for WASI does not link.
- **Newer WebAssembly**, such as SIMD, threads, bulk memory and sign extension. Many compilers turn some of it on by default, so tell yours to produce the first version.
- **More than its limits.** [How a run works](how-a-run-works.md) has the costs and the limits.
