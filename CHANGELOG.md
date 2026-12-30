# Changelog

Notable changes, newest first. Versions follow the rules in [09-release-and-versioning](docs/spec/09-release-and-versioning.md).

## Unreleased

### Added

- Specification corpus, RFCs 0001 to 0016 and the implementation tracker
- Blood workspace with the package graph of section 01
- Lean project for the reference model, with gates for forbidden words, warnings, axioms and weakened theorems
- Gates for core purity, documentation links and the spec lock
- `hematome.wasm` build for `wasm32-unknown-unknown`, with a gate for an empty import section
- CI on Linux x86-64 and macOS arm64 with a verified compiler archive
