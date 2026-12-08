#!/usr/bin/env bash
# Signs and checksums every file in a directory of release artifacts.
#
#   sign.sh <directory>
#
# Writes <file>.asc (a detached, ASCII-armored GPG signature) beside each file, then SHA256SUMS
# and SHA256SUMS.asc covering all of them. Verify a download with:
#
#   sha256sum --check --ignore-missing SHA256SUMS
#   gpg --verify SHA256SUMS.asc SHA256SUMS
#
# The key comes from SDK_SIGNING_KEY (an ASCII-armored private key) and, if it has one, its
# passphrase from SDK_SIGNING_PASSPHRASE. Without a key the artifacts are checksummed but not
# signed, unless REQUIRE_SIGNATURE is "true", in which case the build fails: nothing is published
# unsigned.
set -euo pipefail

dir="${1:?usage: sign.sh <directory>}"
cd "$dir"

shopt -s nullglob
files=()
for file in *; do
  case "$file" in
    *.asc | SHA256SUMS) ;;
    *) [ -f "$file" ] && files+=("$file") ;;
  esac
done

if [ "${#files[@]}" -eq 0 ]; then
  echo "sign.sh: no artifacts in $dir" >&2
  exit 1
fi

sha256sum "${files[@]}" > SHA256SUMS

if [ -z "${SDK_SIGNING_KEY:-}" ]; then
  if [ "${REQUIRE_SIGNATURE:-false}" = "true" ]; then
    echo "sign.sh: SDK_SIGNING_KEY is not set; refusing to publish unsigned artifacts." >&2
    exit 1
  fi
  echo "sign.sh: SDK_SIGNING_KEY is not set; artifacts are checksummed but not signed."
  cat SHA256SUMS
  exit 0
fi

GNUPGHOME="$(mktemp -d)"
export GNUPGHOME
trap 'gpgconf --kill gpg-agent >/dev/null 2>&1 || true; rm -rf -- "$GNUPGHOME"' EXIT
chmod 700 "$GNUPGHOME"

printf '%s\n' "$SDK_SIGNING_KEY" | gpg --batch --quiet --import

sign() {
  gpg --batch --yes --pinentry-mode loopback --passphrase-fd 3 \
    --armor --detach-sign --output "$1.asc" "$1" 3<<<"${SDK_SIGNING_PASSPHRASE:-}"
}

for file in "${files[@]}" SHA256SUMS; do
  sign "$file"
  gpg --batch --quiet --verify "$file.asc" "$file" 2>/dev/null
done

cat SHA256SUMS
echo "signed by:"
gpg --batch --list-secret-keys --with-colons | awk -F: '$1 == "fpr" { print "  " $10; exit }'
