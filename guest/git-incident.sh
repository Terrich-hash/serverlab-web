#!/bin/sh
set -eu
lab=/root/serverlab
repo="$lab/release-repo"
PATH="$lab/tools:$PATH"
export PATH GIT_CONFIG_NOSYSTEM=1 GIT_PAGER=cat
case "${1:-}" in
  start)
    mkdir -p "$lab/tools" "$repo"
    cp /mnt/git-i386 "$lab/tools/git"
    chmod 0755 "$lab/tools/git"
    cd "$repo"
    git init -q -b main
    git config user.name 'ServerLab Operator'
    git config user.email 'operator@serverlab.invalid'
    git config commit.gpgsign false
    git config core.editor vi
    printf 'timeout_seconds=10\nretry_count=1\n' > service.conf
    git add service.conf
    git commit -qm 'Configure worker defaults'
    git branch release-retries
    printf 'timeout_seconds=30\nretry_count=1\n' > service.conf
    git commit -qam 'Allow slow inventory requests to finish'
    git rev-parse HEAD > "$lab/git-main-tip"
    git checkout -q release-retries
    printf 'timeout_seconds=10\nretry_count=3\n' > service.conf
    git commit -qam 'Retry transient inventory errors'
    git rev-parse HEAD > "$lab/git-release-tip"
    git checkout -q main
    if git merge --no-edit release-retries; then
      printf 'Expected a merge conflict during lab setup.\n' >&2
      exit 1
    fi
    [ -n "$(git ls-files -u -- service.conf)" ]
    git --version
    printf '\nRepository: %s\nStart with git status.\n' "$repo"
    ;;
  check)
    reject() { printf '%s\nNOT RECOVERED\n' "$1"; exit 1; }
    cd "$repo" || reject 'The lab repository could not be found.'
    [ "$(git symbolic-ref --short HEAD 2>/dev/null || :)" = main ] || reject 'Verify the completed merge on main.'
    [ ! -e .git/MERGE_HEAD ] || reject 'The merge is still in progress. Resolve, stage, and commit it.'
    expected_parents="$(cat "$lab/git-main-tip") $(cat "$lab/git-release-tip")"
    [ "$(git show -s --format=%P HEAD 2>/dev/null || :)" = "$expected_parents" ] ||
      reject 'HEAD must be a merge commit that preserves both original branch tips.'
    # Read the committed file, not the index or working copy; order and CRLF do not matter.
    if ! git show HEAD:service.conf | awk '
      { sub(/\r$/, "") }
      /^[[:space:]]*($|#)/ { next }
      $0 == "timeout_seconds=30" { timeout++; next }
      $0 == "retry_count=3" { retries++; next }
      { unexpected=1 }
      END { exit !(timeout == 1 && retries == 1 && !unexpected) }
    '; then
      reject 'The merge commit must retain both fixes in service.conf.'
    fi
    [ -z "$(git status --porcelain)" ] || reject 'The merge is committed, but the working tree still has changes.'
    printf 'Both branch tips and both settings are intact.\nREPAIR VERIFIED\n'
    ;;
  *) exit 2 ;;
esac
