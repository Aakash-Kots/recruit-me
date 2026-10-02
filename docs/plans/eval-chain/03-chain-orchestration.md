# 03 — Chain orchestration

Part of [README](README.md). Depends on [01](01-eval-catalog-changes.md) for the enum and [10](10-session-record.md) for the session record. Can be built alongside [05](05-incidents.md).

AI collaboration reads the code eval's issues. So its run starts only once the code run for the same head is **terminal** (`completed`, `citation_failed`, `failed`, `skipped` or `not_assessable`), or when there is no code run at all.

## Why not a coordinator that calls each eval

The first sketch had one coordinator that `step.invoke`s Code, then AI collaboration. It doesn't fit, for three reasons:

- **The code eval is batched.** `review-code-quality-batch.ts` uses `batchEvents` to put several submissions in one E2B VM, and a batch function can't be `step.invoke`d per run.
- **Re-runs bypass the coordinator.** `rerunEvalRun` sends `eval-run.requested` straight to the eval's function. A coordinator would need its own re-run path.
- **The coordinator's waits would duplicate state the run rows already hold.**

Instead the chain is one hand-off, driven by run rows and one new event:

```text
evals.requested ─┬─► run-evals ──► eval-run.requested (code, engineering_process)
                 │                   │
                 │                   ▼
                 │               code run terminal ──► eval-run.finished ──► assessment-evals-after-code
                 │                                                             │
                 │                                                             ▼
                 │                                          eval-run.requested (ai_collaboration)
                 │                                                             │
                 │                                                             ▼
                 │                    AI-collaboration run: session record → incidents → recording check → judge
                 │                                              ▲
                 ├─► session-record build ──────────────────────┤ (step.invoke)
                 │   (waits out the telemetry grace)            │
                 └─► Approach (11) ─────────────────────────────┘
```

The incident stages ([05](05-incidents.md)–[07](07-ai-collaboration-judge.md)) are steps **inside** the AI-collaboration function, not separate evals or runs.

The session record ([10](10-session-record.md)) isn't an eval and has no run row. It starts building at submit. AI collaboration and Approach ([11](11-approach.md)) `step.invoke` it, and get it at once if it's built or wait in its queue if it isn't. Code and Engineering process read the repository and never touch it, so they start at submit as today.

## The `eval-run.finished` event

- **Name:** `INNGEST_EVENT_ASSESSMENT_EVAL_RUN_FINISHED = "assessment/eval-run.finished"`, in `src/lib/constants/inngest-events.ts`.
- **Data:** `{ runId, assessmentId, eval, headSha, attempt, status }`. The schema goes in `schemas.ts` beside the other event schemas.
- **Event id:** `eval-run-finished-${runId}-${attempt}`. A step retried after the write resends the same id, and Inngest drops it.
- **Sent by the services that make a run terminal**, and only when their guarded update actually changed a row:
  - `store-eval-run-result.ts`
  - `settle-eval-run.ts`
  - `fail-eval-run.ts`
  - `store-code-review-verdict.ts`
  - `abandon-code-review-batch.ts`
  - `reconcile-stuck-code-reviews.ts`

  `rerunEvalRun` already sends from a service, so this follows precedent.
- **Sent for every eval**, not just code. It costs nothing, and it gives later dependencies a hook (for example, engineering process if it ever reads incidents).

Sending from six places is the risk. A shared `announceEvalRunFinished({ runId, database })` helper in `src/server/services/assessment-evals/helpers.ts` reads the row and sends. Every terminal writer calls it after a row-changing update. A unit test lists the terminal writers and asserts each calls it.

## `assessment-evals-after-code`

A new function in `workers/workflows/assessment-evals/after-code.ts`:

