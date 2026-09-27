# Timed assessments, source repositories and auto-reviewers: plan series

Today a company can offer only one kind of assessment: an open-ended take-home. They write a brief, optionally point at a template repository, and issue it. The candidate accepts, gets a private repository, works until they submit or the calendar deadline passes, and a human scores the result against the brief's rubric.

This series adds three things:

1. **Timed assessments.** The company sets a working time limit (say 90 minutes). The clock starts when the candidate presses Start, not when they accept, and work is collected automatically when time runs out.
2. **Connected source repositories.** The company connects any repository they own. We copy a clean snapshot of it into a fresh private repository for each candidate, and hide anything marked grader-only, such as reference solutions and hidden tests.
3. **Requirements and auto-reviewers.** The company states requirements the candidate can see, keeps a grading rubric the candidate can't, and attaches automated reviewers. We ship a baseline LLM reviewer that is on by default. Companies can add their own LLM reviewers and test runners.

These are design documents organised **by area, not by pull request**. No application code ships with them.

**MVP (decided 2026-09-26):**
- **In scope:**
  - timed assessments (01, 02);
  - a fixed, platform-standard set of **evals** run on the collected commit (06), which replaces 05's reviewer model;
  - eval analytics (`analytics/`).
- **Post-MVP:** source repositories (03), requirements (04), and company-configured reviewers and test runners (05).
- The PR split is in [07-mvp-pr-split.md](07-mvp-pr-split.md).

## The core idea

> An assessment format is the combination of a clock policy, a source, and a set of reviewers. A take-home and a timed assessment differ only in the clock policy. Everything else (repositories, requirements, reviewers) is shared, so each piece should be built once and used by both formats.

## What already exists

| Piece | Where |
|---|---|
| Brief, rubric and versioning (edits after `firstIssuedAt` bump `version`; criteria and assessments pin it) | `src/server/db/schema.ts` (`assessmentBrief`, `assessmentRubricCriterion`), `src/server/services/assessment-briefs/update-brief.ts`, `update-rubric.ts` |
| Brief environment (`local`, `workbench`, `own_harness`), pinned onto the assessment at issue | `assessment_environment` pgEnum, `src/server/services/assessments/issue-assessment.ts` |
| State machine with `in_progress → expired` already legal | `src/lib/helpers/assessments/resolve-assessment-transition.ts` |
| One write path that stamps the milestone column (`startedAt` on `in_progress`) | `src/server/services/assessments/transition-assessment.ts` |
| Invitation expiry, `dueAt`, the clock resolver, zoned rounding (02a) | `src/lib/helpers/assessments/resolve-assessment-clock.ts`, `resolve-accepted-due-at.ts` |
| One private repository per candidate, generated from a template, plus a collaborator invite at `push` | `workers/workflows/assessments/provision-repository.ts`, `workers/activities/assessments/create-assessment-repository.ts`, `invite-candidate-collaborator.ts` |
| Template validation (same account, `is_template`, visible to the installation, not archived) | `src/server/services/assessment-briefs/validate-template-repository.ts` |
| Submit records the default branch HEAD as `submissionHeadSha` (no PR) and fires freeze | `src/server/services/assessments/submit-assessment.ts` |
| Freeze downgrades the collaborator to `pull` and kills the sandbox | `workers/workflows/assessments/freeze-repository.ts` |
| Ingestion of pushes, PRs, reviews and check runs from GitHub webhooks | `workers/workflows/github/process-webhook-delivery.ts` |
| Structured LLM calls (Zod schema, retries, `llm_usage` ledger) | `src/server/ai/structured-completion.ts`, `LlmCallStage` in `src/lib/enums/ai.ts` |
| E2B sandbox provider | `src/server/sandbox/e2b-sandbox-provider.ts` |
| Human rubric review and the answer board's Review section | `assessment_human_review`, `src/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-review-section.tsx` |

## What is missing

- **Nothing enforces a deadline.** No job runs at `dueAt`, nothing ever writes `expired`, and submit doesn't check the clock. The design is in `assessment-invitations/02-invitation-record-and-deadlines.md`; parts 02b and 02c are not started.
- **Nothing reviews code automatically.** `business-platform/08-pull-request-model-review.md` designs a PR-triggered model review that was never built, and it assumes PR-based submission, which no longer exists.
- **There is no concept of a working time limit.** `expectedHours` is only a label.
- **Templates are strict and leaky.** A source must be flagged `is_template`, is copied with its full history, is read at whatever HEAD it has when each candidate accepts, and can't keep anything back from the candidate.

## Areas

