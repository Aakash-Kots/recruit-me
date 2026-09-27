# B4 — Eval and workbench small fixes

**PR title:** `fix(evals): rerun reset, workbench error codes and eval doc drift`

Part of [README](README.md) · Track: Bugs · Parallel-safe with: P1, P2, P3, P4, B1, B2, B3, B5.
- **P2** deletes the 09c reasoning graph. Item (b), the evidence-chip links, was dropped because its component goes with it. P2 also deletes the `REASONING_SNAPSHOT_SEQUENCE_CONFLICT` error, which is not one of (c)'s 13 codes.
- **P1** rewrites the R2 per-PR doc. This PR doesn't touch that doc, and its 06 R2 row points to it rather than restating the wait P1 removes.
- **B1** owns routing. Item (d) links to it and edits no B1 file.

## Context

This PR bundles four unrelated fixes. None changes the schema, and none alters what a completed eval stores.

- **(a) A re-run keeps a stale `promptVersion`.** `rerunEvalRun` resets every result column except `promptVersion`. A re-run that ends settled or failed therefore reports the old attempt's prompt version. A1 (#120, `60b8edf`) now reads that column through `isEvalPromptStale` (`src/lib/helpers/assessment-evals/is-eval-prompt-stale.ts`), so a failed re-run of a stale run keeps showing as stale under the new contract. The helper already treats `null` as not stale, so the reset below needs no A1 change.
- **(b) Dropped.** The audit found that reasoning-graph evidence chips link to prompt anchors that don't exist. P2 deletes the graph, and the chips with it.
- **(c) Workbench error classes repeat their codes as literals.** The browser and the sandbox daemon compare against `WorkbenchErrorCode`. The classes that throw those codes don't use it. The audit said the enum is unused; it is used, just not by the error classes.
- **(d) `06-evals.md` has drifted from the shipped R2 and R3.** It still lists 09b prompt scores and the reasoning graph as inputs they don't read, and pipeline steps that don't exist.
- **(e) The `time_management` handoff was dropped.** R3 left it to T3, T3 left it to R3, and both merged. The enum member is orphaned, and two code comments say the data doesn't exist. It does.

## Depends on

Nothing. All four items are against main `8d1c931`. If P2 lands first, (d) deletes 06's 09c rows instead of correcting them.

## Current code (read before coding)

### (a) Re-run reset

- **`src/server/services/assessment-evals/rerun-eval-run.ts`:**
  - **31–32:** "Only the latest attempt is kept: the reset clears the previous result".
  - **38–48:** reads `eval`, `status`, `attempt` and `organizationId`.
  - **49–57:** `EvalRunNotFoundError` / `EvalRunNotRerunnableError`.
  - **59:** `attempt = row.attempt + 1`.
  - **60–86:** the guarded reset. It `.set`s `status: Pending`, `attempt`, and nulls or defaults `level`, `summary`, `dimensions`, `strengths`, `concerns`, `modelId`, `providerSlug`, `error`, `startedAt`, `completedAt`, `baseSha`, `wasTruncated: false` and `unreviewedPaths: []`. The `where` at 79–85 also requires the old attempt and a rerunnable status.
  - **89:** a lost race throws `EvalRunNotRerunnableError`.
  - **91–100:** `inngest.send` with id `` `eval-run-${runId}-${attempt}` ``.
- **`assessmentEvalRun`** (`src/server/db/schema.ts:1997`) columns:
  - identity: `id`, `assessmentId`, `eval`, `headSha`, `createdAt`;
  - lifecycle: `status`, `attempt`;
  - result: `baseSha` (2009), **`promptVersion` (2012)**, `modelId`, `providerSlug`, `level`, `summary`, `dimensions`, `strengths`, `concerns`, `wasTruncated`, `unreviewedPaths`, `error`, `startedAt`, `completedAt`.

  `promptVersion` is the only result column the reset misses.
- **Writers of `promptVersion`:** only `store-eval-run-result.ts:31–37`. `settle-eval-run.ts:32–36` and `fail-eval-run.ts:32–36` set only status, summary or error, and `completedAt`. So:
  - a completed re-run overwrites the stale value;
  - a settled or failed re-run keeps it.
- **Only caller:** `scripts/ops/run-evals.ts:143`. A1 adds the second (Re-run in the sheet).
- **R2 digests** (`assessment_ai_collaboration_digest`, `schema.ts:2045`) are keyed per attempt, so a re-run needs no clearing there.

### (c) Workbench error codes

