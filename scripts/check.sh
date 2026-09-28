#!/bin/bash
# Runs every check we need locally and summarizes results.
# lint and test run in parallel; build and typecheck run sequentially after
# to avoid OOM kills from running the Next.js build alongside other processes.

set -o pipefail

# This is a code-correctness gate, not a config check, so it must run without
# live credentials. `next build` collects page data for /api/auth/[...all],
# which constructs the Postgres pool and throws on an unset connection string.
export SKIP_ENV_VALIDATION="${SKIP_ENV_VALIDATION:-1}"

# Guarded on .env too: exported vars beat .env files in Next, so setting this
# unconditionally would shadow a real connection string.
if [ ! -e .env ] && [ -z "$DATABASE_URL" ] && [ -z "$DATABASE_POOL_URL" ]; then
  export DATABASE_URL="postgresql://placeholder:placeholder@127.0.0.1:5432/placeholder"
  echo ""
  echo "  NOTE: no DATABASE_URL set - using a placeholder so the build can run."
  echo "        Nothing connects to it. Set a real one to exercise DB code paths."
fi

TMPDIR=$(mktemp -d)
trap 'rm -rf "$TMPDIR"' EXIT

PIDS=()

# Phase 1: lint + test in parallel
# The daemon bundles `src/lib`, so a shared module that quietly drags in a
# `node:`-only or infra import must fail here rather than in a candidate's box.
# The reviewer runner bundles `src/lib` the same way.
PHASE1_CHECKS=("lint" "test" "daemon" "reviewer" "harness" "ext")
PHASE1_COMMANDS=(
  "bun run lint"
  "bun run test"
  "bun run daemon:check"
  "bun run reviewer:check"
  "bun run harness:check"
  "bun run ext:check"
)

echo ""
echo "Running in parallel: ${PHASE1_CHECKS[*]}"
echo ""

for i in "${!PHASE1_CHECKS[@]}"; do
  NAME="${PHASE1_CHECKS[$i]}"
  CMD="${PHASE1_COMMANDS[$i]}"
  (
    $CMD > "$TMPDIR/$NAME.out" 2>&1
    echo $? > "$TMPDIR/$NAME.exit"
  ) &
  PIDS+=($!)
done

for pid in "${PIDS[@]}"; do
  wait "$pid"
done

# Phase 2: build sequentially (cannot run alongside other processes)
echo "Running: build"
echo ""
bun run build > "$TMPDIR/build.out" 2>&1
echo $? > "$TMPDIR/build.exit"

# Phase 3: typecheck after build (requires .next/types/ from build output)
# Clear dev-server-generated types to avoid corruption from a running `bun dev`.
rm -rf .next/dev/types
echo "Running: typecheck"
echo ""
bunx tsc --noEmit > "$TMPDIR/typecheck.out" 2>&1
echo $? > "$TMPDIR/typecheck.exit"

CHECKS=("lint" "test" "daemon" "reviewer" "harness" "ext" "build" "typecheck")

echo ""
echo "========================================"
echo "  Summary"
echo "========================================"
echo ""

ALL_PASS=true
for i in "${!CHECKS[@]}"; do
  NAME="${CHECKS[$i]}"
  EXIT_CODE=$(cat "$TMPDIR/$NAME.exit" 2>/dev/null)
  if [ "$EXIT_CODE" = "0" ]; then
    printf "  %-12s PASS\n" "$NAME"
  else
    printf "  %-12s FAIL\n" "$NAME"
    ALL_PASS=false
  fi
done

echo ""

if [ "$ALL_PASS" = true ]; then
  echo "All checks passed."
  exit 0
fi

echo "----------------------------------------"
echo "  Error details"
echo "----------------------------------------"

for i in "${!CHECKS[@]}"; do
  NAME="${CHECKS[$i]}"
  EXIT_CODE=$(cat "$TMPDIR/$NAME.exit" 2>/dev/null)
  if [ "$EXIT_CODE" != "0" ]; then
    echo ""
    echo "--- $NAME ---"
    cat "$TMPDIR/$NAME.out"
  fi
done

echo ""
exit 1
