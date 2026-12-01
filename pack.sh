#!/bin/sh
# Builds the Chrome Web Store upload: only the files the extension runs (no tests, no store
# assets, no dev-reload.js). Fails instead of shipping a broken or development package.
set -eu
cd "$(dirname "$0")"

./configure.sh >/dev/null # manifest.json from the template and .env / OAUTH_CLIENT_ID

version=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' manifest.json)
[ -n "$version" ] || { echo "manifest.json has no version." >&2; exit 1; }
out="awesome-bookmarks-$version.zip"

if grep -q 'YOUR_CLIENT_ID' manifest.json; then
  if [ "${ALLOW_NO_GOOGLE:-}" = "1" ]; then
    echo "Note: building without Google features (ALLOW_NO_GOOGLE=1)." >&2
  else
    echo "No OAuth client ID: set OAUTH_CLIENT_ID or .env, or set ALLOW_NO_GOOGLE=1 for a build without Google features." >&2
    exit 1
  fi
fi

# Stage exactly what ships. dev-reload.js is a development aid: leave the file out and strip
# its <script> tags, so the published pages never ask for a file that isn't there.
stage=$(mktemp -d "${TMPDIR:-/tmp}/awesome-bookmarks-pack.XXXXXX")
trap 'rm -rf "$stage"' EXIT INT TERM
cp manifest.json "$stage"/
for f in ./*.html ./*.css ./*.js; do
  [ "$f" = "./dev-reload.js" ] && continue
  cp "$f" "$stage"/
done
cp -R icons brand "$stage"/
for f in "$stage"/*.html; do
  sed '/<script[^>]*src="dev-reload.js"[^>]*><\/script>/d' "$f" > "$f.tmp"
  mv "$f.tmp" "$f"
done

# Preflight: the files the pages need, no development leftovers, and a manifest that only
# points at files in the package.
required="manifest.json newtab.html options.html style.css glass.css wallpaper.css options.css
app.js settings.js drive-sync.js widgets.js tasks.js history-import.js html-import.js
icons/icon16.png icons/icon32.png icons/icon48.png icons/icon128.png"
for f in $required; do
  [ -f "$stage/$f" ] || { echo "Package is missing $f." >&2; exit 1; }
done
[ ! -e "$stage/dev-reload.js" ] || { echo "dev-reload.js must not ship." >&2; exit 1; }
if grep -Rqs 'dev-reload.js' "$stage"/*.html; then
  echo "A packaged page still loads dev-reload.js." >&2
  exit 1
fi
for f in $(grep -oE '[A-Za-z0-9_./-]+\.(html|css|js|png)' "$stage/manifest.json" | sort -u); do
  [ -f "$stage/$f" ] || { echo "manifest.json points at a missing $f." >&2; exit 1; }
done

# Reproducible archive: fixed timestamps, sorted names, no extra file attributes.
find "$stage" -exec touch -t 202001010000 {} +
out_path=$(pwd)/$out
rm -f "$out"
( cd "$stage" && find . -type f ! -name '.DS_Store' | sed 's|^\./||' | LC_ALL=C sort | zip -qX "$out_path" -@ )

# Nothing development-only may survive in the ZIP.
if unzip -Z1 "$out" | grep -Eq '^(dev-reload\.js|tests/|tools/|store/|manifest\.template\.json|configure\.sh|pack\.sh|\.env)'; then
  echo "The package contains development files:" >&2
  unzip -Z1 "$out" | grep -E '^(dev-reload\.js|tests/|tools/|store/|manifest\.template\.json|configure\.sh|pack\.sh|\.env)' >&2
  exit 1
fi

echo "$out"
