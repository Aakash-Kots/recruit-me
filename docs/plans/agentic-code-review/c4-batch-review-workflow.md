# C4: Batched agentic code-quality reviews

**PR:** `feat(evals): batched agentic code-quality reviews`. Series: [README](README.md).

## Context

C3 proved one slot end to end. This PR runs slots in production:

- an Inngest function batches `assessment/eval-run.requested` events for `code_quality`, up to 8 per batch;
- it claims them and waits for sandbox capacity;
- it starts one reviewer VM with a slot per run, polls it until every slot finishes, collects and verifies, and stores each run.

It sits behind a server env switch, `CODE_QUALITY_REVIEW_ENGINE` (default `structured`), so the structured judge keeps serving until C5.

## Depends on

- **C3:**
  - `createReviewSandbox` / `connectReviewSandbox` / `killReviewSandbox`;
  - `startCodeReviewSlot`, `readCodeReviewSlot`, `toCodeReviewVerdict`;
  - `recordCodeReviewScope`, `readEvalRunProvenance`;
  - the C3 enums and types.
- **C1:** `revokeEvalRunToken`, and the `provider_sandbox_id` / `token_hash` columns.
- **Existing:** `claimEvalRun`, `storeEvalRunResult`, `settleEvalRun`, `failEvalRun`, `toInngestError`, `INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED`, `workers/workflows/functions.ts`.
- **Pattern:** `evaluate-code-quality.ts` (claim → … → store, guarded onFailure), and `pause-idle-sandboxes.ts` for the cron.

## 0. Inngest checks (confirm in this PR, against inngest 3.54)

| # | Question | If not |
|---|---|---|
| V1 | Is the trigger's `if` applied **before** batching, so non-code-quality events never land in this batch? | Keep `if`, and also filter `events` by eval in the claim step. It's cheap and belt-and-braces anyway, so do it regardless. |
| V2 | Can the handler `try/catch` a step that exhausted its retries (a `StepError`), then run an `abandon` step? | Move cleanup to `onFailure`, finding the batch's runs by `provider_sandbox_id` and by the event list. |
| V3 | What does `onFailure` receive for a batched function: the first event, or all of them? | If only the first, `onFailure` fails that run only, and the stuck sweep (§6) catches the rest. |
| V4 | Do `step.sleep` loops behave normally in batched functions? | Expected yes. If not, a `step.waitForEvent` on a runner "done" callback replaces polling. That's more work, so flag it. |

### Answers

From the inngest `3.54.2` SDK source, 2026-09-28. **V1 and V4 are still open**: they depend on server behaviour, so they wait for the manual run (see "What the user runs"). The claim's eval filter is in place either way. Note that 3.54's `batchEvents.if` is *conditional batching*, not a filter, so the trigger `if` stays where it is.

- **V2: yes.** Once a step exhausts its retries, or at once for a `NonRetriableError`, the SDK throws a `StepError` into the handler at that step's call site, and a plain `try/catch` catches it. The catch → `abandon` step is kept.
- **V3: the first event only.** `onFailure` gets `event.data.event`, one event, plus `data.run_id`. So it fails that one run, attempt-guarded, through `executeFailEvalRunActivity`. The catch → `abandon` path and the stuck sweep (§6) cover the rest.

### Changes from this plan, found while building

1. **A gone VM got its own error.** `toReviewSandboxError` mapped E2B's `SandboxNotFoundError` to the retriable `ReviewSandboxError`, so poll would have retried a dead VM. It now maps to `ReviewSandboxGoneError`, which is non-retriable. Poll and collect catch it.
2. **Collect is read-only; a new `release` step kills the VM.** A collect that kills the VM in `finally` loses every result when a later read throws a transient error and the step retries. Collect's output is memoized, so a retried `release` (kill + revoke every token) can't lose verdicts.
3. **No `CODE_REVIEW_SLOT_FAILURE_MESSAGES`.** A slot still pending at the poll limit becomes a synthetic `TimedOut` result, and that goes through `toCodeReviewVerdict`, which already has the sentence. Only the gone-VM sentence is new, and it's local to collect.
4. **The claim fails orphans per run.** `claimEvalRun` moves a run to running *before* it throws `AssessmentNotFoundError`, so one orphan would have failed the claim step and stranded the batch's other runs. `claimCodeReviewBatch` now fails that run and drops it.
5. **Start is retry-safe.** It re-reads the rows at their claimed attempt, kills any real VM an earlier try stamped on them, and starts only the runs still `running`. Rows re-run since the claim (a newer attempt) are left alone, and so is their VM. Abandon filters the same way.
6. **Poll narrows.** Each round passes the previous round's `pendingSlotIndexes`, not the full list.
7. **Helper files.** `has-code-review-capacity` and `is-reserved-sandbox-id` became one `code-review-capacity.ts`, with `hasCodeReviewCapacity`, `toReservedSandboxId` and `listRealReviewSandboxIds`. The event type is the existing `AssessmentEvalRunRequestedEvent`, not a new `EvalRunRequest`. The error message is inlined, since there's no `toErrorMessage` helper.

