#!/bin/sh
# Build the site and publish it to the gh-pages branch of `origin`, which GitHub Pages serves.
# The branch holds one commit (the generated tiles are a build product, not history worth keeping).
#
#   tools/deploy.sh            build and publish
#   tools/deploy.sh --dry      build only, and report what would be published
set -eu
cd "$(dirname "$0")/.."

[ -f public/data/terrain/meta.json ] || { echo "no tiles in public/data - run the pipeline first (see README.md)" >&2; exit 1; }
remote=$(git remote get-url origin)
rev=$(git rev-parse --short HEAD 2>/dev/null || echo "uncommitted")

npm run typecheck
npm run build
touch dist/.nojekyll
echo "site: $(du -sh dist | cut -f1), $(find dist -type f | wc -l | tr -d ' ') files"
[ "${1:-}" = "--dry" ] && exit 0

cd dist
rm -rf .git
git init -q -b gh-pages
git add -A
git -c user.name="$(git -C .. config user.name)" -c user.email="$(git -C .. config user.email)" commit -q -m "Deploy $rev"
git push -q -f "$remote" gh-pages
rm -rf .git
echo "published $rev to gh-pages"
