#!/bin/sh
# Builds the version of the Lean model that the machine pins (RFC-0012, spec lock). If spec/ has moved
# on to another version, this checks out the files of spec/ from the tag spec-vN.
set -eu
cd "$(dirname "$0")/.."
pin=$(sed -n 's/^pub const SPEC_VERSION: u32 = \([0-9][0-9]*\)$/\1/p' vm/spec_version.blood)
[ -n "$pin" ] || { echo "vm/spec_version.blood has no SPEC_VERSION" >&2; exit 1; }
if [ "$pin" != "$(cat spec/VERSION)" ]; then
  git diff --quiet HEAD -- spec || { echo "spec/ has uncommitted changes" >&2; exit 1; }
  git checkout "spec-v$pin" -- spec
  [ "$pin" = "$(cat spec/VERSION)" ] || { echo "the tag spec-v$pin has another version" >&2; exit 1; }
fi
echo "model version $pin"
cd spec && lake build hematome-spec