- **`src/lib/errors/workbench.ts`:** every class calls `super("<LITERAL>", message)` (`AppError`, `src/lib/errors/common.ts:8–16`).
- **`WorkbenchErrorCode`** (`src/lib/enums/workbench.ts:431–445`). Its comment at 427–428: "Mirrors the codes of the matching AppError classes … the daemon and the browser both read this enum so neither carries its own literals".

  | Class | Literal line | Enum member |
  |---|---|---|
  | `AgentSessionNotFoundError` | 73 | `AgentSessionNotFound` |
  | `AgentSessionBusyError` | 87 | `AgentSessionBusy` |
  | `AgentCredentialMissingError` | 96 | `AgentCredentialMissing` |
  | `WorkbenchNotDriverError` | 103 | `WorkbenchNotDriver` |
  | `WorktreeLimitError` | 110 | `WorktreeLimitReached` |
  | `WorktreeDefaultProtectedError` | 117 | `WorktreeDefaultProtected` |
  | `WorktreeNotFoundError` | 124 | `WorktreeNotFound` |
  | `WorktreeNotMaterializedError` | 131 | `WorktreeNotMaterialized` |
  | `FsPathInvalidError` | 138 | `FsPathInvalid` |
  | `FsFileTooLargeError` | 145 | `FsFileTooLarge` |
  | `FsFileBinaryError` | 152 | `FsFileBinary` |
  | `FsFileNotFoundError` | 159 | `FsFileNotFound` |
  | `FsWriteConflictError` | 168 | `FsWriteConflict` |

- **Eleven codes have no enum member,** and no frame carries them:

  | Code | Line |
  |---|---|
  | `WORKBENCH_NOT_OPENABLE` | 10 |
  | `SANDBOX_PROVISION_FAILED` | 17 |
  | `SANDBOX_GONE` | 24 |
  | `SANDBOX_MISCONFIGURED` | 31 |
  | `SANDBOX_NOT_AUTHENTICATED` | 38 |
  | `WORKBENCH_BOOTSTRAP_FAILED` | 45 |
  | `WORKBENCH_ACCESS_DENIED` | 52 |
  | `AGENT_CREDENTIAL_NOT_FOUND` | 59 |
  | `AGENT_CREDENTIAL_SAVE_FAILED` | 66 |
  | `AGENT_SESSION_CLOSED` | 80 |
  | `REASONING_SNAPSHOT_SEQUENCE_CONFLICT` | 177 |

- **Enum readers:**
  - `sandbox-daemon/worktree/worktree-manager.ts` (255, 428);
  - `sandbox-daemon/agent/agent-session-supervisor.ts` (889, 935, 960, 969, 977, 1035, 1085);
  - `sandbox-daemon/fs/fs-channel.ts` (107, 224, 329). Its `failRequest` forwards `AppError.code` into the frame.
  - `src/hooks/use-workbench-fs.ts` (129, 247, 361, 548).

  The daemon already imports `@/lib/enums/workbench`, so importing it from `errors/workbench.ts` adds no new edge to the daemon bundle.
- **One more literal:** `server/middleware/sandbox-auth.ts:38` returns `{ code: "SANDBOX_NOT_AUTHENTICATED", message: "Missing token" }`. Its catch at 45–47 already builds the envelope from a `SandboxNotAuthenticatedError`.

### (d) `06-evals.md` drift

`docs/plans/timed-assessments/06-evals.md` line 13 says the per-PR docs win. Readers still land on 06 first, and these lines are wrong on HEAD:

