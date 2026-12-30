# 09. Release and Versioning

## Versioned surfaces

| Surface | Version | Compatibility rule |
|---|---|---|
| Releases | SemVer `0.x.y` | Minor may break Blood APIs and the CLI; patch may not |
| Guest ABI | Module name `hematome_v1` | Additions allowed. Changing or removing a function requires `hematome_v2`, served beside v1 for at least one minor release |
| Manifest | `hematome.manifest/N` | Readers reject unknown versions and unknown fields |
| Transcript | `u16` | Every 0.x release reads all versions it ever wrote, or states the removal one minor release earlier |
| Step trace | `u16` | No compatibility; producer and consumer are built together |
| Benchmark JSON | `hematome.bench/N` | The site reads the current version only |
| Lean model | `spec/VERSION` integer | Blood pins the version it implements |

A fuel cost change alters where runs trap, so it breaks replay of older transcripts. The transcript header records the cost-table version, and replay with a different table is refused.

## Milestones

| Milestone | Exit criterion (PRD section 5) | Tag |
|---|---|---|
| M1 Spec and proofs | Theorems proved, traces emitted, workspace and CI in place | `v0.1.0-alpha.1` |
| M2 Validator and VM | Conformance profile and parity pass on both targets | `v0.1.0-alpha.2` |
| M3 Capabilities, taint, escapes | Refusal and escape suites pass | `v0.1.0-alpha.3` |
| M4 Replay and hooks | Cross-target replay, signer bridge, fault injection | `v0.1.0-beta.1` |
| M5 Benchmarks, docs, demo | Site live from gated artifacts | `v0.1.0` |

## Toolchain pins

| Tool | Version | Why this constraint |
|---|---|---|
| Blood | exactly 0.0.27 | Every language behavior cited in this corpus was checked against it. Blood promises no compatibility before 1.0 |
| Lean | `leanprover/lean4:v4.37.0` | Exact pin in `spec/lean-toolchain`; proofs can break between releases |
| Clang and `wasm-ld` | one LLVM 18 or later, same major for both | The Blood Wasm target needs a Clang with the `wasm32` backend. Apple Clang lacks it |
| WABT | 1.0.42 | Converts the conformance corpus; output is hashed |
| Node.js | 22 or later | Runs Wasm tests; development only |

The Lean project uses no external libraries, so `lake build` needs no network after the toolchain is installed.

A Blood upgrade is its own pull request. It must pass every gate, including refusal tests, whose expected diagnostics may change.

## Deprecation

A deprecated API carries a doc comment naming its replacement, a changelog entry, and at least one minor release before removal. During 0.x a security fix may skip that interval.

## Release procedure

1. Every deployment gate passes on the release commit.
2. `CHANGELOG.md` moves entries from "Unreleased" to the version.
3. A maintainer pushes a signed tag.
4. CI builds CLI archives for Linux x86-64, Linux arm64 and macOS arm64, plus `hematome.wasm`, and publishes them with `SHA256SUMS`.
5. The site redeploys from the same commit.

## Contribution workflow

- Work happens on branches and merges through pull requests with all gates green.
- A pull request names the issue it closes, and an issue names the specification section it implements.
- A behavior change to the machine starts with a model change; see [RFC-0012](../rfcs/RFC-0012-differential-parity-and-spec-lock.md#spec-lock).

## License

The repository has no license yet, so nobody outside the project has permission to reuse it. **OPEN QUESTION (owner: AbdelStark, before the first public tag):** confirm the license. The proposal is MIT, which matches the compiler. Files derived from the WebAssembly test suite keep their upstream license.
