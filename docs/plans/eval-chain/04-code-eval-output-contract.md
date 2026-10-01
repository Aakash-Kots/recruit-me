# 04 — Code eval output contract

Part of [README](README.md). **Built on the code-eval branch.** This doc says what the chain reads; the other branch decides how the reviewer produces it.

The chain needs one thing from Code: **a list of issues in the submitted code, each pinned to exact lines at the head.** [05](05-incidents.md) traces those lines back through the edit ledger to who wrote them and when.

## Today

A completed code run stores `concerns: StoredEvalFinding[]` (`assessment_eval_run.concerns` jsonb). Each finding has:

- `text`: free prose;
- `citations[]`: `codeLineCitationSchema`, with `path`, `startLine`, `endLine` at HEAD, and a verbatim `quote`. The server verifies the quote against those lines.

Line ranges at HEAD are the hard part, and they already exist. What's missing:

- **No stable id.** An incident can't point back at "issue 3" across a re-render or re-store.
- **No severity.** A missing docstring and a SQL injection would both become incidents.
- **No category.** The chain only traces **defects** (behaviour that is wrong or unsafe). Style and structure concerns stay in Code.
- **No confidence.** A reviewer guess shouldn't become an incident the candidate is judged on.

## The contract

The code run stores an `issues` list beside (not instead of) the dimension output. The schema is `codeEvalIssueSchema` in `schemas.ts`:

| Field | Type | Rule |
|---|---|---|
| `id` | string | Stable within the run attempt: `I1`, `I2`… in output order. Incidents and UI links use it |
| `title` | string ≤ 120 | One line: what's wrong |
| `detail` | string ≤ 600 | Why it matters, plain prose |
| `category` | `CodeEvalIssueCategory` enum | `defect`, `security`, `test_gap`, `maintainability` |
| `severity` | `CodeEvalIssueSeverity` enum | `high`, `medium`, `low` |
| `confidence` | `CodeEvalIssueConfidence` enum | `confirmed` (reproduced: a failing test or command it ran), `likely`, `possible` |
| `citations` | `CodeLineCitation[]`, 1–3 | Exactly today's verified citation shape |

- The enums go in `src/lib/enums/assessment-evals.ts`. They're TS-only and stored inside jsonb, like dimensions.
- **Storage:** a new `issues` jsonb column on `assessment_eval_run`, typed `StoredCodeEvalIssue[]`, null for other evals. It's not folded into `concerns`, because concerns are prose for the recruiter and issues are data for the chain. The code branch may render concerns *from* issues; that's its call.
- **Verification:** each citation is verified as today. An issue whose citations all fail verification is dropped, not stored. The chain never sees an unverified line.
- **Head lines are stored.** Each stored citation also keeps `headLines: string[]`, the exact cited lines at HEAD. The verifier already holds the head file (`ReviewScopeFile.content`), so storing them costs nothing. [05](05-incidents.md) matches them against the edit ledger without fetching the repo again.
- **Ordering:** severity, then confidence.

## What the chain traces

[05](05-incidents.md) builds a **shipped-issue incident** from an issue when:

- `category` is `defect`, `security` or `test_gap`; **and**
- `severity` is `high` or `medium`; **and**
- `confidence` is `confirmed` or `likely`.

Everything else stays a Code finding only. The thresholds are constants (`EVAL_CHAIN_TRACED_ISSUE_*` in `src/lib/constants/eval-chain.ts`), so [09](09-validation.md) can tune them.

`test_gap` traces because "the agent wrote it and nobody tested it" is exactly the oversight question. `maintainability` doesn't, because it's a taste call and would punish candidates for agent style they reasonably accepted.

## What Code must not do

- **No session telemetry in the reviewer.** Code judges the code. Who wrote a line is the chain's job, and mixing them would make Code's score depend on agent use.
- **No issue without a line.** "The project lacks error handling" with no citation is a concern, not an issue.

## Reading it

`loadCodeEvalIssues({ assessmentId, headSha })` in `src/server/services/assessment-evals/` returns:

- `{ codeRun: { id, attempt, status, settleReason } | null, issues: StoredCodeEvalIssue[] }`;
- `issues` is empty unless the run is `completed`.

The AI-collaboration run calls it first and records `code_run_attempt` ([03](03-chain-orchestration.md)).

## Migration

One nullable jsonb column. Generated, no hand fix. Ships on the code branch.

## Done when

- A completed code run stores ≥1 `issues` entry for a repo seeded with a known bug, with the bug's lines cited and `category` `defect`.
- A repo with only style problems stores issues with `category` `maintainability` (or none) and produces no shipped-issue incidents.
- `loadCodeEvalIssues` has unit tests for each run status.