| Line(s) | 06 says | Code on HEAD |
|---|---|---|
| 36 | The late-telemetry wait reuses `score-prompts.ts` `step.sleep` | R2 reads `settleAt = submittedAt + WORKBENCH_TELEMETRY_LATE_GRACE_MS` (`read-ai-collaboration-settle-state.ts:53–56`) and does `step.sleepUntil("await-late-telemetry")` (`workers/workflows/assessment-evals/evaluate-ai-collaboration.ts:77`). Today it then polls for the final snapshot (80–87). P1 removes that poll. |
| 38 | 09b prompt scores are an `ai_collaboration` input | Not read. 09b is being removed. |
| 39 | The reasoning graph feeds `ai_collaboration` **and `engineering_process`** | R3 doesn't read it (R3 doc line 73). R2 reads only the latest snapshot's `narrative`, `openThreads` and `isFinal` as uncitable context (`load-ai-collaboration-inputs.ts:216`, 238–245). |
| 40 | Capture tables include `assessment_prompt` | R2 counts prompts from `prompt_submitted` events (`list-ai-collaboration-sessions.ts:28–43`). It also reads `assessment_workbench_metrics` (213), `assessment_code_edit` (159) and its own `assessment_ai_collaboration_digest` (99), which 06 doesn't list. |
| 57 | `engineering_process` includes "time management (timed only)" | Not built. See (e). |
| 60 | "the per-prompt scores feed the eval" | They don't. |
| 69–75 | Eligibility table | `resolve-eval-eligibility.ts:22–47` checks `EmptySubmission`, then **`NoBaseline`** (code quality and engineering process, `not_assessable`; missing from 06), then `LocalEnvironment`. "No prompts" (`NoCapturedPrompts`, `evaluate-ai-collaboration.ts:93–101`) and "no candidate commits" (`NoCandidateCommits`, `evaluate-engineering-process.ts:99–106`) are settled inside the pipelines, not at creation. |
| 143–151 | R2 steps: sleep, claim, list-sessions, read-session map, judge on "digests + 09b prompt-score means + latest 09c narrative", separate verify | Actual order: `claim`, `read-settle-state-0`, `await-late-telemetry`, (poll), `list-sessions`, `settle` when `promptCount === 0`, then per session `list-windows-*`, `digest-window-*` and `roll-up-session-*`, then `judge` (verify inside, one retry), then `store`. The judge reads digests, 09a metrics, turn features, edit retention and the 09c narrative. |
| 154 | Own-harness inputs include `assessment_prompt` "with its 09b scores" | Not read. |
| 161–167 | R3 judge takes "time used vs limit and collection_reason (timed)"; verify is a separate step | Neither is built. Steps are `claim`, `list-submission-commits`, `await-commits-N`, `settle`, `judge` (verify inside), `store`. `load-engineering-process-inputs.ts:51–69` selects no `format`, `collectionReason` or `afterDeadline`. |
| 291 | "`MODEL_ASSESSMENT_EVAL` starts as the claim-adjudication model" | That model is only the fallback: union-alpha answers first. See [B1](b1-structured-completion-model-routing.md). |

### (e) `time_management`

- **`EngineeringProcessDimension.TimeManagement`** (`src/lib/enums/assessment-evals.ts:41`) has one reference: `tests/unit/assessment-evals/build-engineering-process-messages.test.ts:91`, which asserts the prompt does **not** contain it.
- **`src/lib/constants/assessment-evals.ts`:**
  - **40:** the catalog copy promises "Incremental progress, commit hygiene, prioritisation and time management". A1 already plans to correct it.
  - **252–254:** "Time management joins these once a timed submission records whether it was submitted or collected at time-up." It is recorded now.
  - **256:** `ENGINEERING_PROCESS_DIMENSIONS` has three entries.
- **`src/lib/schemas.ts:1728–1729`:** "Time management needs to know whether a timed assessment was submitted or collected at time-up, which nothing records yet, so every run is untimed." Also stale. The untimed schema is at 1731. `judge-engineering-process.ts` uses it unconditionally.
- **T3 shipped the data:**
  - `assessment.collectionReason` (`schema.ts:1341`, pgEnum at 323, `AssessmentCollectionReason` at `src/lib/enums/assessments.ts:122`);
  - `assessment_commit.afterDeadline` (1911);
  - `timeLimitMinutes` on brief and assessment (1240, 1314).
