PRD: hematome — Capability-Safe, Deterministic Wasm Sandbox in Blood (v0.1)


Status: Draft (v0.1 MVP)
Language: Blood (pure Blood interpreter & policy engine, zero std.Unsafe) + Lean 4 (executable Wasm core, termination & isolation proofs)
Targets: Native host and freestanding wasm32-unknown-unknown (self-hosted Wasm-in-Wasm browser runtime)

1. Problem & Goal

Running untrusted AI agent tools, user-submitted scripts, and webhook plugins safely requires strict permission boundaries, hard CPU and memory limits, zero secret leakage, and replayable audit logs. Container runtimes carry heavy startup overhead, and conventional Wasm hosts still rely on imperative callback wiring where ambient host state or credentials can accidentally leak into guest memory.
Goal: Build hematome, a capability-safe, deterministic WebAssembly sandbox and host runtime written in pure Blood. Every guest host call maps directly to a typed Blood algebraic effect (Net, Fs, Clock, Secret, Fuel), every credential or tainted input is tracked as a linear token, and every execution emits a deterministic transcript that replays identically. Pair the runtime with a Lean 4 formal spec in spec/ proving fuel-bounded termination and capability isolation, a reproducible benchmark suite, and a GitHub Pages site deployed via CI featuring developer docs and an interactive "Try to Escape the Sandbox" browser demo running hematome.wasm inside a Web Worker. Because Blood is pre-alpha, v0.1 targets capability safety, deterministic replay, formal clarity, and interactive education, not production multi-tenant isolation.

2. Scope


In Scope (v0.1 MVP)

• Pure-Blood WebAssembly MVP interpreter (vm): Decoder, validator, and stack-based interpreter covering core Wasm 1.0 integer/control/memory/table instructions, structured blocks/loops/branches, linear memory bounds checks, and explicit import/export linking.
• Effect-based capability boundary (cap):
	• Net effect enforcing explicit method, host, path-prefix, and payload-size allowlists (plus dry-run mock handlers).
	• Fs effect exposing a virtual capability-scoped directory tree with canonical path resolution that rejects .. traversal, symlinks outside root, and undeclared write flags.
	• Clock effect providing deterministic virtual timestamps (or coarse quantized time) to eliminate arbitrary host clock reads.
	• Secret effect exposing opaque handle-based signing/auth operations (including delegating signing to sanguine handlers) so raw secret bytes never enter guest linear memory.
	• Fuel effect metering instruction steps, call-stack depth, and linear memory page growth with hard trap-on-exhaustion semantics.
• Linear taint & credential tracking (taint): Linear Credential and Tainted token types ensuring host secrets and untrusted guest outputs cannot be logged verbatim, serialized into unapproved URLs/headers, or dropped without passing through an explicit redaction/audit sink.
• Deterministic transcript & replay (trace): Canonical recording of every host-effect request, policy verdict, return payload, and fuel counter so any plugin run replays byte-for-byte offline or under bloodline fault injection.
• Lean 4 formal spec & agentic guardrails (spec/): Executable Lean 4 model of the Wasm core step function, fuel metering, linear memory bounds checks, and capability policy filter; proved termination, memory isolation, and denied-capability non-interference theorems with zero sorry; golden step-trace emission; and differential fuzzing against Blood.
• Performance benchmarks (bench/): Reproducible cold-start instantiation latency (us), metered instructions/sec, fuel-accounting overhead vs. unmetered execution, peak memory per sandbox instance, transcript bytes per 1,000 host calls, and gzipped hematome.wasm size exported as versioned JSON snapshots.
• Landing page, dev docs & "Try to Escape the Sandbox" browser demo (site/): Static site built and deployed to GitHub Pages via CI containing:
	• A landing page explaining effect-typed capabilities, linear secret handles, proof status, and latest CI benchmark figures.
	• Developer docs covering capability manifest syntax, custom effect handlers (Net, Fs, Clock, Secret, Fuel), linear Credential / Tainted rules, transcript replay, Lean 4 proofs, and embedding sanguine / bloodtorch plugins.
	• An interactive browser playground executing compiled hematome.wasm (running untrusted guest .wasm payloads inside a Web Worker) with preset escape attempts (loop {} fuel exhaustion, ../../etc/passwd path traversal, linear memory out-of-bounds read, secret exfiltration via HTTP query string, and oversized allocation bomb), live capability toggles, step-by-step effect trap inspector, and shareable ?scenario=<id>&caps=<mask>&seed=<u64> replay links.

Out of Scope (v0.1)

• Ahead-of-time (AOT) / JIT native machine-code compilation, Wasm SIMD, threads/atomics, and Wasm GC proposals — deferred to v0.2+.
• Hardware microarchitectural side-channel isolation (Spectre/Meltdown mitigations across shared physical cores).
• In-browser compilation of user-edited Blood source code (the playground runs precompiled hematome.wasm hosting selectable or user-uploaded .wasm guest modules).

3. Functional Requirements

