# 01 — Submit without a pull request

## Goal

Submitting an assessment means "I'm done", not "here is my pull request". After this PR:

- `submitAssessment` no longer takes or verifies a PR number.
- At submit it reads the default branch's HEAD from GitHub and stores it as `assessment.submission_head_sha`.
- The existing freeze workflow locks the repository exactly as it does today.
- The candidate's web submit becomes one confirmed button.
- The recruiter's Delivered card shows the final commit instead of the submitted PR.

## Depends on

Nothing in this series. It uses these existing pieces:

- `submitAssessment` (`src/server/services/assessments/submit-assessment.ts`)
- `transitionAssessment` (`src/server/services/assessments/transition-assessment.ts`)
- `findAssessmentGithubContext` (`src/server/services/assessments/helpers.ts:185`), whose `repository` row carries `defaultBranch` (`src/server/db/schema.ts:1332`)
- `createInstallationOctokit` (`src/server/github/app-auth.ts`)
- `toGithubRestError`
- the freeze workflow (`workers/workflows/assessments/freeze-repository.ts`)

---

### 1. The service

`submitAssessment` keeps its shape except for the PR:

1. `findAssessmentForCandidate` checks ownership.
2. The status must be `InProgress`, otherwise it throws `AssessmentInvalidTransitionError`.
3. It loads the GitHub context, or throws `AssessmentProvisioningError`.
4. It creates an installation Octokit.
5. **New:** it reads the final commit with `octokit.repos.getBranch({ owner, repo, branch: context.repository.defaultBranch })` and takes `commit.sha`. GitHub errors go through `toGithubRestError`.
6. It calls `transitionAssessment({ to: Submitted, expectedFrom: InProgress, submissionHeadSha })`.
7. It sends the same three Inngest events as today: freeze, reconcile, and score prompts when the environment is instrumented.

`SubmitAssessmentInput` loses `pullRequestNumber`. The service returns a named `SubmittedAssessment` type, `{ submittedAt, submissionHeadSha }`, so the CLI route in 04 can echo it without a second read. Callers that ignore the return value are unaffected.

The SHA is read **before** the guarded transition. The candidate still has write access until the freeze runs, so this read is what makes "the final repo" a fixed thing. A push after submit lands in the repository but isn't the submitted commit, and the recruiter view says so (§3).

Delete `readChosenPullRequest`, its two types, and `AssessmentNoPullRequestError` (`src/lib/errors/assessments.ts:79`).

### 2. Transition input

In `TransitionAssessmentInput`, `submissionPullRequestNumber?: number` becomes `submissionHeadSha?: string`. The spread in the `.set({...})` is updated to match, and so is the comment above the type, which now reads "the head commit at submit".

### 3. Candidate and recruiter UI

**Candidate**, `src/app/dashboard/(shell)/assessments/[assessmentId]/`:

- `submit-assessment-form.tsx` drops the PR select. It becomes a "Submit assessment" button that opens a shadcn `AlertDialog`, which says:
  > Your repository becomes read-only and the time window closes. You can't undo this.
- Confirming calls `submitAssessmentWork({ assessmentId })`.
- `candidate-assessment-panel.tsx:79-85` stops calling `listAssessmentPullRequests`, and `assessment-progress.tsx` stops threading `pullRequests`. Delete `list-assessment-pull-requests.ts` and its `AssessmentPullRequestOption` type if nothing else uses them.
- The "Submitted work" card (`assessment-progress.tsx:232-248`) links to `${repository.htmlUrl}/commit/${submissionHeadSha}` and labels it with the short SHA.

**Recruiter**, `src/app/org/[orgSlug]/assessments/[assessmentId]/`:

- `assessment-detail-body.tsx:254` currently finds `submittedPullRequest` by number. That lookup goes. `submittedPullRequest` in `src/lib/types/assessments.ts:218` becomes `submittedCommit: { sha: string; htmlUrl: string } | null`.
- `describe-delivery.ts:34-39` phrases it as `Submitted at commit abc1234`.
- The delivered section's `SubmittedPullRequestRow` becomes a commit row.
- Pull requests keep appearing in the delivered section's PR list as ordinary activity. They just aren't "the submission".

### 4. Load and types

`load-assessment.ts:135,219` and `src/lib/types/assessments.ts:162,267` rename `submissionPullRequestNumber: number | null` to `submissionHeadSha: string | null`. `submitAssessmentSchema` (`src/lib/schemas.ts:1522`) becomes `z.object({ assessmentId: z.string().min(1) })`.

## Schema changes

```ts
// src/server/db/schema.ts — assessment (replaces :1257)
submissionHeadSha: text("submission_head_sha"),
```

`submission_pull_request_number` is dropped. Existing rows are test data, so this is a drop and add rather than a backfill.

> After editing `src/server/db/schema.ts`, run `bun run db:generate` then `bun run db:migrate`. Never hand-edit `src/server/db/migrations/`.

## Files added / changed

| File | Change |
|---|---|
| `src/server/db/schema.ts` | drop `submissionPullRequestNumber`, add `submissionHeadSha` |
| `src/server/services/assessments/submit-assessment.ts` | no PR; read default-branch HEAD; return `SubmittedAssessment` |
| `src/server/services/assessments/transition-assessment.ts` | `submissionHeadSha` replaces the PR number |
| `src/server/services/assessments/list-assessment-pull-requests.ts` | **deleted** if orphaned |
| `src/server/services/assessments/load-assessment.ts` | project `submissionHeadSha` |
| `src/lib/schemas.ts` | `submitAssessmentSchema` → `{ assessmentId }` |
| `src/lib/errors/assessments.ts` | delete `AssessmentNoPullRequestError` |
| `src/lib/types/assessments.ts` | rename fields; `submittedCommit` view type |
| `src/lib/helpers/assessments/describe-delivery.ts` | commit phrasing |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/submit-assessment-form.tsx` | confirm-dialog button |
| `.../candidate-assessment-panel.tsx`, `.../assessment-progress.tsx` | drop PR fetch; commit link |
| `src/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-body.tsx`, `assessment-delivered-section.tsx` | submitted commit row |
| `tests/unit/assessments/*` | see Verification |

## Key decisions

- **The default branch's HEAD is the submission.** It's the one ref the recruiter reads first, and the only one that's always present.
- **The SHA is read before the transition.** A GitHub failure then leaves the assessment `InProgress` so it can be retried, not `Submitted` with no commit.
- **Pull requests remain visible activity.** The submission just doesn't point at one.

## Rejected alternatives

- **Keep the PR as optional metadata.** Two meanings of "submitted work" would drift, and the user wants submit to be purely "I'm ready".
- **Record every branch's HEAD.** The frozen repository already preserves them, and the recruiter view needs one canonical commit.
- **Trust a SHA sent by the client (from the CLI's `git rev-parse`).** The server can read it authoritatively, and a client SHA might never have been pushed.

## Verification

1. `bun run check` passes.
2. The Vitest tests for `submitAssessment` (mocking the Octokit and `inngest.send`):
   - it records the SHA from `getBranch`;
   - it sends freeze, reconcile, and score only when instrumented;
   - it throws `AssessmentInvalidTransitionError` when the status isn't `InProgress`;
   - a `getBranch` failure leaves the status unchanged.
3. `describeDelivery` phrasing with and without a submitted commit.
4. **Manual, on your running stack:**
   1. Submit from the web with no PRs open.
   2. Confirm `submission_head_sha` matches GitHub.
   3. Confirm the candidate becomes a read-only collaborator.
   4. Confirm the recruiter's Delivered card links to the commit.

## Open questions

- If the default branch is empty (no commits after the baseline), should submit warn or refuse? This doc lets it through; the recruiter sees the baseline commit.