**Batching rules we design around** (Inngest docs):
- `batchEvents` can't be combined with `idempotency`, `rateLimit`, `cancelOn` or `priority`.
- A `concurrency` **key** is evaluated on the first event only, so there's no per-org key.
- **Concurrency limits executing steps, not sleeping functions.** It therefore can't cap live VMs, which is what the capacity gate (§3) is for.
- `singleton` is dropped. The claim guard makes duplicate events no-ops.

## 1. Enums, constants, env, errors

**`src/lib/enums/code-review.ts`:**
```ts
/** Which code-quality engine the worker registers; a rollout switch that C5 deletes. */
export enum CodeQualityReviewEngine {
  Structured = "structured",
  Agent = "agent",
}
```

**`src/lib/constants/code-review.ts`:**
- `CODE_REVIEW_BATCH_MAX_SIZE = 8`. Its JSDoc notes it must be ≤ `CODE_REVIEW_SLOT_USERS.length`; a unit test asserts that.
- `CODE_REVIEW_BATCH_TIMEOUT = "45s"`.
- `CODE_REVIEW_BATCH_RETRIES = 2`.
- `CODE_REVIEW_MAX_LIVE_SANDBOXES = 4`. That leaves E2B concurrency headroom for workbench boxes on the same plan.
- `CODE_REVIEW_CAPACITY_WAIT = "60s"`, `CODE_REVIEW_CAPACITY_ROUNDS = 30`: up to 30 min queued behind other batches.
- `CODE_REVIEW_POLL_INTERVAL = "30s"`, `CODE_REVIEW_MAX_POLLS = 36`. 18 min is past the runner's 15-min self-deadline, plus the clone.
- `CODE_REVIEW_RESERVED_SANDBOX_PREFIX = "reserved:"`. See §3.
- `CODE_REVIEW_STUCK_AFTER_MS = 90 * 60_000`. That's longer than the capacity wait plus a full review.
- `CODE_REVIEW_RECONCILE_CRON = "*/15 * * * *"`.
- `CODE_REVIEW_SLOT_FAILURE_MESSAGES: Record<CodeReviewSlotOutcome, string>` is a fixed sentence per non-completed outcome. It moves here from C3's verdict helper if C3 inlined it.

**Env** (`src/env.ts` server + `.env.example`):
```ts
/** Which code-quality engine the worker registers; `agent` needs the reviewer template. */
CODE_QUALITY_REVIEW_ENGINE: z.enum(CodeQualityReviewEngine).default(CodeQualityReviewEngine.Structured),
```

**Errors** (`src/lib/errors/code-review.ts`):
- `CodeReviewCapacityUnavailableError` is thrown by the reserve step after the last round.

**`toInngestError`** (`workers/activities/assessment-evals/to-inngest-error.ts`) adds these to the non-retriable list:
- `ReviewSandboxConfigurationError`
- `EvalRunNotRunningError`
- `CodeReviewCapacityUnavailableError`

`ReviewSandboxError` stays retriable (falls through).

## 2. Services (`src/server/services/code-review/`)

All take `database?: DbOrTransaction` and throw typed errors. None returns a secret.

**`claim-code-review-batch.ts`**, `claimCodeReviewBatch({ requests: EvalRunRequest[] }): Promise<ClaimedEvalRun[]>`:
- Filter to `eval === CodeQuality` (V1).
- Dedupe with the pure `src/lib/helpers/code-review/dedupe-eval-run-requests.ts`, which keeps the highest attempt per `runId`.
- `claimEvalRun` each. A null (stale or already claimed) is dropped.
- Returns the claimed runs, which are small.

