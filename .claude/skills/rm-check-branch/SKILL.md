---
name: rm-check-branch
description: Run Biome format checks, ESLint, and TypeScript type-checking scoped only to files changed on the current branch vs. the base branch (main). Much faster than full-repo checks. Use after implementing a feature or making code changes to catch lint/type errors before opening a PR.
---

# Branch-Scoped Format + Lint + Typecheck

Runs Biome's format check, ESLint and `tsc` only against files changed on this branch versus `main`, rather than the entire repo. Errors in unchanged files are ignored.

## Full runnable script

```bash
BASE=${1:-main}
CHANGED=$(git diff "$BASE"...HEAD --name-only --diff-filter=ACMR)

if [ -z "$CHANGED" ]; then
  echo "No changed files vs $BASE. Nothing to check."
  exit 0
fi

echo "Changed files vs $BASE:"
echo "$CHANGED"

# --- Biome ---
echo ""
echo "=== Biome format ==="
echo "$CHANGED" | tr '\n' '\0' | xargs -0 bunx biome format --no-errors-on-unmatched || true

# --- ESLint ---
LINT_FILES=$(echo "$CHANGED" | grep -E '\.(ts|tsx|js|jsx|mjs|cjs)$' || true)
echo ""
echo "=== ESLint ==="
if [ -z "$LINT_FILES" ]; then
  echo "No lintable files changed."
else
  echo "$LINT_FILES" | tr '\n' '\0' | xargs -0 bunx eslint || true
fi

# --- TypeScript ---
TS_FILES=$(echo "$CHANGED" | grep -E '\.(ts|tsx)$' || true)
echo ""
echo "=== TypeScript ==="
if [ -z "$TS_FILES" ]; then
  echo "No TypeScript files changed."
else
  PATTERN=$(echo "$TS_FILES" | sed 's|.*/||' | paste -sd '|' -)
  TSC_OUTPUT=$(bunx tsc --noEmit 2>&1 || true)
  FILTERED=$(echo "$TSC_OUTPUT" | grep -E "($PATTERN)" || true)

  if [ -z "$FILTERED" ]; then
    echo "No type errors in changed files."
  else
    echo "$FILTERED"
  fi

  SUMMARY=$(echo "$TSC_OUTPUT" | grep -E "^Found [0-9]+" || true)
  [ -n "$SUMMARY" ] && echo "" && echo "tsc summary (whole project): $SUMMARY"
fi
```

## Usage notes

- Default base is `main`. To diff against a different base: `/rm-check-branch <base>`.
- Biome reports files that need formatting; fix them with `bunx biome format --write <files>`. `--no-errors-on-unmatched` skips files Biome doesn't handle (Markdown, SQL).
- `--diff-filter=ACMR` excludes deleted files (they can't be linted or type-checked).
- `tsc` must type-check the whole project to resolve cross-file types, but only errors referencing changed files are surfaced.
- The grep pattern matches on **filename only**, so an `index.ts` in two directories would show errors for both — acceptable when scoping to a branch diff.
- Type errors in **unchanged** files are intentionally hidden — they pre-existed this branch.
