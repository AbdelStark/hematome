# RFC-0007: Virtual Filesystem

- Status: Accepted
- Authors: AbdelStark
- Created: 2026-12-30
- Target milestone: M3

## Summary

The guest sees absolute paths under declared mounts. A lexical check decides access without touching the host. The live store then walks from a directory descriptor one component at a time and refuses every symlink.

## Motivation

PRD section 2 asks for "a virtual capability-scoped directory tree with canonical path resolution that rejects `..` traversal, symlinks outside root, and undeclared write flags". FR7 requires that a denied file access reveal nothing about private files.

## Goals

- No request reaches a file outside a mount.
- A denied path gives the same result whether or not the target exists.
- In-memory and live stores behave alike.

## Non-Goals

- Rename, delete, permissions, links, timestamps and directory creation. The PRD does not ask for them.
- Protection from another host process that has write access to the mount source and replaces files with other regular files.

## Proposed Design

### Path grammar

A guest path is valid when:

- it is 1 to 4,096 bytes of UTF-8 and starts with `/`;
- it has no NUL, backslash, control byte or empty component, and no trailing `/` except in `/` itself;
- no component is `.` or `..`;
- no component exceeds 255 bytes.

A path with a `..` component gives `FsTraversal`, even if it also breaks another rule. Other violations give `FsPathSyntax`. Paths are never normalized. A path that needs normalization is rejected, so the checked path is the opened path.

### Mounts

A mount maps a guest directory to a named source. The path must equal the mount path or continue it at a component boundary; otherwise the reason is `FsScope`. Mounts may not nest, and that is checked when the manifest loads. A write to a mount with `write: false` gives `FsWrite`. A write that ends past `max_file_bytes` gives `FsSize`. A read past the end returns 0.

`check_fs` gives the first of these reasons that applies: grant, path syntax, scope, write flag, size. `Fs.Policed` then compares the path and the written data with the credentials, calls the store, and compares the answer of `read` and `list`. The numbers of `stat` are not compared.

The manifest holds a source name, not a host path. The embedder binds names to directories, and the CLI does so with `--mount fixtures=./dir`. A manifest from an untrusted plugin therefore cannot choose a host path.

### Store service

```blood
namespace hematome.cap

pub service FsStore {
    fn read(mount: u32, path: hematome.taint.Cleared, offset: u64, max: u32) -> Vec<u8> fails { CapError };
    fn write(mount: u32, path: hematome.taint.Cleared, offset: u64, move data: hematome.taint.Cleared, how: WriteHow) -> u32 fails { CapError };
    fn stat(mount: u32, path: hematome.taint.Cleared) -> FileInfo fails { CapError };
    fn list(mount: u32, path: hematome.taint.Cleared, start: u32, max: u32) -> Vec<u8> fails { CapError };
}
```

`path` is relative to the mount and already checked. It is empty for the mount itself.

- `FsStore.Memory(files)` keeps paths and contents in a vector of the embedder, who finds the files there after the run. The browser and the tests use it. It has no symlinks and no empty directories. All its files together have at most 64 MiB, and a write beyond that is `IO`, because one byte at a high offset would otherwise fill the memory of the host.
- `host.DirStore` holds one directory descriptor per mount.

### Live walk

For each component except the last, `DirStore` calls `open_dir_at_nofollow` on the current descriptor. The last component is opened relative to its parent with no-follow and close-on-exec flags. The result must be a regular file for read and write; devices, sockets and FIFOs give `IO`. Files are opened non-blocking so that a FIFO cannot stall the open.

A symlink in any position gives reason `FsSymlink`, even when its target is inside the mount. The PRD requires rejecting only links that leave the root. Deciding that requires following the link, which opens a window for replacement and makes the result depend on files outside the mount. The refusal depends only on the mount's own contents, which the guest is allowed to see.

`FsSymlink` is the one reason that comes from the store rather than from `check_fs`. INV-CAP-2 still holds for denied resources, because the link itself is an allowed resource.

`std.os.DirFd` operations need `std.os.Libc`. That is why `DirStore` lives in `host`.

### Failure modes

| Failure | Guest result |
|---|---|
| Missing file in an allowed mount | `NOT_FOUND` |
| Reading a directory | `IS_DIR` |
| Listing a file, or a path that continues after a file | `NOT_DIR` |
| Creating a file in a directory that does not exist | `NOT_FOUND` |
| Writing nothing beyond the end | Success; the file does not grow |
| Disk full or I/O error | `IO` |
| Creating a file that exists, with create flag | Success; the flag means create if missing |

Writes are not atomic. A run that ends in a trap leaves earlier writes in place. A caller that needs all-or-nothing results should mount a temporary directory.

## Alternatives Considered

- **Resolve the full path, then compare prefixes.** Simple and common. Rejected: the check and the open are separate steps, so a link can change between them.
- **`openat2` with `RESOLVE_BENEATH`.** The kernel does the walk atomically. Rejected as the base: it exists only on Linux, and macOS is a supported host. It can be added as an optimization behind the same tests.
- **Copy the mount into memory first.** It removes races. Rejected: startup cost grows with the mount, and writes need copying back.
- **File descriptors for guests.** Fewer path walks. Rejected: handles add state that the model, the transcript and replay would all need to track.

## Drawbacks

- Mounts that contain symlinks, such as some package trees, are only partly readable.
- Each call walks the path again.

## Migration / Rollout

`FsStore.Memory` and the checks land first. `DirStore` follows with the same test suite run against both.

## Testing Strategy

- A shared suite in `host`, the one package that sees both, runs against `Memory` and `DirStore`.
- Path table: `../../etc/passwd`, `/data/../x`, `/data//x`, `/data/./x`, `/data\x`, `/database/x` against mount `/data`, an embedded NUL, and a 4,097-byte path.
- `DirStore` with a link to `/etc`, a link to a sibling inside the mount, a link as the last component, a dangling link and a FIFO.
- Non-interference test: run one guest against two hosts that differ only outside the mount, and require equal transcripts and memory hashes.
- A race test swaps a directory for a symlink in a loop during 10,000 reads; no read returns content from outside the mount.

## Open Questions

None.

## References

- PRD section 2, `Fs`; FR7
- [RFC-0006](RFC-0006-capability-manifest-and-policy.md)
