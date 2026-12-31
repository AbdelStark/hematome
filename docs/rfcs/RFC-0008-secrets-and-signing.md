# RFC-0008: Secrets and Signing

- Status: Accepted
- Authors: AbdelStark
- Created: 2026-12-30
- Target milestone: M3

## Summary

A guest refers to a secret by a small integer handle. The host uses the secret on the guest's behalf in two ways: attaching a bearer credential to an allowed request, and signing a message. A `Signer` service lets an external library, such as sanguine, hold the key itself.

## Motivation

PRD section 2 defines a `Secret` effect "exposing opaque handle-based signing/auth operations (including delegating signing to sanguine handlers) so raw secret bytes never enter guest linear memory". FR4 repeats the memory requirement.

## Goals

- No guest-visible operation returns credential bytes (INV-SEC-1).
- A secret can be used only in the way and with the hosts its grant names.
- Keys held by an external signer never pass through hematome.

## Non-Goals

- Key generation, storage or rotation.
- Protecting a secret from the embedder.
- Restricting what a granted signature means.

## Proposed Design

### Grants

| Field | Meaning |
|---|---|
| `name` | Name the guest passes to `secret_open` |
| `use` | `bearer` or `sign` |
| `hosts` | For `bearer`: the hosts it may be sent to; each must appear in a `net` rule with scheme `https` |
| `max_message_bytes` | For `sign`: default 65,536 |
| `max_uses` | Default 1,000 |

A secret with two uses needs two grants with different names. Plain `http` is refused for bearer use, also for a host that has an `http` rule as well. There is no exception for `localhost`, because tests use the mock transport.

The use count is the only policy state. `Net.Policed` counts the uses of `bearer` grants and `Secret.Policed` those of `sign` grants. The counts start when the layer is provided, so an embedder provides both layers anew for each run. A denied call is not a use. An allowed one is, even if nobody answers it. The count covers the guest's own allowed calls, so it is a function of the call history and reveals nothing about the host.

### Handles

`secret_open` returns the index of the grant in the manifest. Handles are not random. Their value reveals nothing the manifest author did not decide, and randomness would break replay. An unknown name gives `NOT_FOUND`. A manifest author who considers names sensitive should use neutral ones.

### Bearer attachment

1. The guest places a handle in `auth_handle`.
2. The policed layer checks the network policy first, then the grant: wrong use gives `SecretUse`, and a host outside `hosts` gives `SecretBinding`.
3. The request is inspected without the credential.
4. The cleared request and the handle index go to the transport, which asks the vault to write `authorization: Bearer <secret>` into its output buffer.
5. The buffer is overwritten after sending.

The transcript records the guest's request, including the handle, and never the attached header.

### Vault

```blood
namespace hematome.taint

pub enum CredentialUse { Bearer, Sign }
pub struct BadSecret { pub index: u32 }
pub linear struct SecretSet { .. }
pub fn SecretSet.new() -> SecretSet
pub fn SecretSet.add(mut set: SecretSet, move credential: Credential, use_for: CredentialUse) -> () fails { BadSecret }
pub fn SecretSet.scrub(move set: SecretSet) -> ()

pub service Vault {
    fn leaks(data: [u8]) -> bool;
    fn attach(index: u32, mut out: Vec<u8>) -> bool;
    fn hmac_sha256(index: u32, message: [u8], mut tag: [u8]) -> bool;
}
pub layer Vault.Held(move secrets: SecretSet): Vault { .. }
pub layer Vault.Empty: Vault { .. }
```

`attach` exists so that a transport can send the credential. It is the one operation that copies secret bytes out of the vault. The purity gate allows calls to it only from the package `host`.

`Vault.Held` consumes the linear credentials when the run settles and overwrites their buffers. If the manifest has no `secret` section, the policed layers use `Vault.Empty` for their scans, whatever the embedder supplied.

A secret must have between 8 and 4,096 bytes and contain only visible ASCII when its use is `bearer`. Shorter values would make the scanner match ordinary data. `SecretSet.add` checks this, and refuses a 17th credential. The set has the credentials in the order of the grants.

`attach` works only for a `bearer` credential, and `hmac_sha256` only for a `sign` credential. The policed layer checks the use first. The vault checks it again, because a signing key can contain a line break, which would add a header to the request.

### Signer

```blood
namespace hematome.cap

pub service Signer {
    fn sign(key: u32, message: [u8], max_signature: u32) -> Vec<u8> fails { CapError };
}
```

| Layer | Package | Key location |
|---|---|---|
| `Signer.HmacSha256` | `cap` | hematome vault |
| `Signer.None` | `cap` | none; returns `INVALID` |
| `bridge.SanguineSigner`, planned in [#74](https://github.com/AbdelStark/hematome/issues/74) | `bridge` | inside sanguine |

The service takes an index, not key material. An external signer maps the index to its own key. This keeps the contract independent of sanguine's types, which are not in a release yet. Stateful signature schemes keep their own counter and choose their own fallback; hematome treats every signature as opaque bytes.

The doc comment of `Signer` is the contract for the author of a signer: an index without a key is `INVALID`, a signature that does not fit is `TOO_LARGE` and may still advance the state, and any other failure is `IO`. `signer_suite` in `cap/signer_tests.blood` checks it for each signer in this repository.

The scanner knows only the keys of the vault. If an external signer puts its own key into a signature, nothing here notices.

Signatures are recorded in the transcript as replies, so replay needs neither the key nor the signer.

### Failure modes

| Failure | Response |
|---|---|
| Secret named in the manifest but not supplied | Startup error |
| Secret too short or malformed | Startup error that names the grant index only |
| `max_uses` reached | Denied with `SecretUse` |
| External signer fails | `IO` |
| Signature longer than the buffer | `TOO_LARGE`; the use still counts |

## Alternatives Considered

- **Placeholder substitution.** The guest writes `{{secret}}` and the host replaces it. Popular in proxies. Rejected: the guest controls the position, so a secret could be placed in a URL or body.
- **Pass the credential to the signer on each call.** Rejected: it would copy key material out of the vault for each signature and could not support signers that own their keys.
- **Random handles.** Rejected as described above.

## Drawbacks

- Only bearer headers are supported. API keys in custom headers need a later grant type.
- `attach` is a deliberate hole that is guarded by a text gate and review.

## Migration / Rollout

`HmacSha256` ships in M3. The sanguine bridge is an M4 item and depends on a sanguine release that builds on the pinned compiler. A contract test with a stub external signer lands in M3, so the bridge is not on the critical path.

## Testing Strategy

- After every escape-suite run, search guest memory, transcript, report and audit log for each canary secret in raw, hex and base64 form.
- Bearer to an unlisted host gives `SecretBinding`, and the mock transport sees no request.
- A signing handle used as `auth_handle` gives `SecretUse`.
- `HmacSha256` matches RFC 4231 test vectors.
- Refusal cases: print, clone, or read a field of a `Credential`; drop one without scrubbing.
- A stub signer that holds its own key signs through the service, and the run replays without it.

## Open Questions

- **OPEN QUESTION (owner: AbdelStark, resolve before the M4 bridge issue starts):** which sanguine scheme and message format the bridge exposes first. The `Signer` contract does not depend on the answer.

## References

- PRD section 2, `Secret`; FR4
- [RFC-0009](RFC-0009-linear-taint-and-scanner.md)
- RFC 4231, HMAC-SHA test vectors
