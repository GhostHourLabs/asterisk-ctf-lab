#!/usr/bin/env bash
# Fetch + verify the guest base images once. Idempotent.
#   Debian 12 generic cloud  -> dumper, attacker   (SHA512)
#   Ubuntu 24.04 cloud image -> target             (SHA256; has the asterisk pkg)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/lib.sh"

need curl
ensure_dirs
cd "$IMG_DIR"

# fetch <url> <sums-url> <filename> <sha-tool> <sums-file>
fetch() {
  local url="$1" sums_url="$2" name="$3" tool="$4" sums="$5" want got
  if [ -f "$name" ]; then log "base image already present: $IMG_DIR/$name"; return 0; fi
  log "downloading $name..."
  curl -fL --proto '=https' -o "$name.part" "$url"
  log "verifying $tool..."
  curl -fsSL --proto '=https' -o "$sums" "$sums_url"
  # Debian lists "<hash>  <name>", Ubuntu "<hash> *<name>".
  want="$(awk -v n="$name" '{f=$2; sub(/^\*/,"",f)} f==n {print $1}' "$sums")"
  [ -n "$want" ] || die "could not find checksum for $name in $sums"
  got="$("$tool" "$name.part" | awk '{print $1}')"
  [ "$want" = "$got" ] || die "checksum mismatch for $name! want=$want got=$got"
  mv "$name.part" "$name"
  log "base image ready: $IMG_DIR/$name"
}

fetch "$BASE_IMAGE_URL"   "$BASE_IMAGE_SHA_URL"   "$BASE_IMAGE"   sha512sum SHA512SUMS
fetch "$TARGET_IMAGE_URL" "$TARGET_IMAGE_SHA_URL" "$TARGET_IMAGE" sha256sum SHA256SUMS
