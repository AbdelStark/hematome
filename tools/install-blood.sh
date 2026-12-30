#!/bin/sh
# Installs the pinned Blood compiler into DIR for CI. The archive is checked against
# tools/blood.sha256 before it is unpacked, also when it comes from a cache.
# usage: install-blood.sh DIR
set -eu

version=0.0.27
dir=$1
sums=$(cd "$(dirname "$0")" && pwd)/blood.sha256

case "$(uname -s)-$(uname -m)" in
  Linux-x86_64) platform=linux-x86_64 ;;
  Linux-aarch64) platform=linux-arm64 ;;
  Darwin-arm64) platform=macos-arm64 ;;
  *) echo "install-blood: no Blood release for $(uname -s) $(uname -m)" >&2; exit 1 ;;
esac
archive=blood-$version-$platform.tar.gz

mkdir -p "$dir"
cd "$dir"
[ -f "$archive" ] || curl -fsSL --retry 3 -o "$archive" \
  "https://github.com/anomalyco/blood/releases/download/v$version/$archive"

want=$(awk -v name="$archive" '$2 == name { print $1 }' "$sums")
have=$(shasum -a 256 "$archive" | cut -d ' ' -f 1)
if [ -z "$want" ] || [ "$have" != "$want" ]; then
  echo "install-blood: checksum mismatch for $archive: want ${want:-none}, have $have" >&2
  rm -f "$archive"
  exit 1
fi

mkdir -p toolchain
tar -xzf "$archive" -C toolchain
