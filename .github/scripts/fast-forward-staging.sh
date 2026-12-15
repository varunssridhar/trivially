#!/usr/bin/env bash
# Fast-forward the staging branch to the commit this workflow run was triggered by.
# Never forces: if staging has commits that are not in main, fail and say so.
set -euo pipefail

remote="${REMOTE:-origin}"
target="${TARGET_BRANCH:-staging}"
source_sha="${SOURCE_SHA:-HEAD}"

if ! git fetch --quiet "$remote" "$target"; then
  echo "::error title=Cannot fast-forward $target::Could not fetch $target from $remote. Does the branch exist? Create it with: git push $remote origin/main:$target"
  exit 1
fi

staging_sha="$(git rev-parse FETCH_HEAD)"
source_sha="$(git rev-parse "$source_sha")"

if [ "$staging_sha" = "$source_sha" ]; then
  echo "$target is already at ${source_sha:0:7}. Nothing to do."
  exit 0
fi

if ! git merge-base --is-ancestor "$staging_sha" "$source_sha"; then
  echo "::error title=Cannot fast-forward $target::$target (${staging_sha:0:7}) has commits that are not in main, so it cannot be fast-forwarded to ${source_sha:0:7}. Nothing was pushed. To fix it, move $target back to main yourself (for example: git push --force-with-lease $remote origin/main:$target), or merge the extra commits into main first."
  exit 1
fi

git push "$remote" "$source_sha:refs/heads/$target"
echo "Fast-forwarded $target from ${staging_sha:0:7} to ${source_sha:0:7}."
