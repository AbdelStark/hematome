# 10. Glossary

| Term | Meaning |
|---|---|
| Audit sink | The `Audit` service. It receives a fixed-size event for each policy decision |
| Base layer | The layer that performs an operation, as opposed to one that wraps it |
| Canary | A known fake secret planted in a test to detect leakage |
| Capability | Permission to use one group of host operations under stated limits |
| `Cleared` | Linear value holding bytes that passed inspection. Only `taint` can construct it |
| Core | The packages `wasm`, `vm`, `taint`, `cap`, `trace` and `sandbox` |
| `Credential` | Linear value holding secret bytes. It has no accessor, cannot be printed, cloned or compared |
| Divergence | A replayed guest requested something different from the recorded request |
| Effect | The PRD's word for a Blood service. `/ {Net}` in the PRD corresponds to `needs { Net }` in code |
| Embedder | A program that links hematome as a library |
| Flat code | Validator output: instructions with resolved branch targets and no block markers |
| Fuel | A budget that every step reduces. One unit is the cost of the cheapest step |
| Golden vector | A committed module with the expected hash of its step trace |
| Grant | A manifest entry that enables a capability |
| Guest | The untrusted Wasm module |
| Handler | The PRD's word for a Blood layer |
| Handle | A small integer that names a secret inside the vault |
| Host | The program and machine that run hematome |
| Layer | A Blood implementation of a service, selected with `provide` |
| Manifest | The JSON document that lists grants and limits |
| Model | The Lean 4 definition of the machine in `spec/` |
| Outcome | The result of a run: ending, counters and memory hash |
| Parity | Byte equality between Blood and model step traces |
| Refusal test | A test that passes when the compiler rejects a program with a named diagnostic |
| Service | A Blood interface whose implementation the caller provides |
| Step | Execution of one flat-code instruction |
| `Tainted` | Linear value holding bytes that came from the guest and were not inspected |
| Transcript | The binary record of a run's inputs, host replies and ending |
| Transport | A base service that sends cleared requests, such as `NetTransport` |
| Vault | The layer that owns credentials during a run |
| Verdict | The policy decision on one request, with a reason code |
