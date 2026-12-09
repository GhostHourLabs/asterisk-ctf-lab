#!/usr/bin/env bash
# Fetch + verify the Debian 12 cloud base image once. Idempotent.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/lib.sh"

need curl
ensure_dirs
cd "$IMG_DIR"

if [ -f "$BASE_IMAGE" ]; then
  log "base image already present: $IMG_DIR/$BASE_IMAGE"
  exit 0
fi

log "downloading base image..."
curl -fL --proto '=https' -o "$BASE_IMAGE.part" "$BASE_IMAGE_URL"

log "verifying SHA512..."
curl -fsSL --proto '=https' -o SHA512SUMS "$BASE_IMAGE_SHA_URL"
want="$(grep " $BASE_IMAGE\$" SHA512SUMS | awk '{print $1}')"
[ -n "$want" ] || die "could not find checksum for $BASE_IMAGE in SHA512SUMS"
got="$(sha512sum "$BASE_IMAGE.part" | awk '{print $1}')"
[ "$want" = "$got" ] || die "checksum mismatch! want=$want got=$got"

mv "$BASE_IMAGE.part" "$BASE_IMAGE"
log "base image ready: $IMG_DIR/$BASE_IMAGE"
