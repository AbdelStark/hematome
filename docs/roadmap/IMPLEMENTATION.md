# Implementation Tracker: 2026-12-30

Generated from the specification corpus in [pull request 1](https://github.com/AbdelStark/hematome/pull/1). Every implementable unit of work in the specification is filed below. Each issue ships independently once its dependencies are closed; the dependencies are listed in the "Depends on" column and in each issue.

The Status column is from 2026-12-31: 87 of the 89 issues are merged, and `blocked` is work that waits for something outside this repository. GitHub has the current state.

Priorities: `p0` is the critical path, `p1` is required for the milestone to exit, `p2` can slip. Effort: `s` is up to one day, `m` two to four days, `l` about one week.

## Summary

| Milestone | Issues | p0 | p1 | p2 |
|---|---|---|---|---|
| M1: Spec and proofs | 18 | 11 | 7 | 0 |
| M2: Validator and VM | 24 | 12 | 12 | 0 |
| M3: Capabilities, taint, escapes | 24 | 13 | 11 | 0 |
| M4: Replay and hooks | 8 | 3 | 4 | 1 |
| M5: Benchmarks, docs, demo | 15 | 1 | 13 | 1 |
| **Total** | **89** | **40** | **47** | **2** |

## Milestone: M1: Spec and proofs

| # | Title | Area | Priority | Effort | Spec | Depends on | Status |
|---|---|---|---|---|---|---|---|
| [#2](https://github.com/AbdelStark/hematome/issues/2) | core: scaffold the Blood workspace and package manifests | core | p0 | s | RFC-0001, Section 01 | none | merged |
| [#3](https://github.com/AbdelStark/hematome/issues/3) | ci: add the core-purity gate | core | p1 | s | RFC-0001 | #2 | merged |
| [#4](https://github.com/AbdelStark/hematome/issues/4) | ci: run check, lint and tests with a pinned compiler | core | p0 | m | Section 07 | #2, #3 | merged |
| [#5](https://github.com/AbdelStark/hematome/issues/5) | web: prove an import-free wasm32 build | web | p0 | m | RFC-0013 | #2 | merged |
| [#6](https://github.com/AbdelStark/hematome/issues/6) | docs: add contribution, security and changelog files | docs | p1 | s | Section 09 | none | merged |
| [#7](https://github.com/AbdelStark/hematome/issues/7) | docs: confirm and add the license | release | p1 | s | Section 09 | none | merged |
| [#8](https://github.com/AbdelStark/hematome/issues/8) | spec: scaffold the Lean project and proof gates | spec | p0 | m | RFC-0011 | none | merged |
| [#9](https://github.com/AbdelStark/hematome/issues/9) | spec: implement byte reader, LEB128 and SHA-256 in Lean | spec | p1 | m | RFC-0011 | #8 | merged |
| [#10](https://github.com/AbdelStark/hematome/issues/10) | spec: define proof-carrying memory primitives | spec | p0 | m | RFC-0011 | #8 | merged |
| [#11](https://github.com/AbdelStark/hematome/issues/11) | spec: model numeric instructions, locals and control flow | spec | p0 | l | RFC-0011, RFC-0003, RFC-0004 | #8 | merged |
| [#12](https://github.com/AbdelStark/hematome/issues/12) | spec: model memory, tables, calls and host calls | spec | p0 | l | RFC-0011, RFC-0003, RFC-0004, RFC-0005 | #10, #11 | merged |
| [#13](https://github.com/AbdelStark/hematome/issues/13) | spec: prove fuel decrease and fuel-bounded termination | spec | p0 | m | RFC-0011, RFC-0004 | #12 | merged |
| [#14](https://github.com/AbdelStark/hematome/issues/14) | spec: prove memory bounds safety | spec | p0 | m | RFC-0011, RFC-0003 | #12 | merged |
| [#15](https://github.com/AbdelStark/hematome/issues/15) | spec: model capability policy and prove non-interference | spec | p0 | l | RFC-0011, RFC-0006 | #12 | merged |
| [#16](https://github.com/AbdelStark/hematome/issues/16) | spec: implement the independent Wasm decoder | spec | p1 | l | RFC-0011, RFC-0002 | #9 | merged |
| [#17](https://github.com/AbdelStark/hematome/issues/17) | spec: implement validation and flat-code generation | spec | p1 | l | RFC-0011, RFC-0002 | #16, #11 | merged |
| [#18](https://github.com/AbdelStark/hematome/issues/18) | spec: emit step traces from the hematome-spec executable | spec | p0 | m | RFC-0011, RFC-0012 | #12, #17, #9 | merged |
| [#19](https://github.com/AbdelStark/hematome/issues/19) | ci: enforce the spec lock on pull requests | parity | p1 | s | RFC-0012 | #2 | merged |

## Milestone: M2: Validator and VM

| # | Title | Area | Priority | Effort | Spec | Depends on | Status |
|---|---|---|---|---|---|---|---|
| [#20](https://github.com/AbdelStark/hematome/issues/20) | wasm: implement the bounded reader and section framing | wasm | p0 | m | RFC-0002 | #2 | merged |
| [#21](https://github.com/AbdelStark/hematome/issues/21) | wasm: decode all sections under structural limits | wasm | p0 | l | RFC-0002 | #20 | merged |
| [#22](https://github.com/AbdelStark/hematome/issues/22) | wasm: implement the validator | wasm | p0 | l | RFC-0002 | #21 | merged |
| [#23](https://github.com/AbdelStark/hematome/issues/23) | wasm: generate flat code with resolved branches | wasm | p0 | m | RFC-0002 | #22 | merged |
| [#24](https://github.com/AbdelStark/hematome/issues/24) | vm: implement machine state, dispatch loop and numeric operations | vm | p0 | l | RFC-0003, RFC-0004 | #23 | merged |
| [#25](https://github.com/AbdelStark/hematome/issues/25) | vm: implement branches, calls and call limits | vm | p0 | m | RFC-0003 | #24 | merged |
| [#26](https://github.com/AbdelStark/hematome/issues/26) | vm: implement linear memory with one checked access path | vm | p0 | m | RFC-0003 | #24 | merged |
| [#27](https://github.com/AbdelStark/hematome/issues/27) | vm: implement tables and indirect calls | vm | p1 | s | RFC-0003 | #25 | merged |
| [#28](https://github.com/AbdelStark/hematome/issues/28) | vm: implement the version 1 cost table and Fuel service | vm | p0 | m | RFC-0004 | #25, #26 | merged |
| [#29](https://github.com/AbdelStark/hematome/issues/29) | vm: implement instantiation and the HostBus service | vm | p0 | m | RFC-0003 | #27, #28 | merged |
| [#30](https://github.com/AbdelStark/hematome/issues/30) | vm: emit step traces as a compile-time variant | vm | p0 | m | RFC-0012, RFC-0003 | #29, #18 | merged |
| [#31](https://github.com/AbdelStark/hematome/issues/31) | vm: enforce an allocation-free dispatch loop | vm | p1 | s | RFC-0003 | #29 | merged |
| [#32](https://github.com/AbdelStark/hematome/issues/32) | parity: build the conformance corpus pipeline | parity | p0 | m | RFC-0002, RFC-0012 | #2 | merged |
| [#33](https://github.com/AbdelStark/hematome/issues/33) | parity: run the conformance profile natively | parity | p0 | m | RFC-0002, RFC-0003 | #32, #29 | merged |
| [#34](https://github.com/AbdelStark/hematome/issues/34) | parity: write integer supplements for uncovered corpus files | parity | p1 | m | RFC-0002 | #33, #18 | merged |
| [#35](https://github.com/AbdelStark/hematome/issues/35) | parity: create golden vectors and the regeneration command | parity | p1 | m | RFC-0012 | #30 | merged |
| [#36](https://github.com/AbdelStark/hematome/issues/36) | parity: report the first divergent step | parity | p1 | s | RFC-0012 | #30 | merged |
| [#37](https://github.com/AbdelStark/hematome/issues/37) | parity: implement the typed module generator | parity | p1 | l | RFC-0012 | #30, #36 | merged |
| [#38](https://github.com/AbdelStark/hematome/issues/38) | parity: add invalid-module modes and failure minimization | parity | p1 | m | RFC-0012 | #37, #16 | merged |
| [#39](https://github.com/AbdelStark/hematome/issues/39) | ci: run parity on pull requests and nightly | parity | p1 | m | RFC-0012 | #35, #37, #4, #8 | merged |
| [#40](https://github.com/AbdelStark/hematome/issues/40) | parity: verify detection power with planted bugs | parity | p1 | m | RFC-0012 | #39 | merged |
| [#41](https://github.com/AbdelStark/hematome/issues/41) | parity: run the Lean model on the conformance profile | spec | p1 | m | RFC-0011, RFC-0012 | #32, #18 | merged |
| [#42](https://github.com/AbdelStark/hematome/issues/42) | parity: run conformance and goldens on wasm32 | parity | p1 | m | RFC-0012, RFC-0013 | #5, #33, #35 | merged |
| [#43](https://github.com/AbdelStark/hematome/issues/43) | ci: gate hematome.wasm on imports and size | web | p1 | s | RFC-0013, RFC-0016 | #5, #29 | merged |

## Milestone: M3: Capabilities, taint, escapes

| # | Title | Area | Priority | Effort | Spec | Depends on | Status |
|---|---|---|---|---|---|---|---|
| [#44](https://github.com/AbdelStark/hematome/issues/44) | taint: add the linear types and the audit service | taint | p0 | m | RFC-0009 | #2 | merged |
| [#45](https://github.com/AbdelStark/hematome/issues/45) | taint: implement the credential vault | taint | p0 | m | RFC-0008, RFC-0009 | #44 | merged |
| [#46](https://github.com/AbdelStark/hematome/issues/46) | taint: implement the encoding-aware scanner and inspect | taint | p0 | l | RFC-0009 | #45 | merged |
| [#47](https://github.com/AbdelStark/hematome/issues/47) | cap: define capability services, reason codes and DenyAll layers | cap | p0 | m | RFC-0001, RFC-0005 | #44 | merged |
| [#48](https://github.com/AbdelStark/hematome/issues/48) | cap: parse and canonicalize the manifest | cap | p0 | l | RFC-0006 | #47 | merged |
| [#49](https://github.com/AbdelStark/hematome/issues/49) | cap: implement the URL grammar and network policy | cap | p0 | l | RFC-0006 | #48 | merged |
| [#50](https://github.com/AbdelStark/hematome/issues/50) | cap: add the policed Net layer and mock transport | cap | p1 | m | RFC-0001, RFC-0006, RFC-0009 | #49, #46 | merged |
| [#51](https://github.com/AbdelStark/hematome/issues/51) | host: implement the live HTTP transport | host | p1 | l | RFC-0006 | #50 | merged |
| [#52](https://github.com/AbdelStark/hematome/issues/52) | cap: implement path rules, the policed Fs layer and the memory store | cap | p0 | l | RFC-0007, RFC-0006 | #48, #46 | merged |
| [#53](https://github.com/AbdelStark/hematome/issues/53) | host: implement the directory-backed file store | host | p1 | l | RFC-0007 | #52 | merged |
| [#54](https://github.com/AbdelStark/hematome/issues/54) | cap: implement virtual and quantized clocks | cap | p1 | s | RFC-0006 | #48 | merged |
| [#55](https://github.com/AbdelStark/hematome/issues/55) | cap: implement secret grants, handles and bearer use | cap | p0 | m | RFC-0008 | #50, #45 | merged |
| [#56](https://github.com/AbdelStark/hematome/issues/56) | cap: add the Signer contract with an HMAC signer and a stub | cap | p1 | s | RFC-0008 | #55 | merged |
| [#57](https://github.com/AbdelStark/hematome/issues/57) | sandbox: implement the ABI table and import linker | sandbox | p0 | m | RFC-0005 | #48, #29 | merged |
| [#58](https://github.com/AbdelStark/hematome/issues/58) | sandbox: implement host-call dispatch and codecs | sandbox | p0 | l | RFC-0005, RFC-0004 | #57, #52, #55, #54, #28 | merged |
| [#59](https://github.com/AbdelStark/hematome/issues/59) | sandbox: expose load, invoke and Outcome | sandbox | p0 | m | RFC-0014, RFC-0005 | #58 | merged |
| [#60](https://github.com/AbdelStark/hematome/issues/60) | cli: implement run and module inspection | cli | p1 | m | RFC-0014 | #59, #53, #51 | merged |
| [#61](https://github.com/AbdelStark/hematome/issues/61) | cli: stabilize exit codes, JSON report and output escaping | cli | p1 | s | RFC-0014, Section 04 | #60 | merged |
| [#62](https://github.com/AbdelStark/hematome/issues/62) | escapes: build the compile-refusal harness and cases | escapes | p0 | m | RFC-0015, RFC-0009, RFC-0001 | #44, #47 | merged |
| [#63](https://github.com/AbdelStark/hematome/issues/63) | escapes: build the escape runner and canary scan | escapes | p0 | m | RFC-0015 | #59 | merged |
| [#64](https://github.com/AbdelStark/hematome/issues/64) | escapes: add resource, memory and table cases | escapes | p1 | m | RFC-0015, RFC-0003, RFC-0004 | #63 | merged |
| [#65](https://github.com/AbdelStark/hematome/issues/65) | escapes: add path and authority cases | escapes | p1 | m | RFC-0015, RFC-0006, RFC-0007, RFC-0005 | #63 | merged |
| [#66](https://github.com/AbdelStark/hematome/issues/66) | escapes: add secret exfiltration cases | escapes | p1 | m | RFC-0015, RFC-0009, RFC-0008 | #63 | merged |
| [#67](https://github.com/AbdelStark/hematome/issues/67) | ci: gate on refusals and escapes for both targets | escapes | p1 | s | RFC-0015 | #62, #64, #65, #66, #42 | merged |

## Milestone: M4: Replay and hooks

| # | Title | Area | Priority | Effort | Spec | Depends on | Status |
|---|---|---|---|---|---|---|---|
| [#68](https://github.com/AbdelStark/hematome/issues/68) | trace: implement the transcript codec | trace | p0 | m | RFC-0010 | #47 | merged |
| [#69](https://github.com/AbdelStark/hematome/issues/69) | trace: add recorder layers for all capabilities | trace | p0 | m | RFC-0010 | #68, #59 | merged |
| [#70](https://github.com/AbdelStark/hematome/issues/70) | sandbox: implement replay with divergence reports | sandbox | p0 | m | RFC-0010 | #69 | merged |
| [#71](https://github.com/AbdelStark/hematome/issues/71) | cli: add record, replay and transcript inspection | cli | p1 | m | RFC-0014, RFC-0010 | #70, #61 | merged |
| [#72](https://github.com/AbdelStark/hematome/issues/72) | ci: gate cross-target record and replay | trace | p1 | s | RFC-0010 | #70, #67 | merged |
| [#73](https://github.com/AbdelStark/hematome/issues/73) | trace: add fault plans and faulted transports | trace | p1 | m | RFC-0010 | #69, #52, #50 | merged |
| [#74](https://github.com/AbdelStark/hematome/issues/74) | bridge: delegate signing to sanguine | bridge | p1 | m | RFC-0008 | #56, #70 | blocked |
| [#75](https://github.com/AbdelStark/hematome/issues/75) | bridge: drive fault plans from bloodline | bridge | p2 | m | RFC-0010 | #73 | blocked |

## Milestone: M5: Benchmarks, docs, demo

| # | Title | Area | Priority | Effort | Spec | Depends on | Status |
|---|---|---|---|---|---|---|---|
| [#76](https://github.com/AbdelStark/hematome/issues/76) | web: implement the hm_* export surface | web | p0 | m | RFC-0013 | #43, #70, #73 | merged |
| [#77](https://github.com/AbdelStark/hematome/issues/77) | site: implement the Web Worker host | site | p1 | m | RFC-0013 | #76 | merged |
| [#78](https://github.com/AbdelStark/hematome/issues/78) | site: add scenarios, capability toggles and share links | site | p1 | m | RFC-0013 | #77, #67 | merged |
| [#79](https://github.com/AbdelStark/hematome/issues/79) | site: build the step and effect inspector | site | p1 | m | RFC-0013 | #78 | merged |
| [#80](https://github.com/AbdelStark/hematome/issues/80) | site: run user-supplied Wasm files locally | site | p2 | s | RFC-0013 | #78 | merged |
| [#81](https://github.com/AbdelStark/hematome/issues/81) | docs: write the manifest, guest ABI and CLI guides | docs | p1 | m | RFC-0005, RFC-0006, RFC-0007, RFC-0014 | #71 | merged |
| [#82](https://github.com/AbdelStark/hematome/issues/82) | docs: write the embedding, taint, replay and proof guides | docs | p1 | m | RFC-0001, RFC-0008, RFC-0009, RFC-0010, RFC-0011 | #70, #56, #15, #81 | merged |
| [#83](https://github.com/AbdelStark/hematome/issues/83) | site: test every scenario link in a headless browser | site | p1 | m | RFC-0013 | #78, #79 | merged |
| [#84](https://github.com/AbdelStark/hematome/issues/84) | bench: add workloads with verified results | bench | p1 | s | RFC-0016 | #59 | merged |
| [#85](https://github.com/AbdelStark/hematome/issues/85) | bench: implement the native harness and JSON output | bench | p1 | m | RFC-0016 | #84, #69 | merged |
| [#86](https://github.com/AbdelStark/hematome/issues/86) | site: build the landing page with benchmark charts | site | p1 | m | RFC-0013, RFC-0016 | #85 | merged |
| [#87](https://github.com/AbdelStark/hematome/issues/87) | ci: deploy the site from gated artifacts | site | p1 | m | RFC-0013 | #78, #86, #72, #39 | merged |
| [#88](https://github.com/AbdelStark/hematome/issues/88) | bench: implement the wasm32 harness | bench | p1 | s | RFC-0016 | #85, #76 | merged |
| [#89](https://github.com/AbdelStark/hematome/issues/89) | bench: compare snapshots and set the baseline | bench | p1 | s | RFC-0016 | #85, #88, #4 | merged |
| [#90](https://github.com/AbdelStark/hematome/issues/90) | ci: automate release builds and the v0.1.0 checklist | release | p1 | m | Section 09 | #71, #87, #7, #6 | merged |

## Tracking Issues

- [#91](https://github.com/AbdelStark/hematome/issues/91) [Tracking] Foundation, governance and releases
- [#92](https://github.com/AbdelStark/hematome/issues/92) [Tracking] Lean model and proofs
- [#93](https://github.com/AbdelStark/hematome/issues/93) [Tracking] Decoder and validator
- [#94](https://github.com/AbdelStark/hematome/issues/94) [Tracking] Interpreter and fuel
- [#95](https://github.com/AbdelStark/hematome/issues/95) [Tracking] Conformance, parity and spec lock
- [#96](https://github.com/AbdelStark/hematome/issues/96) [Tracking] Capabilities, manifest and policy
- [#97](https://github.com/AbdelStark/hematome/issues/97) [Tracking] Secrets, taint and scanner
- [#98](https://github.com/AbdelStark/hematome/issues/98) [Tracking] Guest ABI, embedding API and CLI
- [#99](https://github.com/AbdelStark/hematome/issues/99) [Tracking] Escape suite and refusal tests
- [#100](https://github.com/AbdelStark/hematome/issues/100) [Tracking] Transcript, replay and fault injection
- [#101](https://github.com/AbdelStark/hematome/issues/101) [Tracking] Browser build, site and deployment
- [#102](https://github.com/AbdelStark/hematome/issues/102) [Tracking] Benchmarks

## Cross-Cutting Dependencies

- #5 blocks #42 because M2 parity on wasm32 needs a working freestanding build.
- #18 blocks #30 because Blood traces are compared with the model's encoder.
- #12 blocks #13 because the theorems are about the complete `step` function.
- #29 blocks #57 because linking needs instantiation and `HostBus`.
- #44 blocks #47 because capability services take `Tainted` and `Cleared` values.
- #46 blocks #50 because policed layers inspect before they send.
- #59 blocks #63 because the escape suite drives the public API.
- #67 blocks #72 because replay is checked over the escape cases.
- #7 blocks #90 because no release without a license.
- #72 blocks #87 because publication requires the replay gate.

## Open Questions

| Question | Source | Resolved in |
|---|---|---|
| Is the freestanding build free of imports? | RFC-0013 | #5 |
| Does the HTTP client connect to the address it checked? | RFC-0006 | #51 |
| Which sanguine scheme does the bridge expose first? | RFC-0008 | #74 |
| How does bloodline expose its fault schedule? | RFC-0010 | #75 |

All open questions are owned by AbdelStark.
