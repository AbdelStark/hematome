# RFC-0006: Capability Manifest and Policy

- Status: Accepted
- Authors: AbdelStark
- Created: 2026-12-30
- Target milestone: M3

## Summary

A strict JSON manifest lists every grant. A pure function turns a request and the manifest into a verdict before any host access. The default is denial. This RFC covers the manifest, the network policy and the clock; the filesystem and secrets have their own RFCs.

## Motivation

PRD section 2 requires "explicit method, host, path-prefix, and payload-size allowlists (plus dry-run mock handlers)" for `Net`, and "deterministic virtual timestamps (or coarse quantized time)" for `Clock`. The developer docs must cover "capability manifest syntax". FR7 requires a proof about denied calls, which needs verdicts to be independent of host state.

## Goals

- A reviewer can read one file and know a plugin's maximum authority.
- Verdicts never depend on host state (INV-CAP-2).
- Ambiguous input is rejected, not interpreted.

## Non-Goals

- Interactive permission prompts.
- Rate limiting by wall-clock time.
- Content policy beyond size and credential scanning.

## Proposed Design

### Manifest schema

```json
{
  "schema": "hematome.manifest/1",
  "on_denied": "trap",
  "limits": {"fuel": 100000000, "max_memory_pages": 256},
  "net": {
    "allow": [
      {
        "scheme": "https",
        "host": "api.example.com",
        "port": 443,
        "methods": ["GET", "POST"],
        "path_prefix": "/v1/",
        "max_request_bytes": 65536,
        "max_reply_bytes": 1048576,
        "timeout_ms": 10000
      }
    ],
    "allow_private_addresses": false
  },
  "fs": {"mounts": [{"guest": "/data", "source": "fixtures", "write": false, "max_file_bytes": 1048576}]},
  "clock": {"mode": "virtual", "start_ns": 0, "tick_ns": 1000000},
  "secret": {"grants": [{"name": "api", "use": "bearer", "hosts": ["api.example.com"]}]},
  "fuel": {"readable": false}
}
```

