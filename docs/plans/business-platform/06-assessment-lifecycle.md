# 06 — Assessment Lifecycle

## Goal

Issue a brief to a lead, show the candidate exactly what the company will see, and on acceptance create a private repository in the company's GitHub account with the candidate invited. Track the assessment through submission, expiry, or withdrawal. The lead timeline and the candidate dashboard both show where it stands.

This is the PR where the platform starts witnessing work. `07` reads it.

## Depends on

`02-pipelines-and-leads.md`, `05-assessment-briefs.md` (which transitively needs `04`).

---

## States

```ts
export enum AssessmentStatus {
  Invited = "invited",          // company issued; candidate has not answered
  Accepted = "accepted",        // candidate accepted; repository being provisioned
  InProgress = "in_progress",   // repository ready and candidate has access
  Submitted = "submitted",      // candidate pressed Submit; a PR is recorded
  Completed = "completed",      // company finished reviewing (07)
  Declined = "declined",        // candidate said no
  Expired = "expired",          // dueAt passed without submission
  Cancelled = "cancelled",      // company withdrew it
}
```

```text
invited ──► accepted ──► in_progress ──► submitted ──► completed
   │            │              │
   ├─► declined │              ├─► expired
   └─► cancelled ◄─────────────┘  (cancelled from any non-terminal state)
```

Transitions are enforced in one place — `transition-assessment.ts` takes `{ assessmentId, to, expectedFrom }` and the update is scoped to `status = expectedFrom`, so two racing transitions cannot both succeed. Every workflow and action goes through it.

**Every milestone is a timestamp column** (`invitedAt`, `acceptedAt`, `startedAt`, `submittedAt`, `completedAt`, `closedAt`) rather than a separate event log. Milestones are precisely what the company is allowed to see, and a column per milestone makes the visible set legible in the schema.

---

## The acceptance screen

The candidate sees, before any button is enabled:

1. The workspace name and the brief's title, prose, expected hours, and deadline.
2. **What the company will see**, verbatim from `ASSESSMENT_VISIBILITY_DISCLOSURE` in `src/lib/constants/assessments.ts`:

```text
Acme will see:      when you accepted, started, and submitted
                    each pull request: title, description, size, files, commits,
                      CI results, reviews, and the dates it was opened and merged
                    totals: how many commits and pull requests, and how large

Acme will not see:  when individual commits were made
                    a live feed of your activity
                    which days or times you worked
```

3. That AI assistance is expected and that the rubric asks for reasoning.
4. That they need a linked GitHub account (they either have one via `github_account`, or are sent to `/dashboard/github` to link it first).

Accepting stores `disclosureVersion` on the assessment row. The business dashboard in `07` renders per that version. A new version of the disclosure is a new constant entry, never an edit.

Declining is one click and asks for no reason.

---

## Provisioning

Accept → `transition(invited → accepted)` → `inngest.send({ id: assessmentId, name: ASSESSMENT_PROVISION })` → `workers/workflows/assessments/provision-repository.ts`:

```text
id: "assessments-provision-repository"       singleton: { key: "event.data.assessmentId", mode: "skip" }
  step.run("load-context")            → executeLoadProvisioningContextActivity
                                        (brief at its pinned version, installation, candidate login)
  step.run("create-repository")       → executeCreateAssessmentRepositoryActivity
                                        template → POST /repos/{t}/generate
                                        blank    → POST /orgs/{org}/repos  or  POST /user/repos
                                        private: true, name: <slug>-<candidate-login>-<short id>
  step.run("write-brief")             → executeWriteBriefReadmeActivity        (blank repos only)
  step.run("invite-candidate")        → executeInviteCandidateCollaboratorActivity
                                        PUT /repos/{o}/{r}/collaborators/{login}  permission: push
  step.run("record-repository")       → executeRecordAssessmentRepositoryActivity
  step.run("mark-in-progress")        → transition(accepted → in_progress)
  onFailure                           → provisioningError set, status stays accepted
```

