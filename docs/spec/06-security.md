# 06. Security

## Status

v0.1 is a pre-production release on a pre-alpha compiler. Do not use it as the only barrier between a hostile tenant and valuable data. For defense against a determined attacker, run hematome inside an OS-level sandbox.

## Assets

| ID | Asset |
|---|---|
| A1 | Host credentials |
| A2 | Host files and network position |
| A3 | Host memory and control flow |
| A4 | Host CPU time and memory |
| A5 | Integrity of transcripts used as evidence |

## Attackers

- **Guest author.** Controls every byte of the module and knows the hematome source.
- **Remote peer.** Controls replies from an allowed host.
- **Transcript editor.** Supplies a crafted transcript.
- **Link author.** Supplies a crafted demo URL.

The embedder, the manifest author, the operating system, the Blood compiler and its standard library are trusted.

## Threats and controls

| Threat | Asset | Control | Reference |
|---|---|---|---|
| Malformed module corrupts the decoder | A3 | Bounds-checked reader, structural limits, fuzzing | RFC-0002 |
| Out-of-bounds load or store | A3 | One checked access path; model theorem T3 | RFC-0003 |
| Indirect call to a wrong-typed function | A3 | Runtime signature check | RFC-0003 |
| Infinite loop | A4 | Fuel | RFC-0004 |
| Zip-bomb style allocation or large local frames | A4 | Page, slot and depth limits; locals cost fuel | RFC-0004 |
| Host call that is cheap for the guest but costly for the host | A4 | Payload-based fuel, call limit, size caps, timeouts | RFC-0004, RFC-0006 |
| Undeclared host access | A2 | Link-time rejection | RFC-0005 |
| Path traversal, symlink escape | A2 | Lexical rules, descriptor-relative no-follow walk | RFC-0007 |
| Request to an internal service through an allowed name | A2 | Private address refusal after resolution | RFC-0006 |
| Redirect to another host | A2 | Redirects are returned to the guest, not followed | RFC-0006 |
| Header injection | A1, A2 | Header grammar check; reserved names refused | RFC-0006 |
| Secret read by the guest | A1 | Opaque handles; no import returns secret bytes | RFC-0008 |
| Server echoes the injected credential | A1 | Inbound scan before the guest sees the reply | RFC-0009 |
| Secret sent in an encoded form | A1 | Outbound scan with common encodings | RFC-0009 |
| Scanner used as an oracle | A1 | A match always traps | [04-error-model](04-error-model.md#denial-modes) |
| Denial reveals whether a private file exists | A2 | Verdicts computed before any host access | INV-CAP-2, T4 |
| Edited transcript | A5 | Checksum detects corruption; see residual exposure | RFC-0010 |
| Crafted link runs attacker code | A2 | Links carry a scenario id, never a module | RFC-0013 |

## Secrets handling

1. A secret enters through the embedder and becomes a linear `Credential` immediately.
2. The vault loads only secrets that the manifest binds to a use. If the `Secret` capability is absent, the vault is empty and the scanner has nothing to compare. A denied secret therefore cannot influence the run.
3. The CLI reads secrets from an environment variable or a file named on the command line. It never accepts a secret value as an argument, because arguments are visible to other processes.
4. The vault overwrites credential buffers when the run settles. Copies made by the runtime, by registers or by the operating system are not covered. A Blood trap skips cleanup handlers, so a defect can leave a credential in memory until the process exits.

## Dependence on the compiler

Blood documents that its ownership checker still accepts some unsafe programs, and that its cryptography is unaudited. The consequences are:

- Linearity is one layer. Runtime inspection and the canary scan in the escape suite check the same property independently.
- Compiler refusals are pinned by tests that name the expected diagnostic, so a regression in the compiler fails CI.
- SHA-256 from `std.crypto` identifies content. HMAC-SHA-256 is a demonstration signer. Neither is presented as audited.
- The live HTTPS transport uses an unaudited TLS implementation, and the CLI says so when a live run starts.

## Residual exposure

- **Arbitrary encodings.** A guest that somehow obtained secret material could encrypt or split it, and the scanner would miss it. The control that matters is that no import returns secret material.
- **Credentials in mounted files or replies.** The scanner compares each answer on its own. A guest that reads a file in parts shorter than a credential gets the credential past it. An embedder must not mount a directory that holds a credential of the run.
- **Granted signing.** A guest with a signing grant can obtain signatures on any message within its size limit. The manifest bounds count and size, not meaning.
- **Covert channels.** A guest can encode data it was allowed to read in the timing, order or content of allowed requests.
- **Side channels.** Microarchitectural leakage is out of scope.
- **Transcript forgery.** The checksum is not a signature. Someone who can replace the file can create a consistent false one. Evidence use requires signing the file externally.
- **Cost of a replay.** A transcript has its own limits. A crafted one can make a replay use as much memory and time as the machine allows.
- **Model gap.** The proofs describe the Lean model. The Blood implementation is tested against it, not verified.

## Supply chain

- The core depends only on `std`. `host` adds the first-party packages `http` and `tls` at the pinned compiler tag, and `package.lock` has their commit and hashes. `http` asks for `.Process` and `.Scheduler`, which `host` does not use itself.
- CI actions are pinned by commit hash. The compiler archive is verified against a SHA-256 recorded in the repository.
- Pages deployment uses a job with only `pages: write` and `id-token: write`.

## Vulnerability reports

`SECURITY.md` directs reporters to private GitHub security advisories. A sandbox escape, a secret disclosure or a replay that accepts altered input is in scope. Only the latest release receives fixes during 0.x.
