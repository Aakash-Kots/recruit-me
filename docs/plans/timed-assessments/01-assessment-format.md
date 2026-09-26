# 01 — Assessment format

## Goal

A brief states its **format**, either `take_home` (today's behaviour) or `timed`. The format is pinned onto each assessment at issue, like `environment` already is. Everything downstream (clock, candidate UI, reminders) branches on the pinned value, never on the brief's current value.

## What exists

- `assessment_brief` has `expectedHours` (a label only), `deadlineDays` (calendar days after accept), `environment` and `version` / `firstIssuedAt`.
- `issue-assessment.ts` copies `environment` onto `assessment` and pins `briefVersion`.
- `updateBriefSchema` in `src/lib/schemas.ts` validates brief edits. `brief-editor.tsx` renders `ENVIRONMENT_OPTIONS`.
- `issueAssessmentSchema` takes `invitationExpiresAt`, an optional absolute `dueAt`, and `timeZone`.

## Moving pieces

### Data

- New pgEnum `assessment_format` (`take_home`, `timed`) with a matching TS enum `AssessmentFormat` in `src/lib/enums/assessments.ts`.
- `assessment_brief.format`, defaulting to `take_home`, so no existing row needs a backfill.
- Timed-only brief fields:
  - `time_limit_minutes`: the working time once started.
  - `start_window_hours` (optional): how long after accepting the candidate has to press Start. If it is null, the invitation's `expiresAt` is the start-by limit.
  - The grace period stays a platform constant (`ASSESSMENT_DEADLINE_GRACE_MS` from 02b), not company config.
- Pin `format` and `time_limit_minutes` onto `assessment` at issue, so a later edit to the brief can't change a running clock.
- A CHECK constraint: `format = 'timed'` implies `time_limit_minutes IS NOT NULL`, on both the brief and the assessment.

### Field meaning by format

| Field | `take_home` | `timed` |
|---|---|---|
| `deadlineDays` | Calendar days from accept to `dueAt` | Unused. The editor hides it |
| `expectedHours` | Informational label | Derived from `time_limit_minutes`, so the editor hides it |
| `time_limit_minutes` | null | Required |
| Issue-time absolute `dueAt` | Allowed (today's override) | Not allowed. The issue form offers a "start by" date instead |

### Versioning

`format` and `time_limit_minutes` are brief fields, so `update-brief.ts` already bumps `version` for them after `firstIssuedAt`. Nothing new is needed except including them in the diff that decides whether a version bump is necessary.

### Environment compatibility

**Decided (2026-09-26):** format and environment are independent and need no pair validator. The timed MVP supports `local` and `own_harness`; the workbench environment is out of scope for timed in the MVP, with no code guard.

### Authoring UI

In `src/app/org/[orgSlug]/assessments/briefs/[briefId]/components/brief-editor.tsx`:

- A segmented control for format, placed above the environment selector.
- Timed shows a time-limit input with presets (60 / 90 / 120 / 180 min) plus an optional start window. Take-home keeps `deadlineDays` and `expectedHours`.
- `brief-preview.tsx` shows the candidate-facing framing: "90-minute timed assessment. Start within 3 days of accepting."
- The brief list (`brief-list.tsx`) shows a format badge.

### Issue form

`src/app/org/[orgSlug]/components/issue-assessment-form.tsx` branches on the brief's format. A timed brief shows "start by" (defaulting from `start_window_hours`) and hides the absolute `dueAt` override.

## Touch points

| Path | Change |
|---|---|
| `src/server/db/schema.ts` | enum, brief columns, assessment columns, CHECKs |
| `src/lib/enums/assessments.ts` | `AssessmentFormat` |
| `src/lib/schemas.ts` | `updateBriefSchema`, `issueAssessmentSchema` |
| `src/server/services/assessment-briefs/update-brief.ts` | validation, version-bump diff |
| `src/server/services/assessments/issue-assessment.ts` | pin format + time limit |
| `briefs/[briefId]/components/*`, `issue-assessment-form.tsx` | UI |

## Open questions

None blocking. Deferred (decided 2026-09-26):

- **Time extensions and a company-set grace period.** Deferred, but wanted eventually. Timed assessments can't be paused after Start, so extra time set in advance is the accommodation lever. When built, it belongs on the assessment row (`extra_minutes`), not the brief, and is added into `dueAt` at Start. Until then the only grace is the platform's fixed `ASSESSMENT_DEADLINE_GRACE_MS`.
