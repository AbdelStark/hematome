#!/bin/sh
# Builds site/demo/out/hematome-site.wasm from the packages `wasm` and `vm` of this repository.
# Needs the pinned Blood, a Clang with the wasm32 backend and a matching wasm-ld (see CONTRIBUTING.md).
set -eu

root=$(cd "$(dirname "$0")/../.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -R "$root/wasm" "$root/vm" "$work"
mkdir "$work/demo"
cp "$root/site/demo/"*.blood "$work/demo"
toolchain=$(sed -n 's/.*toolchain: *"\(.*\)".*/\1/p' "$root/workspace.blood")
printf 'Workspace { members: ["wasm", "vm", "demo"], toolchain: "%s" }\n' "$toolchain" > "$work/workspace.blood"
mkdir -p "$root/site/demo/out"
cd "$work"
blood build hematome.site --target wasm32-unknown-unknown --emit cdylib --release -o "$root/site/demo/out/hematome-site.wasm"