1. Default-deny capability purity: A guest .wasm module may only invoke host imports explicitly bound to active Net, Fs, Clock, Secret, or Fuel handlers; unbound imports fail validation before instruction 0 executes.
2. Deterministic fuel exhaustion: Every executed instruction, function call, and memory.grow charges the Fuel handler; reaching zero traps deterministically at the exact instruction index on both native and wasm32-unknown-unknown.
3. Strict memory & table isolation: Every guest load, store, and indirect call validates offset, width, and table index against the instance's own linear memory and table bounds, trapping cleanly without reading or mutating host state.
4. Opaque secret handling & linear taint: Raw Credential bytes must never be copied into guest linear memory; outbound Net requests and logs carrying Tainted values must pass through policy inspection (blocking secret substring/encoding matches in URLs, headers, and bodies).
5. Bit-exact transcript replay: Re-running a guest .wasm module with the same initial inputs, fuel limit, and recorded trace transcript must produce identical guest memory hashes, return values, and trap codes across native and browser targets.
6. Zero-unsafe core: The validator, interpreter, capability policy engine, taint tracker, and transcript replayer must compile cleanly without std.Unsafe or C FFI bindings.
7. Lean 4 proof & differential parity: spec/ must build cleanly via lake build with zero sorry placeholders and prove:
	• Fuel-bounded termination: Every valid step strictly decreases remaining fuel : Nat, so execution halts (value or trap) in at most initialFuel steps.
	• Memory & bounds safety: No valid step reads or writes outside [0, mem.size).
	• Denied-capability non-interference: When a capability handler denies a call (returning a fixed trap/error code), two host environments differing only in denied resources (e.g., private files or secret values) produce identical guest state and output traces.
8. Agentic change isolation: spec/ is locked read-only during Blood interpreter optimization passes; every change to Blood code must match Lean 4 execution traces byte-for-byte on instruction-level golden vectors and randomized differential fuzz modules.
9. Reproducible benchmarks & CI Pages deployment: bench/ must emit versioned JSON with fixed guest workloads, fuel budgets, and warmup counts; GitHub Actions must build and publish site/ to GitHub Pages only after proof, escape-suite, replay-determinism, and wasm32-unknown-unknown gates pass.

4. Module Layout

• spec/ — Lean 4 executable Wasm core semantics, fuel-termination/bounds/non-interference proofs, and deterministic step-trace emitter.
• wasm — Binary section decoder, type/import/export validator, and structured control-flow pre-pass.
• vm — Pure-Blood stack interpreter, linear memory pages, indirect call tables, and trap reporting.
• cap — Net, Fs, Clock, Secret, and Fuel effect definitions, allowlist policy engine, and sanguine opaque-signing bridge handler.
• taint — Linear Credential and Tainted wrapper types, exfiltration scanners, and explicit audit/redaction sinks.
• trace — Canonical effect-transcript recorder, verifier, and offline deterministic replayer.
• escapes — Adversarial .wasm test suite covering path traversal, fuel bombs, memory OOB probes, table type confusion, and secret exfiltration attempts.
• cli — hematome run, hematome inspect, and hematome replay commands.
• bench — Native and wasm32-unknown-unknown cold-start, instruction throughput, fuel-overhead, memory, and .wasm size benchmarks with JSON output.
• site — GitHub Pages landing page, developer docs, benchmark charts, and shareable Web Worker sandbox-escape demo running hematome.wasm.

5. Acceptance Criteria & Milestones

1. M1 — Lean 4 Spec & Proofs: spec/ builds under lake build with zero sorry, proves fuel-bounded termination, linear memory bounds safety, and denied-capability non-interference, and emits deterministic step traces.
2. M2 — Validator & Pure-Blood VM: wasm and vm pass Wasm 1.0 core spec test vectors and match Lean 4 instruction traces byte-for-byte on both native and wasm32-unknown-unknown.
3. M3 — Capabilities, Linear Taint & Escape Suite: Negative compile tests confirm unconsumed Credential and Tainted values fail compilation, and 100% of adversarial modules in escapes trap deterministically without leaking host secrets.
4. M4 — Transcript Replay & Ecosystem Hooks: Recorded transcripts replay identically across native and browser targets, including delegated sanguine signing via Secret and fault-injected Net/Fs failures via bloodline.
5. M5 — Benchmarks, Docs & Browser Sandbox Demo: bench/ publishes versioned native and Wasm JSON metrics, and CI deploys site/ to GitHub Pages with working preset escape scenarios, live capability toggles, and shareable replay URLs powered by hematome.wasm.

6. Key Risks & Mitigations

• Interpreter overhead (Wasm-in-Wasm in the browser): Running guest Wasm inside interpreted hematome.wasm is slower than native JIT engines. Mitigation: Pre-resolve branch targets during validation, keep hot stack operations allocation-free, cap browser demo fuel budgets cleanly inside a Web Worker, and gate every VM optimization against Lean 4 step traces.
• Encoded secret exfiltration: A guest plugin with an allowed outbound endpoint could try base64-, hex-, or reversed-string exfiltration. Mitigation: Keep raw secrets outside guest memory behind opaque Secret handles first, and normalize common encodings (URL, hex, base64) inside taint outbound scanners as defense in depth.
• Spec-to-implementation drift (no Blood-to-Lean extractor): Optimizations in vm could diverge from spec/. Mitigation: Compare instruction-by-instruction stack/memory hashes against Lean 4 on randomized valid and invalid guest modules in CI.
• Noisy CI benchmark runners: Shared GitHub-hosted runners vary in CPU frequency. Mitigation: Record runner metadata alongside JSON results, report median and IQR across repeated runs, and keep hard CI gates on proofs, escape tests, determinism, and .wasm size while surfacing speed regressions as warnings.