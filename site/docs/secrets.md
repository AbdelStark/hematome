# Secrets and uninspected data

hematome keeps secrets from guests in two ways. The first one matters more:

1. **No function gives a guest a secret.** It gets a handle, and the host uses the secret. [The manifest](manifest.md#secrets) shows how.
2. **A scanner looks for secrets** in what a guest sends and in what it gets. This is for mistakes, such as a mounted file with a token in it.

A guest that already has a secret can get it past the scanner with any encoding that the scanner does not know. So the scanner is no reason to give a guest a file with a secret in it.

This page is for people who write layers or change hematome. The compiler enforces most of what it says, and a test checks that each misuse below is refused with the code that the page names.

> [!WARNING]
> hematome is pre-alpha and is not a security boundary. Do not use it to isolate hostile code.

## Three linear types

| Type | What it holds | How it ends |
|---|---|---|
| `Credential` | A secret | `Credential.scrub` overwrites it. `SecretSet.add` takes it over |
| `Tainted` | Bytes of a guest or a server that nothing has inspected | `inspect` makes it `Cleared`. `Tainted.discard` drops it and writes to the audit log |
| `Cleared` | Bytes in which the scanner found nothing | `Cleared.finish` |

They are linear: a program has to end each value exactly once. A normal value can be forgotten or used twice, and the compiler does not mind. With these, it does.

A correct use looks like this. `take_in` gives a secret to hematome, and `forward` is a small version of what `Net.Policed` does:

```blood file=guide/package.blood
Package { name: "guide", deps: [Dep { name: "hematome.taint" }, Dep { name: "hematome.cap" }], caps: [] }
```

```blood file=guide/right.blood
namespace guide

pub fn take_in(move token: Vec<u8>) -> hematome.taint.SecretSet fails { hematome.taint.BadSecret } {
    let secrets = hematome.taint.SecretSet.new()
    // If something below fails, this overwrites what the set holds.
    errdefer hematome.taint.SecretSet.scrub(move secrets)
    secrets.add(hematome.taint.Credential.from_bytes(move token), .Bearer)?
    move secrets
}

pub fn forward(move bytes: Vec<u8>, event: hematome.taint.AuditEvent) -> Vec<u8>
needs { hematome.taint.Vault, hematome.taint.Audit, hematome.cap.NetTransport } fails { hematome.taint.Leak, hematome.cap.CapError } {
    let request = hematome.taint.inspect(hematome.taint.Tainted.from_guest(move bytes), event)?
    hematome.cap.NetTransport.send(move request, 1024)?
}
```

```console
$ blood check guide
ok: check
```

## What the compiler refuses

Send bytes that nothing has inspected (`type_mismatch`):

```blood refused=type_mismatch
pub fn send(move request: hematome.taint.Tainted) -> Vec<u8> needs { hematome.cap.NetTransport } fails { hematome.cap.CapError } {
    hematome.cap.NetTransport.send(move request, 1024)?
}
```

Say that they were inspected (`privacy_violation`):

```blood refused=privacy_violation
pub fn trust(move bytes: Vec<u8>) -> hematome.taint.Cleared {
    hematome.taint.Cleared { bytes: move bytes }
}
```

Forget a request, so that the audit log does not have it (`linear_not_consumed`):

```blood refused=linear_not_consumed
pub fn ignore(move bytes: Vec<u8>) {
    let request = hematome.taint.Tainted.from_guest(move bytes)
}
```

Forget a secret, so that it stays in memory (`linear_not_consumed`):

```blood refused=linear_not_consumed
pub fn forget(move token: hematome.taint.Credential) {
}
```

Copy a secret (`not_copyable`):

```blood refused=not_copyable
pub fn copy(token: hematome.taint.Credential) -> hematome.taint.Credential {
    token.clone()
}
```

Print one (`trait_impl`):

```blood refused=trait_impl
pub fn describe(token: hematome.taint.Credential) -> str {
    "the token is $token"
}
```

`Tainted.peek_uninspected` and `Cleared.view` give access to the bytes. The first one is for the policy, which has to read a request to decide about it. A gate in CI lets only the package `cap` call it. It does not check your program.

These types find mistakes of someone who writes a layer. They do not stop someone who wants to get around them, and the ownership checker of the pinned compiler has known gaps.

## What the scanner finds

It finds a secret as it is, reversed, in hexadecimal, in Base64, with percent escapes and with the escapes of JSON, also with common separators. It cannot look into compressed data, so with a `secret` section a compressed reply is the error `IO`. A match ends the run with trap 13, also with `"on_denied": "errno"`. [RFC-0009](../../docs/rfcs/RFC-0009-linear-taint-and-scanner.md#scanner) has the exact list.

It does not find:

- a secret in any other encoding, encrypted, or split over several requests,
- a secret that a guest reads from a file in parts that are shorter than the secret,
- a secret that no grant of the manifest names, because the scanner does not know it,
- what a guest says with the time, the order or the number of its requests.

The scanner also tells something. A run that ends with trap 13 tells the author of the guest that the data had a secret in it. Without a `secret` section, there is nothing to compare with, and no such signal.

[Section 06 of the specification](../../docs/spec/06-security.md#residual-exposure) has the whole list of what gets through.
