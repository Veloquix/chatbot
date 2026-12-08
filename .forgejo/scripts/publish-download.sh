#!/usr/bin/env bash
# Uploads a directory of release artifacts, with their signatures and checksums, to this Forgejo's
# generic package registry so anyone can download and verify them without a package manager.
#
#   publish-download.sh <directory> <package> <version>
#
# Files land at <server>/api/packages/<owner>/generic/<package>/<version>/<file>. Needs
# PACKAGES_URL (the registry root, e.g. https://code.veloquix.com/api/packages/Veloquix) and
# PACKAGES_TOKEN. A file that is already there is left alone, so a re-run is harmless.
set -euo pipefail

dir="${1:?usage: publish-download.sh <directory> <package> <version>}"
package="${2:?}"
version="${3:?}"
: "${PACKAGES_URL:?}" "${PACKAGES_TOKEN:?}"

for file in "$dir"/*; do
  [ -f "$file" ] || continue
  name="$(basename "$file")"
  status="$(curl --silent --show-error --output /dev/null --write-out '%{http_code}' \
    --header "Authorization: token ${PACKAGES_TOKEN}" \
    --upload-file "$file" \
    "${PACKAGES_URL}/generic/${package}/${version}/${name}")"
  case "$status" in
    201) echo "uploaded ${name}" ;;
    409) echo "already published: ${name}" ;;
    *) echo "publish-download.sh: ${name} failed with HTTP ${status}" >&2; exit 1 ;;
  esac
done
