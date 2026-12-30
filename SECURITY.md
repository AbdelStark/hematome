# Security Policy

hematome is a pre-alpha project on a pre-alpha compiler. Do not use it as the only barrier between a hostile tenant and valuable data. The threat model and the known residual exposure are in [06-security](docs/spec/06-security.md).

## Report a vulnerability

Use **Report a vulnerability** on the [Security tab](https://github.com/AbdelStark/hematome/security) of the repository. It opens a private advisory that only you and the maintainers can read.

If that button is missing, open an issue that asks for a private channel and contains no details. Do not describe a vulnerability in a public issue.

Please include the module or its bytes, the manifest and limits, the commit, and what you observed.

## In scope

- A sandbox escape: a guest reads or changes host state that its manifest does not grant
- A disclosure of secret material to a guest, a transcript or a log
- A replay that accepts altered input
- A guest that makes the host trap, hang or exceed its configured limits

The residual exposure listed in section 06, such as covert channels in allowed requests and microarchitectural side channels, is documented behavior and not a vulnerability.

## Supported versions

Only the latest release receives fixes during 0.x. The only versions so far are pre-alpha, so reports apply to `main`.
