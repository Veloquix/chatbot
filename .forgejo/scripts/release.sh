#!/usr/bin/env bash
# Cuts a release of this repository: a tag, a page under Releases, and every file the run built
# attached to it, so anyone can download and verify them by hand.
#
#   release.sh <artifacts> <tag> <title> [<notes file>]
#
# <artifacts> is where the run's workflow artifacts were downloaded. Every directory in it that
# holds a SHA256SUMS is one job's signed output. Those files are checked against their lists,
# gathered into one directory and signed again as a set (sign.sh), so the release carries a
# <file>.asc beside each file, and one SHA256SUMS and SHA256SUMS.asc covering all of them.
#
# Needs GITHUB_SERVER_URL, GITHUB_REPOSITORY and GITHUB_SHA, which the runner sets; RELEASE_TOKEN,
# a token that may write to the repository; and the signing key sign.sh reads. The tag is made at
# GITHUB_SHA. A release that is already there is completed, not replaced: the files it holds are
# left alone, so a re-run is harmless.
set -euo pipefail

artifacts="${1:?usage: release.sh <artifacts> <tag> <title> [<notes file>]}"
tag="${2:?}"
title="${3:?}"
notes="${4:-/dev/null}"
: "${GITHUB_SERVER_URL:?}" "${GITHUB_REPOSITORY:?}" "${GITHUB_SHA:?}" "${RELEASE_TOKEN:?}"

scripts="$(cd "$(dirname "$0")" && pwd)"
api="${GITHUB_SERVER_URL}/api/v1/repos/${GITHUB_REPOSITORY}"
work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT

# The files, from every job, in one place.
staging="$work/release"
mkdir "$staging"
while IFS= read -r -d '' sums; do
  dir="$(dirname "$sums")"
  (cd "$dir" && sha256sum --check --strict --quiet SHA256SUMS)
  for file in "$dir"/*; do
    [ -f "$file" ] || continue
    name="$(basename "$file")"
    case "$name" in
      SHA256SUMS | *.asc) continue ;;
    esac
    if [ -e "$staging/$name" ]; then
      echo "release.sh: more than one job produced ${name}" >&2
      exit 1
    fi
    cp -- "$file" "$staging/$name"
  done
done < <(find "$artifacts" -type f -name SHA256SUMS -print0 | sort -z)

if [ -z "$(ls -A "$staging")" ]; then
  echo "release.sh: no signed artifacts under ${artifacts}" >&2
  exit 1
fi

REQUIRE_SIGNATURE=true "$scripts/sign.sh" "$staging"

# request <method> <url> [curl arguments...]: the answer goes to $work/response, its status to $status.
status=""
request() {
  local method="$1" url="$2"
  shift 2
  status="$(curl --silent --show-error --output "$work/response" --write-out '%{http_code}' \
    --request "$method" --header "Authorization: token ${RELEASE_TOKEN}" \
    --header 'Accept: application/json' "$@" "$url")"
}

fail() {
  echo "release.sh: $1 (HTTP ${status})" >&2
  if [ -s "$work/response" ]; then
    cat "$work/response" >&2
    echo >&2
  fi
  exit 1
}

# The release itself: the one this tag already has, or a new one at this commit.
request GET "$api/releases/tags/$tag"
if [ "$status" = 404 ]; then
  jq --null-input --arg tag "$tag" --arg sha "$GITHUB_SHA" --arg name "$title" --rawfile body "$notes" \
    '{tag_name: $tag, target_commitish: $sha, name: $name, body: $body, draft: false, prerelease: false}' \
    > "$work/release.json"
  request POST "$api/releases" --header 'Content-Type: application/json' --data-binary "@$work/release.json"
  case "$status" in
    201) echo "created release ${tag}" ;;
    409) request GET "$api/releases/tags/$tag" ;;
    *) fail "could not create release ${tag}" ;;
  esac
fi
case "$status" in
  200 | 201) ;;
  *) fail "could not read release ${tag}" ;;
esac

id="$(jq --raw-output '.id' "$work/response")"
jq --raw-output '.assets[]?.name' "$work/response" > "$work/attached"

for file in "$staging"/*; do
  name="$(basename "$file")"
  if grep --quiet --line-regexp --fixed-strings -- "$name" "$work/attached"; then
    echo "already attached: ${name}"
    continue
  fi
  request POST "$api/releases/$id/assets?name=$(jq --null-input --raw-output --arg name "$name" '$name | @uri')" \
    --form "attachment=@${file}"
  [ "$status" = 201 ] || fail "could not attach ${name}"
  echo "attached ${name}"
done

echo "released: ${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/releases/tag/${tag}"
