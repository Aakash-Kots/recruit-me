# 02 — Mandatory screen recording

Part of [README](README.md). Independent of the chain; can land first.

**Decision (2026-10-01):** every code assessment is screen recorded. The recording is how the chain sees what the candidate did around each incident ([06](06-targeted-recording-check.md)). With recording optional, the agentic eval would be strong for some candidates and guesswork for others.

## Today

- **Optional, and timed only.** `role_assessment.screen_recording_required` (`schema.ts:1394`, default `true`) is a wizard switch (`ScreenRecordingSwitch`, `assessment-timing-fields.tsx:76`) rendered only inside `TimedFields`.
- **Take-homes can't be recorded at all.**
  - A check constraint blocks it: `assessment_screen_recording_timed_check`, `format = 'timed' OR screen_recording_required = false` (`schema.ts:1814-1816`).
  - Take-homes skip the Start step: they go `accepted → in_progress` with no Start press. That's where the pre-flight and the live take begin today.
- **Issue** sets `isRecorded = format === Timed && screenRecordingRequired`, and drops `observed_workflow` when false (`issue-assessment.ts:116-125`).
- **Simulations** are always recorded, with their own consent. Unchanged.
- **Only own-harness is offered** (`ASSESSMENT_ENVIRONMENTS_AVAILABLE`). Its disclosure is V8 when recorded and V7 when not (`resolve-environment-disclosure-version.ts`).
- **Consent.** The acceptance card requires recording consent when recorded (`assessment-acceptance.tsx:128-146`, `accept-assessment.ts:261-265`). The current version is V2, which names Gemini analysis.
- **Retention:** 180 days by default (`ASSESSMENT_RECORDING_RETENTION_DAYS`). The chain finishes within hours, so nothing changes.

## Change

### Settings and schema

- **Drop `role_assessment.screen_recording_required`.** It's no longer a setting. Remove it from:
  - `roleAssessmentSettingsSchema` (`schemas.ts:1610`) and everything built on it: `addRoleAssessmentSchema`, `saveRoleAssessmentSchema`, the copilot add and update tool inputs (`schemas.ts:5926, 5951, 6020, 6173`), and `build-action-tools.ts:254-256, 339-345, 364-366`;
  - `describe-role-assessment-changes.ts:56-60`;
  - `normalizeRoleAssessmentSettings` (`:29, 51`);
  - `ROLE_ASSESSMENT_DEFAULT_SETTINGS` (`constants/assessments.ts:210, 232`);
  - the `screenRecordingRequired → Timing` step mapping (`:184`).
- **Keep `assessment.screen_recording_required`.** It's the issue-time fact for each attempt, and old unrecorded attempts must keep reading `false`. Issue sets it to `true` for every code assessment.
- **Drop the check constraint** `assessment_screen_recording_timed_check`.
- **Disclosure:** own-harness is always V8. `resolveEnvironmentDisclosureVersion` loses its recorded/unrecorded branch.
- **Migration:** a generated column drop plus a constraint drop. No hand fix is expected. The user runs `db:generate` and `db:migrate`.

### Wizard and copy

- **Remove `ScreenRecordingSwitch`.** The Timing chapter, for both formats, shows a static line instead: "Screen and audio are recorded while they work. Recordings are analysed by Google Gemini." The second sentence is `OBSERVED_WORKFLOW_PROVIDER_NOTE`, moved here by [01](01-eval-catalog-changes.md).
- **Settings summary and review step:** drop "screen + audio recorded" and "Recorded ·" (`describe-assessment-settings.ts:39-42`, `assessment-review-step.tsx:124`). They no longer tell assessments apart.

### Timed assessments

Already recorded end to end: consent at accept, pre-flight before Start, a live take required to Start, the resume gate, and interruption alerts. Only the "optional" branch goes.

### Take-homes: recorded sittings

This is the real work in this doc. A take-home runs over hours or days, in the candidate's own editor and agent. The recording runs in a browser tab on the assessment page, which must stay open while they work.

- **A sitting is one take.** The assessment page gets **Start working** and **Take a break** controls.
  - Start working runs the same `RecordingSetupScreen` pre-flight as timed Start, then begins a take.
  - Take a break, or closing the tab, ends the take.
  - Reopening the page shows the existing resume gate.
- **No clock.** Take-homes still have no timer. Sittings only bound the recording.
- **Consent at accept**, exactly as for timed. `begin-recording.ts:72` already requires consent; it no longer requires `format = timed`.
- **Caps.**
  - `ASSESSMENT_RECORDING_MAX_SEGMENTS_PER_STREAM = 600` (10 h per take) is fine for one sitting.
  - `ASSESSMENT_RECORDING_MAX_TAKES = 50` can be too few for a multi-day take-home that resumes often. Raise it for take-homes to 200, a new constant beside it.
- **Cost.** At 600 kbps that's ~270 MB per recorded hour; an 8-hour take-home is ~2.2 GB. Retention handles cleanup. Note the storage line in the PR.

### Work done while nothing is recording

Mandatory recording means nothing unless unrecorded work is visible. Agent activity reaches us through hooks whether or not a take is live, so we can tell.

- **Always:** count **unrecorded agent activity**, meaning hook events (`prompt_submitted`, agent edits) whose `occurredAt` falls outside every take. Store it with the existing coverage (`assessment_recording_coverage`) as `unrecordedPromptCount` and `unrecordedEditCount`.
  - The recruiter sees it on the Recording card: "6 prompts were sent while nothing was recording."
  - Incidents in unrecorded stretches are judged on telemetry alone ([06](06-targeted-recording-check.md)).
- **Open: block prompts while nothing is recording.**
  - The Claude Code hook route already answers in Claude Code's hook-output shape (`server/routes/harness.ts:146-195`). A `UserPromptSubmit` reply of `{ "decision": "block", "reason": "Start recording on Telos to keep working." }` stops the prompt and shows the reason.
  - This needs a fast "is a take live" read: a Redis key set by segment uploads with a ~2-minute TTL. It must **fail open** on any error or timeout, because a hook blocks the candidate's turn.
  - **Recommendation:** block. Flagging alone lets a candidate do the interesting part off camera. Blocking only stops the agent; hand edits still land through working-tree snapshots and are counted as unrecorded.
  - This needs verifying that `decision: block` on an http `UserPromptSubmit` hook behaves as documented in the Claude Code version our committed settings target.

### Eligibility

- `AssessmentEvalSettleReason.NoRecording` stays for attempts issued before this change.
- `RecordingConsentPredatesAnalysis` stays for V1 consents.
- Neither can happen for new attempts.

## Done when

- A new timed **and** a new take-home code assessment are both recorded, with no wizard switch.
- A take-home candidate can start and stop sittings, and each sitting is a take on the Recording sheet.
- Agent prompts sent outside any take are counted and shown. If blocking is approved, they're refused with the reason, and the route fails open when Redis is down.
- Old unrecorded attempts still render, with "not recorded".
