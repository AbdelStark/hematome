# RFC-0005: Guest ABI

- Status: Accepted
- Authors: AbdelStark
- Created: 2026-12-30
- Target milestone: M3

## Summary

Guests import functions from one module named `hematome_v1`. Calls pass pointer and length pairs and return an `i64`. Each function belongs to one capability, and linking fails when that capability is not granted.

## Motivation

FR1 allows a guest to invoke only imports bound to active handlers and requires unbound imports to fail before instruction 0. The PRD does not define function names, signatures or encodings, and guest authors need a stable contract.

## Goals

- An author can write a guest in any language that emits Wasm 1.0 integer code.
- Linking decides authority once, from types and names alone.
- No call returns secret bytes or a host pointer.

## Non-Goals

- WASI or component-model compatibility.
- Asynchronous calls or callbacks into the guest.
- Open file or socket handles.

## Proposed Design

### Functions

All pointers and lengths are `i32` interpreted as unsigned. All results are `i64`: non-negative on success, or a code from [03-data-model](../spec/03-data-model.md#guest-error-codes).

| Name | Parameters | Result | Grant |
|---|---|---|---|
| `net_send` | `req, req_len, reply, reply_cap` | Reply bytes written | `net` |
| `fs_read` | `path, path_len, offset: i64, buf, cap` | Bytes read; 0 at end of file | `fs` |
| `fs_write` | `path, path_len, offset: i64, buf, len, flags` | Bytes written | `fs` |
| `fs_stat` | `path, path_len, out` | 0; writes 16 bytes | `fs` |
| `fs_list` | `path, path_len, start, buf, cap` | Bytes written | `fs` |
| `clock_now` | none | Nanoseconds | `clock` |
| `secret_open` | `name, name_len` | Handle, 0 or greater | `secret` |
| `secret_sign` | `handle, msg, msg_len, sig, sig_cap` | Signature length | `secret` |
| `fuel_remaining` | none | Fuel left | `fuel` with `readable` |

The exact Wasm type of each function is fixed by this table. `offset` is `i64`; everything else is `i32`.

`fs_write` flags: bit 0 creates the file, bit 1 truncates it first. Other bits must be zero. `fs_stat` writes `size: u64`, `kind: u32` (1 for file, 2 for directory) and a zero `u32`. `fs_list` writes entries in byte order of their names, each as `kind: u8`, `name_len: u16`, `name`. `start` is the number of entries to skip. The function writes only whole entries. If there is a next entry and `cap` is too small for it alone, the result is `TOO_LARGE`, because 0 means the end of the list.

### HTTP encoding

Request:

```
u8  method          1 GET, 2 HEAD, 3 POST, 4 PUT, 5 PATCH, 6 DELETE
u32 auth_handle     0xFFFFFFFF for none
u32 url_len, url
u16 header_count, then { u16 name_len, name, u32 value_len, value }*
u32 body_len, body
```

Reply:

```
u16 status
u16 header_count, then { u16 name_len, name, u32 value_len, value }*
u32 body_len, body
```

Header names in replies are lowercase and sorted by name and then by arrival order, so the encoding is deterministic for a given reply. Trailing bytes in a request are `INVALID`.

`auth_handle` asks the host to attach a credential. The guest never sees the resulting header ([RFC-0008](RFC-0008-secrets-and-signing.md)).

### Buffers

1. The machine checks every range before the capability layer runs. A bad range traps with code 4.
2. Requests are copied out of guest memory, so later guest writes cannot affect a checked request.
3. If the reply is larger than `reply_cap`, the result is `TOO_LARGE` and the guest buffer is unchanged.
4. A failed call changes no guest memory.
5. Input and output ranges may overlap. Output is written after the input was copied.

### Linking

For each import, in index order:

1. The module name must be `hematome_v1`; otherwise `UnknownModule`.
2. The field must be in the table; otherwise `UnknownImport`.
3. It must be a function with exactly the listed type; otherwise `ImportType`.
4. Its grant must exist in the manifest; otherwise `NotGranted`.

The first failure is reported. Imported memories, tables and globals fail at step 3 at the latest. A start function has no result, so none of these functions can be one, and a module that imports its start function fails at step 3 too. A guest that imports a function but never calls it still needs the grant. That is deliberate: a reader learns the module's maximum authority from its import list.

### Entry points

The host calls a named export with integer arguments. A guest returns at most one integer, as in Wasm 1.0. Larger output goes through a granted `Fs` path.

### Failure modes

| Failure | Response |
|---|---|
| Invalid range | Trap 4 |
| Request bytes do not follow the encoding | `INVALID`, recorded with reason 0 and an empty reply; no policy verdict applies |
| Well-encoded request with a bad URL, header or path | Policy denial with its reason code |
| Unknown flag bits, negative `offset` | `INVALID`. No service sees the call, so it is not recorded. Replay gets the same result from the arguments |
| Unknown handle | `INVALID` |

## Alternatives Considered

- **WASI preview 1.** Existing toolchains support it. Rejected: its descriptors and preopens differ from per-call grants, and most functions would be stubs.
- **One import module per capability.** Rejected: versioning five names is harder than versioning one, and the grant table already gives the mapping.
- **JSON requests.** Rejected: a parser inside the trust boundary and non-canonical input would complicate request digests.
- **Return codes through an out-pointer.** Rejected: one `i64` carries both cases without extra memory checks.
- **A `log` import.** Rejected: FR1 lists the five capabilities, and free-form guest text in host logs is what taint tracking is meant to prevent.

## Drawbacks

- Guests need a small binding layer, because no standard library targets this ABI.
- Path-based calls repeat path resolution on each read.

## Migration / Rollout

New functions may be added to `hematome_v1`. Changing an existing function requires `hematome_v2`.

## Testing Strategy

- One link test per rule and per table row, including an `i64` parameter where `i32` is expected.
- An ungranted import fails, and a start function that would write memory has not run.
- Range tests at the end of memory for every pointer parameter.
- `fs_list` over 1,000 entries with a small buffer returns every entry exactly once when `start` advances.
- Round-trip property test for request and reply codecs.

## Open Questions

None.

## References

- PRD FR1, FR3
- [RFC-0006](RFC-0006-capability-manifest-and-policy.md), [RFC-0007](RFC-0007-virtual-filesystem.md)