| # | Doc | Covers |
|---|---|---|
| 01 | [01-assessment-format.md](01-assessment-format.md) | **MVP.** The `format` dimension on the brief and assessment, timed-only brief fields, versioning, the issue form |
| 02 | [02-clock-and-enforcement.md](02-clock-and-enforcement.md) | **MVP, timed only.** Start vs accept, how `dueAt` is derived per format, deadline jobs, auto-collect, late work, the GitHub invite problem under a timer, the candidate's countdown |
| 03 | [03-source-repositories.md](03-source-repositories.md) | **Post-MVP.** Connecting a repository, snapshot copy, pinning the source commit, grader-only paths and assets |
| 04 | [04-requirements.md](04-requirements.md) | **Post-MVP.** Candidate-visible requirements vs a hidden rubric, and judged vs checked items |
| 05 | [05-auto-reviewers.md](05-auto-reviewers.md) | Reviewer config, the baseline reviewer, custom LLM and test-runner reviewers, the review run pipeline, storage, results UI, calibration. **Superseded by 06 for the MVP.** Its test-runner and custom-reviewer parts are post-MVP |
| 06 | [06-evals.md](06-evals.md) | **MVP.** Platform-standard evals (code quality, AI collaboration, engineering process, runnability). Each has its own Inngest pipeline, and only runnability uses an E2B sandbox, running a Claude Agent SDK agent behind a model proxy. Also covers citation verification, storage and per-brief toggles |
| 07 | [07-mvp-pr-split.md](07-mvp-pr-split.md) | **MVP.** PR split in three tracks: T (clock), R (evals), A (analytics). Covers scope, dependencies, migrations owed and verification per PR |
| — | [analytics/README.md](analytics/README.md) | **MVP.** Eval results on the answer board, brief cohort insights and role comparison. A stub; each PR gets its own doc |

## How the pieces connect

```text
 Company authors brief                        Candidate                                  After submit / time up
┌───────────────────────────┐   issue   ┌─────────────────────────────┐         ┌─────────────────────────────────┐
│ format: take_home | timed │ ────────► │ accept  → pre-provision repo │         │ freeze (collaborator → pull)    │
│ time limit (timed)        │           │           from pinned source │         │   │                             │
│ source repo @ pinned sha  │           │ start   → clock starts (timed)│        │   ▼                             │
│ grader-only paths         │           │ work    → pushes, telemetry  │ ──────► │ review run (per reviewer)       │
│ requirements (visible)    │           │ submit  ─┐                   │         │   baseline LLM / custom LLM /   │
│ rubric (hidden)           │           │ time up ─┴► collect HEAD sha │         │   test runner (E2B + hidden     │
│ reviewers                 │           └─────────────────────────────┘         │   tests from grading assets)    │
└───────────────────────────┘                                                   │   ▼                             │
                                                                                │ answer board: Review section    │
                                                                                │   model + human side by side    │
                                                                                └─────────────────────────────────┘
```

## Cross-cutting constraints

### 1. The server owns the clock

`startedAt` and `dueAt` are written by the server, and every guard reads the server's clock. The browser and CLI only render a countdown from `dueAt`. A candidate can't earn extra time through a slow network, a closed laptop or a tampered client.

### 2. Provisioning never eats the candidate's time

Anything slow (creating the repository, copying the source, writing capture settings, booting a sandbox) happens before the clock starts. Pressing Start should only flip a status and grant access.

### 3. What was collected is fixed

Whether the candidate submits or time runs out, we record one commit SHA and everything downstream reviews that commit. Pushes after it are kept and flagged, but never reviewed as the submission.

### 4. Reviewers are advisory; humans decide

Every automated score carries its reasons and citations and is labelled advisory. No overall "model score" tile is ever shown on its own. This carries over `business-platform/08`'s posture. Automated results are for the company only. The candidate sees that the submission succeeded, nothing more.

### 5. Grader-only material never reaches the candidate

Hidden tests and reference solutions are never pushed to the candidate's repository or its git history, and never put into a sandbox the candidate can reach.

### 6. Everything a company configures is versioned with the brief

Format, time limit, source commit, grader-only paths, requirements and reviewers all join the `firstIssuedAt` versioning. A candidate who is mid-assessment is never judged against a changed test.

## Relationship to other plan series

| Series | Relationship |
|---|---|
| `assessment-invitations/02` (02b, 02c) | 02 in this series needs 02c's deadline jobs. 02b's submit claim was designed around PR verification and needs a refresh now that submit records the HEAD SHA. |
| `assessment-invitations/07` reminders | Timed assessments need a "you haven't started yet" reminder in addition to 07's deadline reminders. |
| `business-platform/08` PR model review | Superseded by 05 in this series. Its citation contract, injection posture, diff preparation and advisory copy carry over. Its PR trigger, table shapes and candidate visibility do not. |
| `assessment-invitations/02c` | Its `expired` outcome for take-homes at the deadline is replaced by auto-collect of the last pushed commit, even if nothing was pushed. `expired` remains only for "never accepted" and "never started". |
| `candidate-cli/04` submit | `recruit-me submit` and auto-collect share one "collect" path. `recruit-me time` (listed under "Beyond v1") becomes the terminal countdown. |
| `own-harness/*` | Timed assessments pair naturally with instrumented environments. The workbench environment is out of scope for timed in the MVP. |

## Schema overview (all areas)