**`reserve-code-review-capacity.ts`**, `reserveCodeReviewCapacity({ runs, batchId }): Promise<boolean>`. It runs in one transaction:
1. `pg_advisory_xact_lock(<constant key>)`. Use `sql` for the lock only; the rest is the query builder.
2. Count distinct `provider_sandbox_id` over `running` `code_quality` runs where it is not null. That count covers real VMs and reservations.
3. If the count is `>= CODE_REVIEW_MAX_LIVE_SANDBOXES`, return false.
4. Otherwise stamp `provider_sandbox_id = "reserved:<batchId>"` on these runs (guarded by id, attempt, running), and return true.

`batchId` is the Inngest run id (`ctx.runId`), so a step retry re-reserves the same key. It is idempotent: if these runs already carry this batch's reservation, return true.

**`start-code-review-batch.ts`**, `startCodeReviewBatch({ runs }): Promise<StartedCodeReviewBatch>`:
1. `createReviewSandbox({ timeoutMs: CODE_REVIEW_SANDBOX_TIMEOUT_MS })`.
2. `Promise.allSettled(runs.map((run, slotIndex) => startCodeReviewSlot(...)))`. Each rejection is handled per run:
   - `CodeReviewBaselineMissingError` → `settleEvalRun(Skipped, NoBaseline)`;
   - `CodeReviewCloneUnavailableError` → `settleEvalRun(NotAssessable, CompareUnavailable)`;
   - anything else → `failEvalRun` with the message, then `revokeEvalRunToken`.
3. If no slot started, kill the VM and return `{ providerSandboxId: null, slots: [] }`.
4. Anything thrown **after** create and outside a slot kills the VM before rethrowing, so a retried `start` never leaks one.
5. Stamping `provider_sandbox_id` on each started run (C3 does it per slot) replaces the reservation.

Returns `StartedCodeReviewBatch = { providerSandboxId: string | null; slots: StartedCodeReviewSlot[] }`.

**Retry safety.** On entry, kill any real VM already stamped on these runs by an earlier try of this step. A `reserved:` value is skipped.

**`poll-code-review-batch.ts`**, `pollCodeReviewBatch({ providerSandboxId, slotIndexes }): Promise<PolledCodeReviewBatch>`:
- Connect, then check each slot's `outcome.json`.
- Returns `{ pendingSlotIndexes: number[] }`.
- **If the VM is gone** (not-found on connect), return `{ pendingSlotIndexes: [], isSandboxGone: true }`, so collect fails the runs with a clear message instead of polling a corpse.

**`collect-code-review-batch.ts`**, `collectCodeReviewBatch({ providerSandboxId, slots }): Promise<CollectedCodeReviewVerdict[]>`:
1. Connect. If the VM is gone, every slot gets `Failed("The review sandbox ended before its results were read.")`.
2. For each slot:
   - `readCodeReviewSlot`. A null (still running at the poll limit) → a synthetic `TimedOut` result.
   - `readEvalRunProvenance`, then `toCodeReviewVerdict`.
3. Then, best-effort and in `finally`: `killReviewSandbox`, and `revokeEvalRunToken` for every slot.

Returns `{ runId, attempt, verdict }[]`. A judgement is a few KB, so 8 of them are well under Inngest's 4 MiB run-state cap. No file content is returned: cited-file bodies stay in the VM, and the verdict holds only the verified citations.

**`store-code-review-verdict.ts`**, `storeCodeReviewVerdict({ runId, attempt, verdict })`:
- **`Judged`:** in one transaction, `recordCodeReviewScope` then `storeEvalRunResult`.
- **`Settled`:** `settleEvalRun`.
- **`Failed`:** `failEvalRun`.

Every write is already guarded on running + attempt.

**`abandon-code-review-batch.ts`**, `abandonCodeReviewBatch({ runs, error })`:
- Read the distinct `provider_sandbox_id` values of these runs and kill the real ones.
- Revoke their tokens.
- `failEvalRun` for each run that is still running, with "The review was abandoned: <error>".
- It is idempotent.

