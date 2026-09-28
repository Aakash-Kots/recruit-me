#!/usr/bin/env bash
# Clones one submission into a review slot: clone.sh <fullName> <baselineSha> <headSha> <repoDir>.
# Auth arrives only as GIT_CONFIG_* in this process's env, so nothing is written to disk.
set -euo pipefail

git init -q "$4"
cd "$4"
# Symlinks land as plain files, so nothing in the tree points into another slot.
git config core.symlinks false
git config core.hooksPath /dev/null
git remote add origin "https://github.com/$1.git"
# Full history with blobs on demand; never shallow, since merge-base needs the history.
git fetch -q --no-tags --filter=blob:none origin "$3" "$2"
git checkout -q --detach "$3"
# Fetches every changed blob on both sides while the auth header is still present.
git diff --stat "$2" "$3" > /dev/null
git merge-base "$2" "$3"
