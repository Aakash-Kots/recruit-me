---
description: Review the diff on the current branch against main and open a PR against main.
allowed-tools: [Bash, Read, Agent]
---

You are preparing and opening a pull request for the current branch against `main`.

## Step 1 — Gather context

Run these in parallel:
1. `git branch --show-current` — current branch name
2. `git log main..HEAD --oneline` — commits being proposed
3. `git diff main...HEAD` — full diff against main
4. `git status` — confirm the working tree is clean

If the current branch is `main`, stop and tell the user — never open a PR from `main`.

## Step 2 — Summarize the changes

Read the diff carefully. Identify the domain/feature area affected, what changed (new behavior, bug fix, refactor), and any UI changes worth a demo note.

## Step 3 — Derive the PR title and body

**Title format:** `feat(domain): short description` — under 72 characters, conventional prefix (`feat`/`fix`/`refactor`/`chore`/`perf`).

**Body format:**

```
## Summary
- <bullet 1>
- <bullet 2>

## What Changed
- <file or area>: <what and why>

## Test Plan
- [ ] <step 1>
- [ ] <step 2>
```

## Step 4 — Push and open the PR

1. Push to the feature branch: `git push origin HEAD:$(git rev-parse --abbrev-ref HEAD)`
2. Open the PR against `main`:

```bash
gh pr create --base main --title "<title>" --body "$(cat <<'EOF'
<body>
EOF
)"
```

Return the PR URL when done.
