#!/bin/sh
# Builds the Chrome Web Store upload: only the files the extension runs (no tests, no store assets).
set -eu
cd "$(dirname "$0")"
./configure.sh >/dev/null # manifest.json from the template and .env / OAUTH_CLIENT_ID
version=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' manifest.json)
out="awesome-bookmarks-$version.zip"
if grep -q 'YOUR_CLIENT_ID' manifest.json; then
  if [ "${ALLOW_NO_GOOGLE:-}" = "1" ]; then
    echo "Note: building without Google features (ALLOW_NO_GOOGLE=1)." >&2
  else
    echo "No OAuth client ID: set OAUTH_CLIENT_ID or .env, or set ALLOW_NO_GOOGLE=1 for a build without Google features." >&2
    exit 1
  fi
fi
rm -f "$out"
zip -qr "$out" manifest.json ./*.html ./*.css ./*.js icons brand -x "*.DS_Store"
echo "$out"
