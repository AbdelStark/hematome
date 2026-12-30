#!/bin/sh
# Builds the command for this platform, packs it into DIR, and runs two modules with the packed file.
# usage: archive.sh VERSION DIR
set -eu

case "$(uname -s)-$(uname -m)" in
  Linux-x86_64) platform=linux-x86_64 ;;
  Linux-aarch64) platform=linux-arm64 ;;
  Darwin-arm64) platform=macos-arm64 ;;
  *) echo "archive: no release for $(uname -s) $(uname -m)" >&2; exit 1 ;;
esac
name=hematome-$1-$platform
mkdir -p "$2"
out=$(cd "$2" && pwd)
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

mkdir "$work/$name" "$work/unpacked"
# By default Blood builds for processors with AVX2 on x86-64.
BLOOD_CPU=generic blood build hematome.cli.main --release -o "$work/$name/hematome"
cp LICENSE NOTICE "$work/$name"
tar -czf "$out/$name.tar.gz" -C "$work" "$name"

tar -xzf "$out/$name.tar.gz" -C "$work/unpacked"
echo '{"schema":"hematome.manifest/1"}' > "$work/none.json"
# usage: expect CODE OUTPUT MODULE [ARGUMENT]...
expect() {
  code=$1 want=$2 module=$3
  shift 3
  got=0
  have=$("$work/unpacked/$name/hematome" run "$module" --manifest "$work/none.json" "$@" 2>&1) || got=$?
  [ "$got $have" = "$code $want" ] || { echo "archive: $module gave \"$have\" and exit code $got" >&2; exit 1; }
}
expect 0 i32:55 bench/workloads/fib.wasm --arg i32:10
expect 4 'trap 9 CallDepthExceeded in function 0, instruction 0, byte 32' parity/golden/1/depth.wasm
echo "archive: $out/$name.tar.gz"
