#!/usr/bin/env bash
# Computes the version of this run once, so the web packages, the script-tag files and the relay in
# every language carry the same stamp.
#
# The scheme is the Veloquix one: YYYY.M.D.<run>. Each ecosystem gets that stamp in the closest
# form its own rules allow:
#
#   version   2026.12.8.41                    the stamp itself
#   nuget     2026.12.8.41[-feature-x]        as is
#   maven     2026.12.8.41[-feature-x]        as is
#   npm       2026.1208.41[-feature-x]        semver has three parts, so month and day share one
#   python    2026.12.8.41[.dev0]             PEP 440 has no free-form suffix; .dev0 marks a branch build
#   go        v1.20261208.41[-feature-x]      semver, and a major above 1 would have to be in the import path
#
# Pushes to the release branch publish clean versions. Pushes to feature/* and bugfix/* publish
# prereleases. Pull requests and everything else only build and test.
set -euo pipefail

release_branch="${RELEASE_BRANCH:-trunk}"
ref="${GITHUB_REF_NAME:?}"
event="${GITHUB_EVENT_NAME:?}"
run="${GITHUB_RUN_NUMBER:?}"

sanitize() {
  printf '%s' "$1" | tr '/_' '--' | tr -cd 'A-Za-z0-9-'
}

modifier=""
python_modifier=""
publish="false"
release="false"

if [ "$event" = "pull_request" ]; then
  :
elif [ "$ref" = "$release_branch" ]; then
  publish="true"
  release="true"
elif [[ "$ref" == feature/* ]]; then
  modifier="-feature-$(sanitize "${ref#feature/}")"
  python_modifier=".dev0"
  publish="true"
elif [[ "$ref" == bugfix/* ]]; then
  modifier="-bugfix-$(sanitize "${ref#bugfix/}")"
  python_modifier=".dev0"
  publish="true"
fi

version="$(date -u +%Y.%-m.%-d).${run}"

{
  echo "version=${version}"
  echo "nuget=${version}${modifier}"
  echo "maven=${version}${modifier}"
  echo "npm=$(date -u +%Y.%-m%d).${run}${modifier}"
  echo "python=${version}${python_modifier}"
  echo "go=v1.$(date -u +%Y%m%d).${run}${modifier}"
  echo "publish=${publish}"
  echo "release=${release}"
} | tee -a "${GITHUB_OUTPUT:-/dev/null}"
