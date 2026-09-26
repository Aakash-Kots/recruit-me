# T1 — Timed format on briefs and assessments

**PR title:** `feat(assessments): timed format on briefs and assessments`

Part of the MVP split in [07](../07-mvp-pr-split.md). Implements [01 — Assessment format](../01-assessment-format.md), narrowed for the MVP.

## Context

A brief gains a **format**: `take_home` (today's behaviour, and the default for every existing row) or `timed`. A timed brief has a working time limit and an optional start window. Issuing pins format, time limit and start window onto the assessment, the same way `environment` is pinned today. Accepting a timed assessment stamps a **start-by** instant instead of a due date.

This PR ships:
- the schema: a new enum, 7 columns and CHECKs;
- the authoring UI (editor, preview, list badge);
- the issue-form branch;
- the acceptance copy;
- the accept-time `start_by` stamp.

**It does not let a timed assessment be issued.** In this PR, `issueAssessment` refuses a timed brief with a typed error, and T2 deletes that guard (see "Before T2 merges"). The `ready` status, the candidate's Start, pull-then-push GitHub access and every clock-running behaviour belong to [T2](t2-ready-and-start.md). Deadline jobs and auto-collect belong to T3.

## Depends on

- Nothing unmerged. Built on `main` as of 3f09b16.
- **R1 edits the same three files:** `schema.ts`, `src/lib/schemas.ts` and `issue-assessment.ts`. Per 07's working rules:
  - rebase onto `main` before the user runs `db:generate`;
  - never generate on two branches at once.

## Reconciliation with what shipped (read before coding)

**Brief versioning has no field diff.** 01 and 07 say "include format in the version-bump decision". In `update-brief.ts` the rule is `nextVersion = locked.firstIssuedAt === null ? locked.version : locked.version + 1`, so any save after the first issue bumps the version. The new fields need nothing extra. `copyCriteriaForward` carries on unchanged.

**`assessment_open_due_at_check` must be rewritten, not just relaxed.** The CHECK in `schema.ts` (from migration `0032_panoramic_marvel_apes.sql`) is currently:

```sql
status not in ('accepted', 'in_progress') or due_at is not null
```

T2 adds the `ready` enum value with `ALTER TYPE ... ADD VALUE`. drizzle-orm's Postgres migrator runs **every pending migration in one transaction**, and Postgres refuses to use an enum value added in the same transaction ("unsafe use of new enum value"). So no CHECK or index predicate may ever name `'ready'` in the migration that adds it, or in any migration applied in the same `db:migrate` run.

T1 therefore writes the CHECK so it never names `ready`, and it already admits a `ready` row with a null `due_at`:

```sql
(status <> 'in_progress' or due_at is not null)
and (status <> 'accepted' or format = 'timed' or due_at is not null)
```

- It is strictly weaker than today's CHECK for every existing row, all of which are `take_home`, so validation cannot fail.
- `in_progress` stays strict for both formats. T2's Start writes `due_at` in the same update that moves a row to `in_progress`.
- **T2 needs no CHECK change.** 07's first draft said otherwise; it now agrees.

**Accept reads the live brief, not the pinned one.** `accept-assessment.ts` calls `findBriefForOrganization` and takes `deadlineDays` from the brief's *current* row. The timed branch must not repeat that: it reads `format`, `start_window_hours` and `time_limit_minutes` from the `assessment` row pinned at issue. Take-home keeps today's read; fixing it is out of scope.

**`transitionAssessment` can already write `dueAt` atomically**, via `TransitionAssessmentInput.dueAt`. It gains one optional field, `startBy?: Date`, so accept stamps `start_by` in the same guarded update as `acceptedAt`.

**`issueAssessmentSchema` needs no change.** Format is pinned server-side from the locked brief. The schema cannot know the brief's format, so the "timed refuses a `dueAt`" rule lives in the service, not a refinement.

**Copilot is a second issue path.** 07 does not list it. `CopilotActionKind.IssueAssessment` is:
- proposed in `build-action-tools.ts` (it checks `dueInDays` against the invitation expiry and looks for an open assessment);
- executed in `decide-copilot-action.ts`, which calls `issueAssessment`.

The service guard covers execution. The proposal should refuse early too, so the recruiter never sees a confirm card that is bound to fail.

**Enum conversion follows the existing pattern.** `toAssessmentEnvironment(value: string)` reads a pgEnum string back as the TS enum with a default. T1 adds `toAssessmentFormat`, defaulting to `TakeHome`, in `src/lib/helpers/assessments/to-assessment-format.ts`.

## Schema

New pgEnum and TS enum, with identical values, in the same change:

| Where | Declaration |
|---|---|
| `src/server/db/schema.ts` | `assessmentFormatEnum = pgEnum("assessment_format", ["take_home", "timed"])` |
| `src/lib/enums/assessments.ts` | `enum AssessmentFormat { TakeHome = "take_home", Timed = "timed" }` |

`assessment_brief` gains:
- `format`: `assessmentFormatEnum("format").notNull().default("take_home")`;
- `time_limit_minutes`: int, null;
- `start_window_hours`: int, null.

`assessment` gains:
- `format` (same default as the brief);
- `time_limit_minutes`;
- `start_window_hours`;
- `start_by`: `timestamp("start_by")`, null, matching the other `assessment` timestamps, which carry no time zone.

CHECKs. `'timed'` belongs to an enum type created in the same migration, which Postgres allows.

| Name | Table | Predicate |
|---|---|---|
| `assessment_brief_timed_time_limit_check` | `assessment_brief` | `format <> 'timed' or time_limit_minutes is not null` |
| `assessment_timed_time_limit_check` | `assessment` | `format <> 'timed' or time_limit_minutes is not null` |
| `assessment_timed_start_by_check` | `assessment` | `format <> 'timed' or accepted_at is null or start_by is not null` |
| `assessment_open_due_at_check` (rewritten) | `assessment` | as above, never naming `ready` |

- The start-by CHECK does not depend on status, so T2 and T3 never need to touch it.
- The `assessment_brief` table has no `(table) => [...]` block today. Add one for its CHECK.

Every new column is null or defaulted, so existing rows need no backfill.

## Brief fields by format

| Field | `take_home` | `timed` |
|---|---|---|
| `time_limit_minutes` | Written as null | Required, 30–240 |
| `start_window_hours` | Written as null | Optional, 1–168. Null means the invitation expiry is the limit |
| `expected_hours` | Author-set, as today | Derived in the service: `ceil(time_limit_minutes / 60)`. Stays NOT NULL, so lists and copilot keep a number |
| `deadline_days` | As today | Kept unchanged and hidden. Never read for a timed assessment |

`update-brief.ts` does the nulling and the derivation, so the stored row is consistent whatever the client sends.

## Start-by rule

A pure helper, `src/lib/helpers/assessments/resolve-start-by.ts`, exports `resolveStartBy(input: ResolveStartByInput): Date`. Its input type lives in `src/lib/types/assessments.ts`:

```ts
type ResolveStartByInput = {
  acceptedAt: Date;
  startWindowHours: number | null;
  invitationExpiresAt: Date | null;
  timeZone: string;
};
```

The rule:
1. **Base.** `acceptedAt + startWindowHours` when the brief pinned a window. Otherwise `invitationExpiresAt`. When there is no invitation row (unreachable for a timed assessment, since issue always inserts one), fall through to the floor.
2. **Floor.** Take `max(base, acceptedAt + ASSESSMENT_MIN_START_WINDOW_MS)`. Provisioning and the GitHub invite take real time, and a candidate who accepts ten minutes before the invitation expires must still be able to start.
3. **Round.** Apply `roundUpToZonedHour({ instant, timeZone })` in the invitation's zone, the same rounding `resolveAcceptedDueAt` and `resolveInvitationDeadlines` use. The result is always a whole hour on the sender's wall clock.

There is no per-issue override in the MVP. The issue form only previews the rule.

## Services

**`update-brief.ts`**
- Its `UpdateBriefServiceInput` gains `format`, `timeLimitMinutes: number | null` and `startWindowHours: number | null`.
- The `.set({...})` writes them, applying the nulling and `expectedHours` derivation from the table above.
- `toAssessmentBriefSummary` in `assessment-briefs/helpers.ts` maps the three fields, using `toAssessmentFormat`.
- `AssessmentBriefSummary` gains `format`, `timeLimitMinutes` and `startWindowHours`.

**`updateBriefSchema`** gains:
- `format: z.enum(AssessmentFormat)`;
- `timeLimitMinutes: z.int().min(ASSESSMENT_TIMED_MIN_TIME_LIMIT_MINUTES).max(ASSESSMENT_TIMED_MAX_TIME_LIMIT_MINUTES).nullable()`;
- `startWindowHours: z.int().min(ASSESSMENT_MIN_START_WINDOW_HOURS).max(ASSESSMENT_MAX_START_WINDOW_HOURS).nullable()`;
- a `.superRefine` that adds an issue at path `["timeLimitMinutes"]`, message "Choose a time limit", when `format` is timed and the limit is null. This follows the existing `superRefine` pattern in `schemas.ts`.

`saveWorkspaceBrief` in `src/app/org/[orgSlug]/actions.ts` passes the three fields through.

**`issue-assessment.ts`**, inside the transaction, after `lockBriefForOrganization` and the Active check:
1. Read the format with `toAssessmentFormat(brief.format)`.
2. If it is timed and `deadlines.dueAt !== null`, throw `AssessmentTimedDueAtNotAllowedError`.
3. If it is timed, throw `AssessmentTimedFormatUnavailableError`. This is **T1 only**; T2 deletes it.
4. Insert `format`, `timeLimitMinutes` and `startWindowHours` from the locked brief alongside `environment` and `briefVersion`.

**`accept-assessment.ts`** branches on `toAssessmentFormat(locked.format)`.
- **Take-home:** unchanged.
- **Timed:**
  - skip `findBriefForOrganization`, `resolveAcceptedDueAt` and the `DeadlinePassed` guard;
  - compute `startBy = resolveStartBy({ acceptedAt: requestedAt, startWindowHours: locked.startWindowHours, invitationExpiresAt: invitation?.expiresAt ?? null, timeZone: invitation?.timeZone ?? ASSESSMENT_LEGACY_TIME_ZONE })`;
  - call `transitionAssessment({ to: Accepted, expectedFrom: Invited, dueAt: null, startBy, disclosureVersion, milestoneAt: requestedAt, database: transaction })`.

  The provision send after commit is unchanged.

**`transition-assessment.ts`** gains `startBy?: Date` on its input. It is written only when defined, like `submissionHeadSha`.

**Copilot**
- `build-action-tools.ts`, IssueAssessment proposal:
  - when `brief.format` is timed and `input.dueInDays !== null`, throw `AssessmentTimedDueAtNotAllowedError`;
  - otherwise, when the brief is timed, throw `AssessmentTimedFormatUnavailableError` (T1 only).
- `build-workspace-tools.ts`: ListBriefs and GetBrief return `format` and `timeLimitMinutes`. `CopilotBriefRow` and `CopilotBriefDetail` in `src/lib/types/copilot.ts` gain both fields. Both tool descriptions gain "format (take-home or timed)".

**Candidate detail.** `loadCandidateAssessment` returns `format`, `timeLimitMinutes`, `startWindowHours` and `startBy` from the `assessment` row. `AssessmentCandidateDetail` gains all four. The acceptance card reads them; T2's start screen reads `startBy`.

## Errors

In `src/lib/errors/assessments.ts`:

| Class | Code | Default message | Lifetime |
|---|---|---|---|
| `AssessmentTimedDueAtNotAllowedError` | `ASSESSMENT_TIMED_DUE_AT_NOT_ALLOWED` | "A timed assessment has no due date: its clock starts when the candidate presses Start" | Permanent |
| `AssessmentTimedFormatUnavailableError` | `ASSESSMENT_TIMED_FORMAT_UNAVAILABLE` | "Timed assessments can't be issued yet" | T1 only; T2 deletes it |

## Before T2 merges

**Decision: timed briefs can be authored, previewed and activated in T1, but not issued.** `issueAssessment` and the copilot proposal refuse them with `AssessmentTimedFormatUnavailableError`.

07 claims that without T2 a timed assessment "provisions and goes to `in_progress` like a take-home with no due date". **That is wrong against the schema.**
- `executeMarkAssessmentInProgressActivity` moves `accepted → in_progress` with no `dueAt`.
- The CHECK (old or rewritten) requires `due_at` for `in_progress`.
- So the `mark-in-progress` step would fail the CHECK on every retry. `onFailure` would then record a `provisioningError`, leaving the candidate stuck on "Setting up your repository".

07's other option, hiding the format control, leaves the editor, preview, list badge and issue-form branch unshippable and unreviewable. A single refusal at the one service every issue path goes through keeps `main` safe, lets the whole authoring surface be reviewed and tested by hand, and T2 removes it in a one-line diff.

## UI and copy

The format and time labels live in `src/lib/constants/assessments.ts`:

- `ASSESSMENT_FORMAT_LABELS: Record<AssessmentFormat, string>`: `take_home` → "Take-home", `timed` → "Timed".
- A pure `src/lib/helpers/assessments/describe-timed-format.ts` exports `describeTimedFormat(input: DescribeTimedFormatInput): string`. Its input is `{ timeLimitMinutes: number; startWindowHours: number | null }`, and one helper phrases the rule everywhere:
  - window set: "90-minute timed assessment. Start within 3 days of accepting."
    - Hours divisible by 24 read as days; otherwise "Start within 6 hours of accepting."
  - no window: "90-minute timed assessment. Start before your invitation expires."

**`brief-editor.tsx`**
- A new `FormatField` sub-component: a shadcn `ToggleGroup` segmented control above `EnvironmentField`, with each option `cursor-pointer`. Help text:
  - Take-home: "Candidates work over several days and submit when they're done."
  - Timed: "The clock starts when the candidate presses Start and can't be paused. Their last pushed commit is collected when time runs out."
- When timed, a new `TimeLimitField` shows:
  - preset buttons from `ASSESSMENT_TIMED_TIME_LIMIT_PRESETS` (60 / 90 / 120 / 180);
  - a minutes input (30–240), defaulting to `ASSESSMENT_TIMED_DEFAULT_TIME_LIMIT_MINUTES`;
  - "Start window (hours, optional)", with help text: "How long they have to press Start after accepting. Leave empty to use the invitation's expiry. Never less than an hour."
- The expected-hours and "Days to submit" inputs render only for take-home.
- `BriefEditorDraft` gains `format`, `timeLimitMinutes: string` and `startWindowHours: string`. `hasUnsavedBriefChanges` compares all three.

**`brief-preview.tsx`**
- Timed: the line `~{expectedHours} hours of work · {deadlineDays} days to submit` becomes `describeTimedFormat(...)`.
- Take-home: unchanged.

**`brief-list.tsx`**
- `BriefRow` shows a "Timed" `Badge` next to the title for timed briefs.
- `describeBriefMeta` swaps its first two entries for timed:
  - "90 min timed";
  - "start within 3 days", or "start before invite expires".

**`issue-assessment-form.tsx`**, when the selected brief is timed:
- "Due date (optional)" and `DeadlinePreview` are hidden, and `dueAt` is sent as null.
- A `StartByPreview` sub-component instead reads: "Timed · 90 minutes. There's no due date: the clock starts when they press Start. If they accepted now, they'd have until {date} to start."
  - The date comes from `resolveStartBy` with `acceptedAt: now`, the chosen invitation expiry and `useLocalTimeZone()`.

**`assessment-acceptance.tsx`**
- Timed: `describeTimedFormat(...)` replaces "~N hours of work · N days to submit".
- Then one sentence: "The clock starts when you press Start, not when you accept. You'll get read access to the repository first so you can look around."
- Take-home: unchanged.

## Constants

In `src/lib/constants/assessments.ts`:

| Constant | Value |
|---|---|
| `ASSESSMENT_TIMED_MIN_TIME_LIMIT_MINUTES` | 30 |
| `ASSESSMENT_TIMED_MAX_TIME_LIMIT_MINUTES` | 240 |
| `ASSESSMENT_TIMED_DEFAULT_TIME_LIMIT_MINUTES` | 90 |
| `ASSESSMENT_TIMED_TIME_LIMIT_PRESETS` | `[60, 90, 120, 180]` |
| `ASSESSMENT_MIN_START_WINDOW_HOURS` | 1 |
| `ASSESSMENT_MAX_START_WINDOW_HOURS` | 168 |
| `ASSESSMENT_MIN_START_WINDOW_MS` | 60 × 60 × 1000 (07's name) |
| `ASSESSMENT_FORMAT_LABELS` | above |

## Files added / changed

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | `assessmentFormatEnum`; 3 brief columns, 4 assessment columns; 3 CHECKs; rewrite `assessment_open_due_at_check` |
| `src/lib/enums/assessments.ts` | `AssessmentFormat` |
| `src/lib/constants/assessments.ts` | constants above |
| `src/lib/errors/assessments.ts` | two errors |
| `src/lib/schemas.ts` | `updateBriefSchema` fields + `superRefine` |
| `src/lib/types/assessments.ts` | `ResolveStartByInput`, `DescribeTimedFormatInput`; fields on `AssessmentBriefSummary`, `AssessmentCandidateDetail`, `BriefEditorDraft` |
| `src/lib/types/copilot.ts` | `format`, `timeLimitMinutes` on `CopilotBriefRow` / `CopilotBriefDetail` |
| new `src/lib/helpers/assessments/resolve-start-by.ts` | start-by rule |
| new `src/lib/helpers/assessments/to-assessment-format.ts` | pgEnum string → enum |
| new `src/lib/helpers/assessments/describe-timed-format.ts` | shared copy |
| `src/lib/helpers/assessments/describe-brief-meta.ts`, `has-unsaved-brief-changes.ts` | timed branches |
| `src/server/services/assessment-briefs/update-brief.ts`, `helpers.ts` | persist + map |
| `src/server/services/assessments/issue-assessment.ts` | pin, due-at refusal, T1 guard |
| `src/server/services/assessments/accept-assessment.ts` | timed branch |
| `src/server/services/assessments/transition-assessment.ts` | `startBy` input |
| `src/server/services/assessments/load-assessment.ts` | candidate detail fields |
| `src/server/services/copilot/build-action-tools.ts`, `build-workspace-tools.ts` | early refusal; brief fields |
| `src/app/org/[orgSlug]/actions.ts` | `saveWorkspaceBrief` passes fields |
| `src/app/org/[orgSlug]/assessments/briefs/[briefId]/components/brief-editor.tsx`, `brief-preview.tsx` | format UI |
| `src/app/org/[orgSlug]/assessments/components/brief-list.tsx` | badge |
| `src/app/org/[orgSlug]/components/issue-assessment-form.tsx` | timed branch |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-acceptance.tsx` | timed copy |

## Verification

**Unit tests** (`tests/unit/assessments/`):
- new `resolve-start-by.test.ts`:
  - window set;
  - no window, so the invitation expiry is used;
  - the 1-hour floor when accepting just before expiry;
  - the floor when there is no invitation;
  - zoned rounding across a DST change.
- `assessment-brief-schemas.test.ts`:
  - timed with no limit is rejected at `timeLimitMinutes`;
  - limit bounds 29 / 30 / 240 / 241;
  - window bounds;
  - take-home with null limit passes.
- new `describe-timed-format.test.ts`: days vs hours, and no window.
- new `to-assessment-format.test.ts`: known values, and the default for an unknown value.
- `describe-brief-meta.test.ts` and `has-unsaved-brief-changes.test.ts`: timed cases.
- new `accept-assessment.test.ts`, mocked in the style of `submit-assessment.test.ts`:
  - timed calls `transitionAssessment` with `dueAt: null` and a `startBy`, and never reads the brief;
  - take-home arguments are unchanged.

**`bun run check`** must pass: lint, tests, build, typecheck.

**Migration owed.** The user runs `bun run db:generate`, then `bun run db:migrate`. Agents never run db commands or hand-write migrations. Before generating, the user should confirm that the generated SQL:
- creates `assessment_format` before the columns that use it;
- drops and re-adds `assessment_open_due_at_check` with the predicate above.

**By hand, on the user's stack:**
1. Create a brief, and switch the format to Timed. The expected-hours and days inputs disappear; presets fill the minutes; the preview reads "90-minute timed assessment. Start within 3 days of accepting."
2. Save and activate. The brief list shows the Timed badge and "90 min timed · start within 3 days".
3. Edit a take-home brief that has already been issued and save it. The version still bumps as before.
4. Open Issue for a lead and pick the timed brief. "Due date" is hidden and the start-by preview shows a whole-hour date. Submitting shows "Timed assessments can't be issued yet".
5. Ask the copilot to issue the timed brief. The proposal is refused with the same message and no confirm card appears.
6. Issue, accept and submit a take-home assessment end to end. Nothing has changed.

## Open questions

- **Accept reads `deadlineDays` from the live brief** for take-homes (see Reconciliation). Pin `deadline_days` too, in a later PR?
- **Should the start-by preview live in the issue form at all** once T2 lands, or move to the lead page's assessment card as "Start by" after acceptance? T2 adds the latter; the preview stays as an expectation-setter.