| Area | Tables | Enums |
|---|---|---|
| 01 | `assessment_brief`: `format`, `time_limit_minutes`, `start_window_hours`. `assessment`: `format`, `time_limit_minutes`, `start_window_hours` (pinned), `start_by` (stamped at accept) | new `assessment_format` (`take_home`, `timed`) |
| 02 | `assessment`: `collection_reason` (reuses `submission_head_sha`); `assessment_commit`: `after_deadline` | new `assessment_collection_reason` (`submitted`, `time_expired`); `assessment_status` gains `ready` |
| 03 | `assessment_brief`: `source_repository_full_name`, `source_ref`, `source_commit_sha`, `grader_only_paths[]`. `assessment_repository`: `source_commit_sha` | — |
| 04 | `assessment_rubric_criterion`: `visibility`, `kind`, `check_config` | new `rubric_criterion_visibility`, `rubric_criterion_kind` |
| 05 (post-MVP) | new `assessment_reviewer` (brief-versioned), `assessment_review_run`, `assessment_review_score` | new `assessment_reviewer_kind`, `assessment_review_run_status`; `llm_call_stage` gains `assessment_review` |
| 06 | new `assessment_eval_run`. `assessment_brief`: `enabled_evals`. `assessment`: `evals` (pinned) | new `assessment_eval`, `assessment_eval_run_status` (TS mirrors in `src/lib/enums/assessment-evals.ts`); `llm_call_stage` gains `assessment_eval` |

Every pgEnum gets a matching TS enum in `src/lib/enums/assessments.ts` with identical values. Migrations are generated by the user (`bun run db:generate`, `bun run db:migrate`) and never written by hand.

## Decisions (made by the user on 2026-09-26)

| Decision | Chosen |
|---|---|
| Who starts the clock | **The candidate**, by pressing Start. They accept a read-only (`pull`) invite beforehand. Start upgrades them to `push`, so they can push immediately. Freeze downgrades them back to `pull`. See 02 §4 |
| What counts when time runs out | **The last pushed commit** (default branch HEAD) is the submission, collected automatically. The same rule applies to take-homes at their deadline |
| Hidden tests | **Post-MVP.** They will live in the **company's connected source repository** under grader-only paths. At review time a sandbox is spun up with the candidate's repository plus those tests. See 03 §3, 05 §3. The MVP has no hidden tests and no company tests |
| What candidates see afterwards | **Only that the submission succeeded.** No automated results, test results or scores |
| Reviewer model | **Companies choose it, post-MVP.** The MVP uses one platform model |
| What gets reviewed (MVP) | **Platform-standard evals**, not company reviewers. Each eval is a question about the person, with a pipeline we configure in code, and evals run independently. See 06 |
| Where evals run (MVP) | **Multi-step Inngest pipelines** on the server for code quality, AI collaboration and engineering process. **Only runnability uses an E2B sandbox**, where a Claude Agent SDK agent reaches the model through a proxy, so the credential never enters the sandbox. See 06 §4, §5 |
| Company configuration (MVP) | **Toggles only.** Evals can be switched on or off per brief. There are no custom reviewers, model choice or tests |
| Deadline enforcement (MVP) | **Timed only.** Take-home auto-collect at the deadline comes later |
| Pausing | **None.** A timed assessment can't be paused after Start |
| Environments | **`local` and `own_harness`** in the timed MVP, now that committed hooks exist. The workbench environment is out of scope for timed in the MVP (2026-09-26) |
| Nothing pushed at time-up | Still **submitted**, recording the baseline commit. The company sees "no changes"; reviewers are skipped |
| Partial credit | **Allowed.** A test-checked requirement scores its weight × the fraction of its tests passing |
| Time extensions / company grace period | **Deferred.** Wanted eventually, as per-candidate extra time on the assessment row |
| Extending a clock after an outage | **Deferred** |

## Still open

Nothing blocking. Accepted defaults and known follow-ups:

- **Source repository edge cases (03):** accepted MVP defaults are company-owned repositories only, reject Git LFS, and require an organization install.
- **Brief authoring UX:** the current brief editor is non-intuitive and will be redesigned. The editor changes in 01, 03, 04 and 05 are provisional; the data model (format, source, requirements, reviewers on a versioned brief) is what these docs commit to.

## Glossary

| Term | Meaning |
|---|---|
| Format | `take_home` or `timed`, the clock policy. It is independent of the environment |
| Environment | Where the candidate works: `local`, `workbench` or `own_harness` (existing) |
| Start | The candidate action that starts a timed clock. For take-homes, accept does this job |
| Collect | Recording the final commit, triggered either by the candidate submitting or by time running out |
| Source repository | The company's repository we snapshot for each candidate. It replaces "template repository" |
| Grader-only paths | Paths in the source that are never copied to the candidate and are available only to reviewers |
| Requirement | A rubric item the candidate can see |
| Reviewer | A configured automated evaluator: baseline LLM, custom LLM, or test runner |
| Review run | One reviewer's run against one collected commit |