**`reconcile-stuck-code-reviews.ts`**, `reconcileStuckCodeReviews(): Promise<ReconciledStuckCodeReviews>`:
- Find `running` `code_quality` runs whose `startedAt` is older than `CODE_REVIEW_STUCK_AFTER_MS`.
- Kill their real VMs, then fail each with "The review did not finish.", nulling `token_hash` in the same update.
- Return counts.

## 3. Workflow (`workers/workflows/assessment-evals/review-code-quality-batch.ts`)

```ts
/** Review up to eight code-quality runs in one reviewer sandbox, one OpenCode slot per run. */
export const reviewCodeQualityBatchFunction = inngest.createFunction(
  {
    id: "assessment-evals-code-quality-batch",
    retries: CODE_REVIEW_BATCH_RETRIES,
    batchEvents: { maxSize: CODE_REVIEW_BATCH_MAX_SIZE, timeout: CODE_REVIEW_BATCH_TIMEOUT },
    onFailure: async ({ event, error }) => { /* V3: fail the run(s) the payload names, attempt-guarded */ },
  },
  { event: INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED, if: `event.data.eval == '${AssessmentEval.CodeQuality}'` },
  async ({ events, step, runId: batchId }) => {
    const runs = await step.run("claim", () =>
      executeClaimCodeReviewBatchActivity({ requests: events.map((event) => event.data) }));
    if (runs.length === 0) return;

    try {
      // Capacity gate: concurrency cannot cap sleeping batches, so live VMs are counted in Postgres.
      for (let round = 1; ; round += 1) {
        const isReserved = await step.run(`reserve-${round}`, () =>
          executeReserveCodeReviewCapacityActivity({ runs, batchId, isLastRound: round >= CODE_REVIEW_CAPACITY_ROUNDS }));
        if (isReserved) break;
        await step.sleep(`capacity-wait-${round}`, CODE_REVIEW_CAPACITY_WAIT);
      }

      const started = await step.run("start", () => executeStartCodeReviewBatchActivity({ runs }));
      if (started.providerSandboxId === null) return;

      const slotIndexes = started.slots.map((slot) => slot.slotIndex);
      for (let round = 1; round <= CODE_REVIEW_MAX_POLLS; round += 1) {
        await step.sleep(`wait-${round}`, CODE_REVIEW_POLL_INTERVAL);
        const polled = await step.run(`poll-${round}`, () =>
          executePollCodeReviewBatchActivity({ providerSandboxId: started.providerSandboxId, slotIndexes }));
        if (polled.pendingSlotIndexes.length === 0) break;
      }

      const verdicts = await step.run("collect", () =>
        executeCollectCodeReviewBatchActivity({ providerSandboxId: started.providerSandboxId, slots: started.slots }));

      for (const { runId, attempt, verdict } of verdicts) {
        await step.run(`store-${runId}`, () => executeStoreCodeReviewVerdictActivity({ runId, attempt, verdict }));
      }
    } catch (error) {
      await step.run("abandon", () =>
        executeAbandonCodeReviewBatchActivity({ runs, error: toErrorMessage(error) }));
    }
  },
);
```

- **Step ids:**
  - `reserve-n`, `wait-n` and `poll-n` are sequential rounds, not a fan-out, so a round index is stable on replay;
  - `store-<runId>` is keyed on identity, as `.claude/rules/inngest.md` requires.
- **The reserve activity** throws `CodeReviewCapacityUnavailableError` on its last round instead of returning false. The catch then abandons, which fails the runs visibly and leaves them re-runnable.
- **`executeClaimCodeReviewBatchActivity` input:** `events.map(e => e.data)` carries `{ runId, eval, organizationId, attempt }`. Type it with the event's data type, `EvalRunRequest` in `src/lib/types/assessment-evals.ts`; reuse it if it already exists under another name.
- **`toErrorMessage`:** use the existing common helper, if there is one, for `unknown` → message.
- **No store rethrow.** A store failure inside the loop goes to `catch` → `abandon`. That fails the remaining still-running runs, and runs already stored stay stored because the writes are guarded.

## 4. Activities (`workers/activities/code-review/`)

