#!/bin/sh
# Downloads URL into DIR unless the file is already there, and checks it against
# tools/downloads.sha256 either way, so a cached copy is verified too.
# usage: fetch.sh URL DIR
set -eu

name=${1##*/}
file=$2/$name
mkdir -p "$2"
[ -f "$file" ] || curl -fsSL --retry 3 -o "$file" "$1"

want=$(awk -v name="$name" '$2 == name { print $1 }' "$(dirname "$0")/downloads.sha256")
have=$(shasum -a 256 "$file" | cut -d ' ' -f 1)
if [ -z "$want" ] || [ "$have" != "$want" ]; then
  echo "fetch: checksum mismatch for $name: want ${want:-none}, have $have" >&2
  rm -f "$file"
  exit 1
fi