- **Trigger:** `eval-run.finished` with `event.data.eval == 'code'`.
- **Concurrency:** singleton keyed by `assessmentId`, mode `queue`, not `skip`. Two quick code re-runs must each be seen.
- **Steps:**
  1. **Find the dependent run.** That's the assessment's `ai_collaboration` run with the same `headSha`. If there is none (the eval isn't pinned), stop.
  2. **Pending:** request it with event id `eval-run-${runId}-${attempt}`. This is the first request; nothing else sent this id.
  3. **Running:** leave it. It started on an older code result, so it is **stale** (below) and gets re-run once it finishes. Record that intent by setting `rerun_requested_at` on the AI-collaboration run; its own terminal write then re-runs it.
  4. **Terminal, and its `code_run_attempt` ≠ the code run's attempt:** re-run it via `rerunEvalRun`.
  5. **Terminal and current:** nothing. This is a duplicate event.

## Who requests AI collaboration

There's one gate, a pure helper: `isAiCollaborationReady({ codeRun })`. It's true when `codeRun` is `null` or its status is terminal.

- **`run-evals`** creates every run as today. It requests `ai_collaboration` with the others only when the gate is open. A brand-new code run is never terminal, so in practice AI collaboration waits for `after-code`.
- **`rerunEvalRun`** for an AI-collaboration run resets it, then sends only when the gate is open. Otherwise it stays `pending`, and `after-code` requests it when code finishes.
- **`after-code`** handles the rest, as above.

Code can't finish before it's requested, and every requester reads the code row after its own write. So no ordering leaves AI collaboration pending forever. The one hole would be a code run that never terminates, and the stuck sweep already fails those.

## New columns on `assessment_eval_run`

| Column | Type | Meaning |
|---|---|---|
| `code_run_attempt` | `integer`, nullable | For AI-collaboration runs: the code attempt its incidents were built from, written by the AI-collaboration run when it loads code issues. `null` means no code run was read. |
| `rerun_requested_at` | `timestamp`, nullable | Set by `after-code` on a running AI-collaboration run whose input went stale. On terminal write, if set, the writer clears it and calls `rerunEvalRun`. |

Generated migration, no hand fix. The user runs `db:generate` and `db:migrate`.

## Missing inputs

AI collaboration **always runs** once the gate is open. What it gets depends on the code run:

| Code run | Incidents built | Report says |
|---|---|---|
| Completed | All kinds | — |
| Not pinned | No shipped-issue incidents | "Code wasn't assessed, so shipped issues aren't traced to the session." |
| Failed / citation failed | No shipped-issue incidents | "The code assessment failed, so shipped issues aren't traced." Re-running Code cascades. |
| Skipped / not assessable (no diff, ineligible) | No shipped-issue incidents | The code run's settle reason, verbatim |

Caught mistakes, agent failures and large unchecked changes ([05](05-incidents.md)) don't need the code run. So AI collaboration still says something real when Code is missing. The dimensions a missing input weakens are marked so in the report ([07](07-ai-collaboration-judge.md)).

**Recording.** The AI-collaboration run waits for recording finalize with the same handshake `evaluate-observed-workflow.ts:71-90` uses today: read the stamp, `waitForEvent` if unstamped, then re-read. That code moves into the AI-collaboration function. Take-homes are never recorded ([02](02-mandatory-recording.md)), so they skip the wait. No footage doesn't stop the run; incidents are judged on telemetry and marked ([06](06-targeted-recording-check.md)).

**Telemetry settle.** The `await-late-telemetry` sleep **moves into the session-record build** ([10](10-session-record.md)), because the record is what needs settled telemetry. After `claim`, the AI-collaboration run `step.invoke`s the build. By the time Code is done, the record is almost always ready, so the invoke returns at once.

## Staleness in the UI

- **AI-collaboration run with `code_run_attempt` behind the code run's attempt:** show "Updating after the code re-run". It's always transient, because `after-code` re-runs it.
- **Re-run menu on the AI-collaboration tile while Code is running:** the menu says "Will run after Code finishes".

## Timing

- **Today:** submit → all evals in parallel. AI collaboration first sleeps out the 15 min telemetry grace (`WORKBENCH_TELEMETRY_LATE_GRACE_MS`), so it lands ~17–20 min after submit.
- **After:**
  - AI collaboration starts at the later of Code finishing (batched VM, ~5–15 min) and the session record being ready (the 15 min grace, plus seconds).
  - Then incidents (seconds), the targeted recording check (one Gemini call per incident window, in turn, ~1–3 min) and the judge (~1 min).

AI collaboration still lands ~17–20 min after submit. The chain costs almost nothing extra, because the grace was already the long pole. Approach ([11](11-approach.md)) lands at about the same time. A shorter settle ([10 → Open questions](10-session-record.md#open-questions)) would bring both forward. Recruiters don't read results within minutes of a submission, and the live code-review stream already covers the wait.

## Removed

- The `ai_collaboration` path in `run-evals` that requested it immediately.
- `evaluate-observed-workflow.ts` ([01](01-eval-catalog-changes.md)); its finalize handshake moves here.
- The AI-collaboration function's `read-settle-state-0` and `await-late-telemetry` steps, and `read-ai-collaboration-settle-state.ts`. The grace now lives in the session-record build ([10](10-session-record.md)).

## Done when

- A new submission with all three evals: AI collaboration starts only after Code's run row is terminal, and its `code_run_attempt` equals the code attempt.
- AI collaboration and Approach on the same head read the same `assessment_session_record` row.
- Re-running Code re-runs AI collaboration once Code finishes. That holds even if AI collaboration was mid-run at the time.
- Re-running AI collaboration while Code is running starts nothing until Code finishes.
- A brief without Code still produces an AI-collaboration result, with the missing-input line.
- Unit tests:
  - `isAiCollaborationReady`;
  - the `after-code` branch table (pending, running, stale, current);
  - every terminal writer calls `announceEvalRunFinished`.