- `schema` is required. Everything else is optional.
- An absent section means that the capability is not granted, and imports that need it fail to link. An empty `allow` list links but denies every request.
- [Section 03](../spec/03-data-model.md#capability-manifest) has a table of all fields with their values and defaults.
- `limits` accepts the fields of `Limits` ([03-data-model](../spec/03-data-model.md#run-limits)). `cap` has its own type for them, `RunLimits`, because it does not depend on `vm`. CLI flags may lower a limit but not raise it.
- Within a rule, `scheme`, `host`, `methods` and `path_prefix` are required. `port` defaults to 443 for `https` and 80 for `http`. The size and time fields default to the values shown.
- Unknown fields, duplicate keys, and non-integer numbers fail with the JSON path of the problem. The standard JSON decoder's treatment of duplicates is not relied on: the manifest reader walks the key list and rejects repeats itself.
- The file may be at most 1 MiB.

The manifest hash in transcripts is the SHA-256 of a canonical re-encoding with sorted keys and all defaults written out. Two files that mean the same thing hash equally. In particular, `methods` and `hosts` are sets and are written in byte order, and an absent `fuel` or `limits` section is written with its defaults. The order of rules, mounts and grants stays, because the handle of a secret is the index of its grant.

### Network policy

The URL parser accepts a narrow grammar and rejects everything else with `NetUrl`:

- `http` or `https`, in lowercase.
- A host of lowercase ASCII letters, digits, `-` and `.`, or an IPv4 dotted quad with no leading zeros. No user information, no trailing dot, no empty label. Internationalized names must arrive in ASCII form. A label has at most 63 bytes and a host 253. If the last label is a number or starts with `0x`, the host must be a dotted quad, because a resolver may read `127.1` as an address. IPv6 literals are not supported in v0.1.
- An optional decimal port from 1 to 65535, without leading zeros.
- A path that starts with `/` and has only the characters that RFC 3986 allows in a path. Percent escapes must be well formed. An escape that decodes to `/`, `\`, `.` or a control byte is rejected, and so is any `.` or `..` segment, also with parameters, as in `..;a=b`, because some servers remove parameters before they resolve the dots. No normalization happens, so the checked path is the sent path.
- An optional query with the characters that RFC 3986 allows and well-formed escapes. No fragment.

A rule matches when scheme, host, port and method are equal and the path starts with `path_prefix`. A prefix must begin with `/`. It matches at a segment boundary: `/v1` matches `/v1` and `/v1/x`, not `/v10`. Host matching is exact; wildcards are not supported.

Header names must be HTTP tokens, and values must be visible ASCII, space or tab. The guest may not set `host`, `content-length`, `transfer-encoding`, `connection`, `proxy-authorization`, `authorization`, `cookie`, `te`, `trailer`, `upgrade` or `expect`; these give `NetHeader`, in uppercase and lowercase.

Checks run in this order, and the first failure is the verdict: URL grammar, scheme, host, port, method, path, headers, request size. With several rules, a check fails if no rule passes it together with all checks before it. A request is allowed if one rule passes all checks. One check comes before these: a request that is larger than the limit of every rule is `NetRequestSize`, and its text is not read, because the guest pays far less for those bytes than it costs to check them.

A path is compared as it was sent. `/%761` does not match the prefix `/v1`, although a server may read it as the same path.

### Host-side network checks

These need host state, so they are errors rather than verdicts. They apply only to requests that the policy allowed, so INV-CAP-2 holds.

- After name resolution, a private, loopback, link-local or multicast address fails with `UNREACHABLE` unless `allow_private_addresses` is true. The connection must use the address that was checked. One such address in the answer is enough to refuse the host.
- If the manifest has a `secret` section, a reply with a `content-encoding` other than `identity` is `IO`, because the scanner cannot look into it.
- Redirects are not followed. The guest receives the 3xx reply and may send a new request, which is checked from the beginning.
- The transport stops reading at the lower of `max_reply_bytes` and `reply_cap` and returns `TOO_LARGE`. The limit is for the encoded reply, so it includes the headers.
- `timeout_ms` limits the whole exchange. The name lookup of the operating system cannot be interrupted, so it can take longer, and the timeout applies when it returns.
- A name without an address, a refused connection and a failed TLS handshake are `UNREACHABLE`. A connection that breaks and a reply that is not HTTP are `IO`.
- The client adds `Host`, `Connection` and `Content-Length`, and `User-Agent`, `Accept` and `Content-Type` if the guest does not set them. If a server closes the connection before it answers a `GET` or `HEAD`, the client sends the request once more, within the same timeout.

### Clock

| Mode | `clock_now` returns |
|---|---|
| `virtual` | `start_ns + n * tick_ns` for the n-th call, starting at n = 0 |
| `quantized` | Host wall-clock nanoseconds rounded down to `quantum_ns`, at least 1,000,000 |

`virtual` is the default mode. In `quantized` mode the layer never returns a value lower than an earlier one in the same run. Replay uses recorded values. In both modes the time stays at most 2^63 - 1, because `clock_now` returns an `i64` and a guest takes a negative one for an error.

`Clock.Policed` computes virtual time itself and does not ask its source. A manifest with `virtual` thus never gives the time of the host, whatever source the embedder has chosen.

### Interfaces

```blood
namespace hematome.cap

pub fn Manifest.parse(bytes: [u8]) -> Manifest fails { ManifestError }
pub fn Manifest.canonical(m: Manifest) -> Vec<u8>
pub fn check_net(m: Manifest, request: NetRequest) -> Reason
pub fn net_rule(m: Manifest, request: NetRequest) -> Option<view NetRule>
pub fn check_fs(m: Manifest, request: FsRequest) -> Reason
```

The `check_*` functions have no `needs` row, so the compiler guarantees they read no host state.

### Layers

| Layer | Behavior |
|---|---|
| `Net.DenyAll` | Denies every call |
| `Net.Policed` | Checks policy, inspects, forwards to `NetTransport`, inspects the reply |
| `NetTransport.Mock` | Answers from a fixed list of request and reply pairs; an unlisted request gives `UNREACHABLE` |
| `NetTransport.Canned(replies, next)` | Answers with a list of replies in their order, whatever the requests are. The caller keeps the position |
| `NetTransport.Logged` | Adds each request that gets this far to a log, and forwards it |
| `host.HttpTransport(manifest)` | Live HTTP/1.1 through the first-party `http` package; sends only what a rule allows, with the limits of that rule |
| `Secret.Policed(manifest)` | Gives handles, checks and counts the uses of keys, forwards to `Signer`, inspects the signature |
| `Clock.Policed(manifest)` | Virtual time, or the time of `ClockSource` rounded down |
| `host.WallClock` | The clock of the host, for `quantized` |
| `ClockSource.Virtual(start_ns, tick_ns)` | A source that counts, for programs without a clock and for tests |

### Failure modes

| Failure | Response |
|---|---|
| Manifest error | Load stops; the CLI exits 3 |
| Timeout | `TIMEOUT` |
| Mount source missing | Startup error before the guest runs |

## Alternatives Considered

- **TOML or a Blood-native config.** More pleasant to write. Rejected: the browser, the CLI and tests all need the format, `std` already parses JSON, and the core may use only `std`.
- **Wildcard hosts.** Convenient. Rejected for v0.1: `*.example.com` often covers user-controlled subdomains.
- **Normalize URLs, then match.** This is what general clients do. Rejected: the checker and the client may normalize differently, and that difference is a known bypass class.
- **Follow redirects and check each hop.** Rejected: the transcript would then hide intermediate requests from replay.

## Drawbacks

- Strict URLs reject some legitimate requests, such as paths with an encoded slash.
- JSON has no comments.

## Migration / Rollout

Readers reject any other `schema` value. A new version ships with a converter in the CLI.

## Testing Strategy

- A table of at least 60 URLs with expected reasons, covering case changes, user information, `127.1`, octal and hexadecimal addresses, `%2e%2e`, `%2f`, a backslash, a trailing dot, an empty port and `/v10` against `/v1`.
- Property: `check_net` returns `Allowed` only if an independent reference matcher agrees.
- Duplicate keys at each nesting level are rejected.
- Canonical form is idempotent and independent of key order.
- A loopback server that redirects proves that the redirect is not followed. A resolver stub that returns 169.254.169.254 gives `UNREACHABLE`.

## Open Questions

None. The question whether the first-party `http` client connects to exactly the address that it checked is resolved: it does. It resolves the name once, refuses the host if one of the addresses is private, and connects to addresses of that answer only. A test in `host` with a resolver that changes its answer checks this, so a new version of the client cannot change it unnoticed.

## References

- PRD section 2, `Net` and `Clock`
- [RFC-0005](RFC-0005-guest-abi.md), [RFC-0007](RFC-0007-virtual-filesystem.md), [RFC-0008](RFC-0008-secrets-and-signing.md)