**Every step is idempotent on replay.** `create-repository` first looks for an `assessment_repository` row (a retry after the POST succeeded but before the row was written would otherwise create a second repository), and falls back to `GET /repos/{o}/{r}` by the deterministic name. The collaborator PUT is idempotent by GitHub's contract.

**The candidate's invitation is a GitHub invitation.** GitHub emails it; the candidate accepts on GitHub. The `member` webhook (`added`) is what moves the repository row to `collaborator_accepted`, and the candidate dashboard shows "Accept the invitation on GitHub" until then. There is no platform-side substitute.

**Repository name is deterministic** from `(brief slug, candidate login, short assessment id)` so a replay can find it and so a company scanning its GitHub account can tell what a repository is.

**Company reviewers already have access** because the repository is in their account. If the installation is on a personal account rather than an org, the account owner has access; other workspace members do not, and that is recorded as an open question rather than solved with a second round of collaborator invitations.

---

## Submission

The candidate opens a pull request against the default branch on GitHub, then presses **Submit** on the platform. `submit-assessment.ts`:

1. Requires `in_progress` and at least one open or merged PR on the repository (`07`'s `assessment_pull_request` table; in this PR before `07` lands, a live `GET /repos/{o}/{r}/pulls` through the installation token).
2. Records `submissionPullRequestNumber` — the candidate picks if there are several; the newest is preselected.
3. `transition(in_progress → submitted)`.
4. Sends `ASSESSMENT_FREEZE`: a small workflow that downgrades the candidate's collaborator permission to `pull`, so the artefact under review stops changing. The candidate keeps read access and can fork.

Nothing prevents the candidate pushing to the default branch directly during the assessment; it simply is not a submission. The acceptance screen says "open a pull request when you are done".

---

## Expiry and cancellation

`dueAt = acceptedAt + brief.deadlineDays` is written at acceptance. An hourly cron in `09` moves overdue `in_progress` assessments to `expired`; until `09` lands, `load-assessment.ts` computes `isOverdue` for display and nothing changes state automatically. The company can cancel from any non-terminal state; cancelling an `in_progress` assessment also runs the freeze workflow so the candidate does not keep write access to a repository the company has walked away from.

Neither expiry nor cancellation deletes the repository. It is the company's, and the archive action lives in `09`.

---

## Schema changes

```ts
export const assessment = pgTable(
  "assessment",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    leadId: text("lead_id")
      .notNull()
      .references(() => lead.id, { onDelete: "cascade" }),
    // Denormalized so the candidate dashboard never joins through lead to find
    // its own assessments, and so a cascade from the profile is direct.
    candidateProfileId: text("candidate_profile_id")
      .notNull()
      .references(() => candidateProfile.id, { onDelete: "cascade" }),
    briefId: text("brief_id")
      .notNull()
      .references(() => assessmentBrief.id, { onDelete: "restrict" }),
    briefVersion: integer("brief_version").notNull(),
    status: assessmentStatusEnum("status").notNull().default("invited"),
    disclosureVersion: integer("disclosure_version"),
    dueAt: timestamp("due_at"),
    invitedAt: timestamp("invited_at").notNull().defaultNow(),
    acceptedAt: timestamp("accepted_at"),
    startedAt: timestamp("started_at"),
    submittedAt: timestamp("submitted_at"),
    completedAt: timestamp("completed_at"),
    closedAt: timestamp("closed_at"),
    submissionPullRequestNumber: integer("submission_pull_request_number"),
    provisioningError: text("provisioning_error"),
    issuedByUserId: text("issued_by_user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (table) => [
    index("assessment_org_status_idx").on(table.organizationId, table.status),
    index("assessment_candidate_idx").on(table.candidateProfileId),
    index("assessment_lead_idx").on(table.leadId),
    index("assessment_due_status_idx").on(table.status, table.dueAt),
  ],
);

export const assessmentRepository = pgTable(
  "assessment_repository",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    assessmentId: text("assessment_id")
      .notNull()
      .unique()
      .references(() => assessment.id, { onDelete: "cascade" }),
    installationId: text("installation_id")
      .notNull()
      .references(() => githubAppInstallation.id, { onDelete: "restrict" }),
    githubRepoId: text("github_repo_id").notNull().unique(),
    fullName: text("full_name").notNull(),
    htmlUrl: text("html_url").notNull(),
    defaultBranch: text("default_branch").notNull(),
    candidateGithubLogin: text("candidate_github_login").notNull(),
    // The SHA the repository had before the candidate could push. Everything at
    // or before it is template, not work, and 07 excludes it by this line.
    baselineSha: text("baseline_sha"),
    status: assessmentRepositoryStatusEnum("status").notNull().default("provisioned"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
  },
);
```

`assessment_repository_status`: `provisioned`, `collaborator_accepted`, `frozen`, `archived`. `briefId` restricts delete so a brief with assessments cannot vanish; archive is the path.

`github_repo_id` is unique and is the join key the webhook dispatcher in `04`/`07` uses to decide whether a delivery is ours.

> After editing `schema.ts`, tell the user to run `bun run db:generate` and then `bun run db:migrate`.

---

## UI

Business:

```text
src/app/org/[orgSlug]/
├── assessments/page.tsx                                  all, by status
├── leads/[leadId]/components/
│   ├── issue-assessment-form.tsx                         brief picker (active only), due override
│   └── assessment-card.tsx                               status, repository link, milestones; in the timeline
└── assessments/[assessmentId]/page.tsx                   milestones + repository; metrics arrive in 07
```

Candidate:

```text
src/app/dashboard/assessments/
├── page.tsx                                              invitations and active
├── [assessmentId]/
│   ├── page.tsx
│   └── components/
│       ├── assessment-acceptance.tsx                     brief, disclosure, accept / decline
│       ├── assessment-progress.tsx                       repository link, GitHub invite prompt, due date
│       └── submit-assessment-form.tsx                    PR picker + submit
```

`AppRoute.Assessments = "/dashboard/assessments"` joins the candidate sidebar. The candidate's page never shows anything from the workspace side: not the lead, not the stage, not notes, not any score until `08` decides.

---

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | `assessment`, `assessment_repository`, two enums |
| `src/server/db/types.ts` | two row types |
| `src/lib/enums/assessments.ts` | `AssessmentStatus`, `AssessmentRepositoryStatus` |
| `src/lib/errors/assessments.ts` | `AssessmentNotFoundError`, `AssessmentInvalidTransitionError`, `AssessmentGithubNotLinkedError`, `AssessmentNoPullRequestError`, `AssessmentProvisioningError` |
| `src/lib/constants/assessments.ts` | `ASSESSMENT_VISIBILITY_DISCLOSURE` (versioned), repository name parts |
| `src/lib/constants/inngest-events.ts` | `ASSESSMENT_PROVISION`, `ASSESSMENT_FREEZE` |
| `src/lib/schemas.ts` | issue, accept, decline, submit, cancel; the two event payloads |
| `src/lib/helpers/assessments/build-repository-name.ts`, `resolve-assessment-transition.ts` | **new** — pure, tested; the transition table is a pure function so every legal edge is a test case |
| `src/server/services/assessments/*.ts` | **new** — `issue-assessment`, `accept-assessment`, `decline-assessment`, `submit-assessment`, `cancel-assessment`, `transition-assessment`, `record-assessment-repository`, `load-assessment`, `list-organization-assessments`, `list-candidate-assessments` |
| `workers/workflows/assessments/provision-repository.ts`, `freeze-repository.ts` | **new**; registered |
| `workers/activities/assessments/*.ts` | **new** — one per step above, plus `to-inngest-error.ts` |
| `workers/workflows/github/process-webhook-delivery.ts` | handles `member` and `repository` for assessment repositories |
| `src/app/org/[orgSlug]/assessments/**`, `…/leads/[leadId]/components/` | **new** / extended |
| `src/app/dashboard/assessments/**` | **new** |
| `src/app/org/[orgSlug]/actions.ts`, `src/app/dashboard/actions.ts` | issue/cancel; accept/decline/submit |
| `src/lib/enums/routes.ts` | `Assessments` |

---

## Key decisions

**Disclosure before acceptance, versioned on the row.** Constraint 1.

**Repository in the company's account, candidate as collaborator.** The assumption in the README; the schema keys on the installation and does not care who owns it.

**Submission is an explicit act on the platform that names a PR.** Inferring submission from "a PR was opened" would make the first draft PR the submission. Candidates open PRs to ask questions.

**Freeze on submit and on cancel.** A reviewed artefact that keeps changing is a review of nothing. Read access stays.

**Milestones as columns.** Legible visibility.

---

## Rejected alternatives

- **Provisioning synchronously in the accept action.** Three GitHub calls and an email; this is what Inngest is for.
- **Branch protection on the default branch.** Forces the PR workflow, but requires `Administration: write` on a branch-protection endpoint that behaves differently for personal accounts and adds a failure mode to provisioning. The acceptance screen's instruction is enough for v1.
- **Removing the candidate entirely on submit.** Constraint 4 in `docs/ideas/01`: the artefact should survive the application.
- **A platform-side "accept the GitHub invite" button.** There is no API for accepting an invitation on someone else's behalf, and pretending otherwise would be a lie in the UI.

---

## Verification

1. `bun run check` passes; `db:generate` emits two tables and two enums.
2. Issue a brief to a lead; confirm the candidate sees the invitation with the brief and the disclosure text, and that the Accept button is disabled until the disclosure is scrolled or acknowledged.
3. Accept as a candidate without a linked GitHub account; confirm the redirect to link, and that the assessment stays `invited`.
4. Accept with GitHub linked; confirm `accepted`, then a repository in the installation account, private, named deterministically, with the candidate invited at `push`, and the assessment at `in_progress` with `startedAt` set.
5. Replay the provisioning run from the Inngest dashboard; confirm no second repository.
6. Use a template brief; confirm the repository has the template's history and `baselineSha` is the head at provisioning time. Use a blank brief; confirm `README.md` holds the brief.
7. Accept the GitHub invitation; confirm the `member` delivery moves the repository row to `collaborator_accepted` and the candidate page stops prompting.
8. Push a commit, open a PR, submit; confirm `submitted`, the PR number recorded, and the collaborator permission now `pull` (check via GitHub UI). Push again; confirm it is refused.
9. Cancel an `in_progress` assessment; confirm the freeze runs and the candidate page shows cancelled without any workspace-side detail.
10. Drive an illegal transition (`submitted → in_progress`) through the service; confirm `AssessmentInvalidTransitionError` and no write.
11. Delete the candidate account; confirm the assessment and repository rows cascade and the GitHub repository is untouched.

---

## Open questions

- **Workspace members who are not the installation account owner.** On a personal-account installation, teammates cannot see the repository. Inviting them as read collaborators is one more step in provisioning and one more `member` webhook to handle; it needs their GitHub logins, which the platform has only if they linked GitHub as a candidate would.
- **A grace period on the deadline?** `dueAt` is hard in this design. A soft deadline that shows "overdue" but still accepts a submission is a one-line change in `submit-assessment.ts`.
- **Should the candidate be able to withdraw after accepting?** Currently no — decline is only from `invited`. Withdrawal is a new terminal state and is probably right.
- **Does the candidate see the rubric?** The brief prose yes, the criteria no, in this design. Showing them makes the assessment fairer and the scores easier to defend; hiding them is the default only because the company wrote them without expecting it.
