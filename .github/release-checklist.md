Finish this list, replace it with the section of the changelog, and publish the release.

[This run](https://github.com/AbdelStark/hematome/actions/runs/RUN) passed on `main` for COMMIT. Its jobs check the [success criteria](https://github.com/AbdelStark/hematome/blob/main/docs/spec/00-overview.md#success-criteria):

| Criterion | Jobs |
|---|---|
| 1. The model builds, and the axiom gate passes | `spec` |
| 2. The conformance profile passes on native and on WebAssembly | `corpus` |
| 3. The step traces of Blood and Lean are equal | `parity` |
| 4. The compiler refuses each refusal case with its code | `refusals` |
| 5. Each escape case ends in its trap, and no canary secret appears | `escapes` |
| 6. A transcript of one target replays on the other | `replay` |
| 7. The site is deployed from gated artifacts, and the link of each scenario works | `site`, `deploy` |

By hand:

- [ ] The tag is signed: `git verify-tag` accepts it.
- [ ] `CHANGELOG.md` has a section for this version.
- [ ] The milestone of the version has no open issue, or the notes name what is missing.
- [ ] The last nightly run of `parity` passed.
- [ ] The footer of the [website](https://abdelstark.github.io/hematome/) shows the SHA-256 of `hematome.wasm` in `SHA256SUMS`, unless `main` has moved on.
- [ ] One archive, downloaded from this draft, matches `SHA256SUMS`, and its `hematome` runs a module.
- [ ] The [demo](https://abdelstark.github.io/hematome/escape.html) works with the keyboard alone: choose a scenario, change a capability, run it, and step through the inspector. The focus is always visible.
- [ ] The notes say that hematome is pre-alpha and not a security boundary.
