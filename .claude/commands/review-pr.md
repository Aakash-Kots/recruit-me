---
description: Review a GitHub PR against recruit-me conventions and correctness. Usage: /review-pr [pr-number] (defaults to current branch's PR)
argument-hint: [pr-number]
allowed-tools: [Bash, Read, Glob, Grep, Agent]
---

You are performing a thorough code review of a GitHub PR in the recruit-me repo.

First, resolve the PR to review:
- If `$ARGUMENTS` is provided, use that PR number.
- If `$ARGUMENTS` is empty, run `gh pr view --json number --jq '.number'` to get the current branch's PR number. If that fails (no PR exists), tell the user and stop.

Call the resolved number `PR_NUMBER` for the steps below.

Start by running these two commands in parallel:
1. `gh pr view $PR_NUMBER` — PR title, description, metadata
2. `gh pr diff $PR_NUMBER` — the full diff

Then use the Explore subagent to read the changed files in full context (not just diff lines). Trace the full call chain for any mutations: UI component → server action → service → DB.

Your goal is not to find as many issues as possible — it is to accurately identify what actually needs to change before this ships. A short list of real problems beats a long list of manufactured ones.

## Mindset

**Think from first principles, not pattern matching.** Do not treat existing code in the codebase as ground truth. If you see a pattern repeated throughout the codebase but it is wrong, say so. Your job is to evaluate whether the code is correct and well-designed — not whether it matches what was already there.

**Only flag things you are confident matter.** Before adding a finding, ask yourself: "If I were a senior engineer reviewing this, would I actually block the PR on this?" If the answer is "probably not" or "it depends", keep it out. Do not pad the review. Do not invent issues to seem thorough.

**Challenge the conventions themselves.** CLAUDE.md defines the project's coding standards, but those standards are not above scrutiny. If you believe a convention is wrong, counterproductive, or creating more problems than it solves, say so explicitly. Flag it as a convention concern, explain your reasoning from first principles, and suggest a better rule. Do not silently comply with a convention you think is bad.

## What to Audit

### Correctness & Completeness
- TODO comments or placeholder implementations — these must not ship.
- Missing error states or unhandled failure paths that surface to users.
- DB writes that must succeed together but are not wrapped in a transaction.
- Race conditions, missing optimistic states, or broken loading flows.

### Conventions (things we actually enforce)
- **No magic strings** — domain values use TypeScript enums from `src/lib/enums/<domain>.ts`.
- **Enums and types stay separate** — enums in enum files / `Enums` sections, never type files; `Enums` before `Types`.
- **Constants in `src/lib/constants/`** — no plain constants defined inline in service/action/component files.
- **No simple wrapper functions**, **no duplicated helpers**, **no `any`**, **no duplicate type definitions**.
- **Server/client boundary** — no `src/server/` imports in client components; no infra clients in `src/lib/`.
- **All Zod schemas in `src/lib/schemas.ts`.**
- **Hono routes** apply `authMiddleware`, validate with `zValidator`, and return `{ data }` / `{ error }`.
- **Inngest** — event-name constants, functions registered in `functions.ts`, I/O only in activities.
- **No raw HTML elements** — shadcn primitives and domain components. **Phosphor Icons only.** **Semantic Tailwind tokens only.**
- **No dead code, no TODO comments.**

### Design & Architecture
- Is the right logic in the right layer (UI vs. action vs. service vs. DB vs. worker)?
- Is anything overcomplicated that could be simpler, or underdone in a way that will require a painful rewrite?
- Security: unvalidated input crossing a trust boundary, missing auth/ownership checks, exposed secrets (e.g. the Supabase service-role key).

## Output Format

**:red_circle: Must Fix** — real bugs, missing implementations, security issues, data-integrity risks

**:large_yellow_circle: Should Fix** — clear convention violations or design issues that will cause problems if left

**:large_blue_circle: Worth Considering** — honest suggestions where you see a meaningfully better approach, but would not block the PR

**:white_circle: Convention Concern** — cases where you believe the project's own conventions are wrong or should be reconsidered; explain why and what you would change them to

For each finding: file path and line number(s), what is wrong and why it matters, and what the fix looks like (be specific). If a category has no findings, omit it entirely.

End with a one-paragraph verdict: is this production-ready, and what is your honest overall read on the quality of the changes?