- **The dropped handoff:**
  - R3's doc ("Timing", 144–155; "As built", 80–81) defers timed work to T3.
  - T3's doc line 32 says "R3 (not landed): when it lands after T3, it fills `timing`".
  - `07-mvp-pr-split.md:211`: "If R3 has merged, T3 fills `timing`".
  - R3 merged first (PR #114, `0235065`), then T3 (PR #115, `f176c84`). Neither wired it.
  - `analytics/README.md:103` and `analytics/a1-answer-board-evals.md:66` already note that `time_management` is never produced.
- **The R3 doc still holds the full design:** the `<timing>` block (144–155), the four-dimension schema (213) and the level descriptors (245).

## Change

### (a) Reset every result column

`rerun-eval-run.ts`:

- **Types:** a named type for the columns a reset owns, derived from the table so a new column is a compile error until it is listed.

  ```ts
  type EvalRunResetColumns = Required<
    Omit<
      typeof assessmentEvalRun.$inferInsert,
      "id" | "assessmentId" | "eval" | "headSha" | "createdAt" | "status" | "attempt"
    >
  >;
  ```

- **Constants** (file-local, not exported):

  ```ts
  const EVAL_RUN_RESET: EvalRunResetColumns = {
    baseSha: null,
    promptVersion: null,
    modelId: null,
    providerSlug: null,
    level: null,
    summary: null,
    dimensions: null,
    strengths: null,
    concerns: null,
    wasTruncated: false,
    unreviewedPaths: [],
    error: null,
    startedAt: null,
    completedAt: null,
  };
  ```

- **Service:** `.set({ ...EVAL_RUN_RESET, status: AssessmentEvalRunStatus.Pending, attempt })`. The `where`, the race check and the send are unchanged.
- **Comment at 31–32:** unchanged. It becomes true.

### (c) Error classes use the enum

- **`src/lib/errors/workbench.ts`:** import `WorkbenchErrorCode` and replace the 13 mirrored literals in the table above with their enum members, e.g. `super(WorkbenchErrorCode.FsWriteConflict, message)`.
  - The string values are identical, so the daemon and browser behave the same and no template rebuild is needed.
  - The other 11 literals stay.
- **`server/middleware/sandbox-auth.ts:37–40`:** build the envelope from `new SandboxNotAuthenticatedError("Missing token")`, the way the catch at 45–47 does, so the file carries no code literal.
- **Enum comment (427–428):** unchanged. It becomes true.

### (d) Correct `06-evals.md` in place

Edit only the rows in the drift table. 06 stays a design sketch, and the per-PR docs stay authoritative.

- **Source table (36, 38–40):**
  - the wait row names `read-ai-collaboration-settle-state.ts` and `sleepUntil`, and points to the R2 doc for the snapshot wait;
  - delete the 09b row;
  - delete the 09c row, because P2 removes the reasoning graph;
  - the capture row lists the tables R2 actually reads.
- **§1 (57, 60):**
  - drop "time management (timed only)" and link to (e)'s follow-up;
  - delete the bullet at 60.
- **§2 (69–75):** match `resolve-eval-eligibility.ts`, add `NoBaseline`, and say that no-prompts and no-commits are settled in the pipelines.
- **§4 R2 (143–154):** replace the step block with the actual order in the drift table, and fix the inputs bullet.
  - The block says "waits for late telemetry", not how long or on what, so P1 needn't touch 06.
- **§4 R3 (161–167):** match the actual steps, and move timing to "not built".
- **291:** add "union-alpha answers first; see B1".
- **Pointer under line 13:** "Corrected against HEAD `8d1c931` for R2 and R3; the R2/R3 docs' 'As built' sections are the detail."

### (e) Make the time_management comments true, and record the handoff

This PR doesn't build timed engineering process (Decision 5). It fixes only what is false today.

- **`src/lib/constants/assessment-evals.ts:252–254`:** "A level describes how the work was run … Time management is timed-only and isn't graded yet: the timed schema and the timing block aren't built, so every run uses these three."
- **`src/lib/schemas.ts:1728–1729`:** "Every run is judged untimed: the timed schema and the timing block aren't built, although T3 records how each timed assessment ended."
- **R3 doc, "As built":** add one bullet. T3 merged after R3 without wiring timing, so neither PR built `time_management`, and the design in "Timing" still stands.
- **T3 doc, line 32:** add "(R3 merged first; the handoff was not done)".
- **Unchanged:** the catalog copy at 40 (A1 owns it), the enum member and the test at `build-engineering-process-messages.test.ts:91`. Both stay true until the follow-up.

## Schema changes

None.

## Files added / changed

| File | Change |
|---|---|
| `src/server/services/assessment-evals/rerun-eval-run.ts` | `EvalRunResetColumns`, `EVAL_RUN_RESET`, `.set` spreads it; clears `promptVersion` |
| `src/lib/errors/workbench.ts` | 13 codes from `WorkbenchErrorCode` |
| `server/middleware/sandbox-auth.ts` | missing-token envelope from `SandboxNotAuthenticatedError` |
| `src/lib/constants/assessment-evals.ts` | comment at 252–254 |
| `src/lib/schemas.ts` | comment at 1728–1729 |
| `docs/plans/timed-assessments/06-evals.md` | drift corrections and pointer |
| `docs/plans/timed-assessments/mvp/r3-engineering-process-eval.md` | one "As built" bullet |
| `docs/plans/timed-assessments/mvp/t3-deadline-and-collect.md` | line 32 note |
| `tests/unit/assessment-evals/rerun-eval-run.test.ts` | **new** |
| `tests/unit/workbench/workbench-error-codes.test.ts` | **new** |

## Verification

1. **`bun run check`** passes.
   - The typecheck proves (a) is complete: `EVAL_RUN_RESET` fails to compile if a result column is missing.
2. **Vitest:**
   - **`tests/unit/assessment-evals/rerun-eval-run.test.ts`** (new). It uses `fakeCopilotDatabase` from `tests/unit/copilot/_fake-copilot-database.ts`, with `vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }))` as in `resolve-eval-evidence-keys.test.ts`, and `vi.mock("@/server/inngest", () => ({ inngest: { send: inngestSendMock } }))` as in `tests/unit/assessments/start-assessment.test.ts:48`. Stage `assessmentEvalRun` → `[{ eval: "code_quality", status: "completed", attempt: 1, organizationId: "org_1" }]`.
     - **"clears promptVersion":** `updates[0].set.promptVersion` is `null`.
     - **"resets every column but identity":** the keys of `updates[0].set` equal the keys of `getTableColumns(assessmentEvalRun)` minus `id`, `assessmentId`, `eval`, `headSha` and `createdAt`.
     - **"bumps the attempt and requests it":** `set.attempt` is 2, `set.status` is `pending`, and one send has id `eval-run-<id>-2` with `data.attempt` 2.
     - **"refuses a running run":** a staged `status: "running"` throws `EvalRunNotRerunnableError` with no update and no send.
     - **"a lost race sends nothing":** `updateResults: [[]]` throws `EvalRunNotRerunnableError`, and the send mock isn't called.
   - **`tests/unit/workbench/workbench-error-codes.test.ts`** (new):
     - **"every mirrored class carries its enum code":** a `test.each` over the 13 table rows asserts `new <Class>("m").code === WorkbenchErrorCode.<Member>`.
   - **`tests/unit/assessment-evals/build-engineering-process-messages.test.ts`** still passes unchanged.
3. **Manual checklist (ask the user to run the stack; agents never start servers):**
   1. **(a), re-run.** With Inngest running, run `bun run ops:run-evals --assessment <id> --eval engineering_process --json` on an assessment whose engineering-process run completed. While the re-run is `pending` or `running`, `promptVersion` is `null`.
   2. **(c), workbench.** Open a workbench and trigger one refused command: open a binary file in the editor, or delete the default worktree. The same message appears as before. No template rebuild is needed; the frames are value-identical.

## Decisions

- **Decision 1. How (a) guards against the next missed column.** **Recommend the typed reset constant plus the key-set test.**
  - Adding only `promptVersion: null` fixes today and repeats the bug with the next column.
  - Deriving the reset at runtime from `getTableColumns` hides the per-column defaults (`wasTruncated: false`, `unreviewedPaths: []`) in a loop.
  - The typed constant fails at compile time, and the test fails if someone widens the `Omit`.
- **Decision 2. (b), the evidence links.** Dropped: the user is deleting the reasoning graph (P2).
- **Decision 3. How far (c) goes.** **Recommend the 13 mirrored codes only.**
  - `WorkbenchErrorCode` is documented as the set of codes an `error` frame carries. Adding the 11 server-only codes would blur that.
  - Every other domain's error file also uses literals. A repo-wide error-code enum convention is a separate decision, not a bug fix.
- **Decision 4. How (d) treats 06.** **Recommend minimal in-place corrections plus the pointer.**
  - Marking 06 superseded wholesale throws away the parts that are still right (the goal, §1's question per eval, the runnability design).
  - Leaving it as is keeps sending readers to inputs that don't exist.
- **Decision 5. `time_management`: build it or drop it.** **Recommend building it in its own PR** (`feat(evals): timed engineering process`).
  - The design is in the R3 doc, the data shipped in T3, the catalog already promises it, and A1 renders whatever dimensions a run stores.
  - It changes a prompt and bumps `ENGINEERING_PROCESS_PROMPT_VERSION`, which doesn't belong in a fix bundle.
  - If the user drops it instead, this PR also deletes `EngineeringProcessDimension.TimeManagement`, the assertion at `build-engineering-process-messages.test.ts:91`, and "and time management" from the catalog copy at 40, and 06 row 57 says "not planned".
- **Decision 6. The two reasoning-watermark bugs** (a remainder rollback can skip events; `received_at` is transaction time). Moot: both live in the 09c code that P2 deletes.
- **Decision 7. One PR or four.** **Recommend one PR with one commit per item.** Each item is small and independent, so a reviewer can read them commit by commit, and any one reverts cleanly.