These are thin wrappers, each `try { return await service(...) } catch (error) { throw toInngestError(error) }`:
- `claim-code-review-batch.ts`
- `reserve-code-review-capacity.ts`
- `start-code-review-batch.ts`
- `poll-code-review-batch.ts`
- `collect-code-review-batch.ts`
- `store-code-review-verdict.ts`
- `abandon-code-review-batch.ts`
- `reconcile-stuck-code-reviews.ts`

They import `toInngestError` from `../assessment-evals/to-inngest-error`. That's fine, since both are eval-pipeline errors; don't copy it.

## 5. Registration (`workers/workflows/functions.ts`)

```ts
// Both engines trigger on the same event, so exactly one is registered.
...(env.CODE_QUALITY_REVIEW_ENGINE === CodeQualityReviewEngine.Agent
  ? [reviewCodeQualityBatchFunction, reconcileStuckCodeReviewsFunction]
  : [evaluateCodeQualityFunction]),
```

Flipping the env needs a restart of the Hono server and an Inngest re-sync. In dev, the Inngest dev server re-syncs on restart. Runs already in flight on the old engine finish; the claim guard keeps the new engine from double-judging them.

## 6. Stuck-run sweep (`workers/workflows/assessment-evals/reconcile-stuck-code-reviews.ts`)

`id: "assessment-evals-reconcile-stuck-code-reviews"`, `{ cron: CODE_REVIEW_RECONCILE_CRON }`, retries 1. It is one step, `reconcile`. This is the backstop for V2/V3 gaps and for a function the platform itself lost. The VM's own `onTimeout: "kill"` stays the backstop for leaked compute.

## 7. Tests

**Pure helpers:**
- `dedupe-eval-run-requests`: keeps the latest attempt, drops other evals, keeps order stable.
- The `CODE_REVIEW_BATCH_MAX_SIZE <= CODE_REVIEW_SLOT_USERS.length` guard.

**Services, with fakes** (fake `ReviewSandbox`, mocked slot services and lifecycle services):
- `startCodeReviewBatch`:
  - a mix of started, no-baseline, clone-unavailable and thrown slots → the right settle/fail per run;
  - all slots fail → the VM is killed and the batch returns null;
  - a throw after create → the VM is killed.
- `collectCodeReviewBatch`:
  - the VM is gone → every slot fails;
  - a pending slot → `TimedOut`;
  - kill and revoke run even when a read throws.
- `storeCodeReviewVerdict`: each verdict kind reaches the right lifecycle service; `Judged` writes scope and result together.
- `reserveCodeReviewCapacity`: the pure part, "count ≥ max → false", is split into a helper and tested. The advisory-lock transaction is checked manually.

**Workflow:** don't unit-test Inngest orchestration. The manual run below covers it.

## What the user runs

1. Set `CODE_QUALITY_REVIEW_ENGINE=agent` and `E2B_REVIEWER_TEMPLATE_ID` in the dev `.env`. Rebuild the template if `reviewer-runner/` changed since C3.
2. `bun run all`. The Inngest dev server should list `assessment-evals-code-quality-batch` and **not** `assessment-evals-code-quality`.
3. Run `bun run ops:run-evals --assessment <id> --eval code_quality` for 3–8 submitted assessments within 45s, in parallel shells or a loop.

## Verification

- `bun run check`.
- **One batch run in the Inngest dashboard.** It shows `claim → reserve-1 → start → wait/poll… → collect → store-<runId>×n`.
- **One VM** in `e2b sandbox list` while running, and none after collect.
- **Each run is stored:**
  - level + line citations on the answer board;
  - `prompt_version = 2`;
  - `token_hash` null;
  - `cost_nano_usd > 0`;
  - `llm_usage` rows at stage `assessment_eval`.
- **Edge cases:**
  - one assessment with no baseline → skipped;
  - one with an unreachable repo → not assessable;
  - lower the cap locally → that run `failed` with the budget message while the others complete.
- **Capacity.** Set `CODE_REVIEW_MAX_LIVE_SANDBOXES = 1` locally and fire two batches. The second waits in `capacity-wait-n` until the first collects.
- **Abandon.** Kill the VM by hand mid-review (`e2b sandbox kill`). The next poll reports it gone, and collect fails every run with the sandbox-ended message.
- Record V1–V4 answers in §0.
