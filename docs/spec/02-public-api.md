# 02. Public API

hematome has four public surfaces. Everything else is internal, even when Blood marks it `pub` for use between workspace packages.

| Surface | Consumer | Specified in | Version carrier |
|---|---|---|---|
| Embedding API (`hematome.sandbox`, `hematome.cap`, `hematome.taint`, `hematome.trace`) | Blood programs | RFC-0014 | Release version |
| Guest ABI (import module `hematome_v1`) | Guest modules | RFC-0005 | Import module name |
| CLI (`hematome`) | People and scripts | RFC-0014 | Release version |
| File formats (manifest, transcript, step trace, benchmark JSON) | Tools | RFC-0006, 0010, 0012, 0016 | Version field in each format |

The `hm_*` exports of `hematome.wasm` serve the demo page only. They are internal and may change in any release.

## Embedding API

```blood
namespace hematome.sandbox

pub struct Config {
    pub limits: hematome.vm.Limits
    pub manifest: hematome.cap.Manifest
}

pub enum LoadError { Decode { at: u64, code: u16 }, Invalid { func: u32, at: u64, code: u16 }, Link { import: u32, code: u16 }, Limit { which: u16 } }

pub fn Config.new(move manifest: hematome.cap.Manifest) -> Config

pub fn load(bytes: [u8], config: Config) -> Program fails { LoadError }

pub enum InvokeError { UnknownEntry, ArgumentTypes }

pub fn Program.invoke(p: Program, entry: str, args: [hematome.vm.Value]) -> Outcome
    needs { hematome.cap.Net, hematome.cap.Fs, hematome.cap.Clock, hematome.cap.Secret, hematome.cap.Fuel }
    fails { InvokeError }

pub fn Program.invoke_recorded(p: Program, entry: str, args: [hematome.vm.Value]) -> (Outcome, hematome.trace.Transcript)
    needs { .. }                    // the same as invoke
    fails { InvokeError }

pub fn replay(module: [u8], transcript: [u8], check_policy: bool) -> Outcome fails { ReplayError }

pub fn Program.start(p: Program, entry: str, args: [hematome.vm.Value]) -> Run needs { hematome.cap.Fuel } fails { InvokeError }
pub fn Run.step(mut r: Run, p: Program, max_steps: u64) -> Option<Outcome> needs { .. }
pub fn Run.transcript(r: Run) -> view hematome.trace.Transcript
pub fn start_replay(module: [u8], transcript: [u8], check_policy: bool) -> Replaying fails { ReplayError }
pub fn Replaying.step(mut r: Replaying, max_steps: u64) -> Option<Outcome>

pub bundle Offline = { .. }
```

`Config.new` takes the limits from the manifest, and a caller can change them afterwards. The codes in a `LoadError` are in [03-data-model](03-data-model.md). `UnknownEntry` also stands for an export that is no function or that the module only imports.

The caller chooses behavior by providing layers. The same `invoke` runs live, in memory or faulted:

| Purpose | Layers |
|---|---|
| Deny everything | `Offline`, which has `Net.DenyAll`, `Fs.DenyAll`, `Clock.DenyAll` and `Secret.DenyAll`, and `Fuel.Fixed` |
| Test with fixtures | `Net.Policed` over `NetTransport.Mock`, `Fs.Policed` over `FsStore.Memory`, `Clock.Policed` over `ClockSource.Virtual` |
| Run live | `Net.Policed` over `host.HttpTransport`, `Fs.Policed` over `host.DirStore`, `Clock.Policed` over `host.WallClock` |
| Test with faults | `trace.NetTransport.Faulted` and `trace.FsStore.Faulted` between a policy and its transport or store, with a `trace.FaultPlan` such as `FaultPlan.Seeded` |
| Record | Any of the above, with `invoke_recorded` for `invoke` |
| Run in slices | Any of the above, with `start` and `step`. [RFC-0014](../rfcs/RFC-0014-embedding-api-and-cli.md) says what a layer that counts needs |
| Replay | None. `replay` has no `needs` row |

`Outcome` is always returned for a guest-caused ending. `fails` is reserved for misuse by the embedder, such as naming an export that does not exist.

## Contracts

- **C-API-1.** `load` performs no effects. Its signature has no `needs` row.
- **C-API-2.** `invoke` starts from a fresh instance each time. No guest state survives between calls.
- **C-API-3.** A guest cannot cause a Blood trap. If one occurs, it is a hematome defect (INV-TRAP-1).
- **C-API-4.** For equal `(module, config, entry, args)` and equal host replies, `invoke` returns equal `Outcome` values on all supported targets.

## Stability

Before 1.0, a minor release may break the embedding API and the CLI. Each break needs a changelog entry with a migration note. The guest ABI and file formats follow stricter rules, because their consumers cannot recompile against hematome; see [09-release-and-versioning](09-release-and-versioning.md#versioned-surfaces).
