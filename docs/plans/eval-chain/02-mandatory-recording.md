# 02 — Mandatory screen recording for timed assessments

Part of [README](README.md). Independent of the chain; can land first.

**Decision (2026-10-01):**
- **Every timed code assessment is screen recorded.** The recording is how the chain sees what the candidate did around each incident ([06](06-targeted-recording-check.md)).
- **Take-homes stay unrecorded.** The chain judges take-homes on telemetry alone (see [Take-homes](#take-homes) below).

## Today

- **Optional, timed only.** `role_assessment.screen_recording_required` (`schema.ts:1394`, default `true`) is a wizard switch (`ScreenRecordingSwitch`, `assessment-timing-fields.tsx:76`) rendered only inside `TimedFields`.
- **Take-homes can't be recorded**, by check constraint: `assessment_screen_recording_timed_check`, `format = 'timed' OR screen_recording_required = false` (`schema.ts:1814-1816`). Unchanged.
- **Issue** sets `isRecorded = format === Timed && screenRecordingRequired` (`issue-assessment.ts:116-125`).
- **Disclosure:** own-harness is V8 when recorded and V7 when not (`resolve-environment-disclosure-version.ts`).
- **Consent:** the acceptance card requires recording consent when recorded (`assessment-acceptance.tsx:128-146`, `accept-assessment.ts:261-265`). The current version is V2, which names Gemini analysis.
- **Simulations** are always recorded, with their own consent. Unchanged.

## Change

### Settings and schema

- **Drop `role_assessment.screen_recording_required`.** Timed always records and take-home never does, so the format alone decides. Remove the field from:
  - `roleAssessmentSettingsSchema` (`schemas.ts:1610`) and everything built on it: `addRoleAssessmentSchema`, `saveRoleAssessmentSchema`, the copilot add and update tool inputs (`schemas.ts:5926, 5951, 6020, 6173`), and `build-action-tools.ts:254-256, 339-345, 364-366`;
  - `describe-role-assessment-changes.ts:56-60`;
  - `normalizeRoleAssessmentSettings` (`:29, 51`);
  - `ROLE_ASSESSMENT_DEFAULT_SETTINGS` (`constants/assessments.ts:210, 232`);
  - the `screenRecordingRequired → Timing` step mapping (`:184`).
- **Keep `assessment.screen_recording_required`** as the issue-time fact for each attempt. Old timed attempts issued with recording off must keep reading `false`. Issue sets it to `format === Timed`.
- **Keep the check constraint.** It still holds: take-homes are never recorded.
- **Disclosure:** V8 for timed and V7 for take-home. `resolveEnvironmentDisclosureVersion` branches on format instead of the setting.
- **Migration:** a generated column drop. No hand fix. The user runs `db:generate` and `db:migrate`.

### Wizard and copy

- **Timed:** `ScreenRecordingSwitch` becomes a static line: "Screen and audio are recorded while they work. Recordings are analysed by Google Gemini." The second sentence is `OBSERVED_WORKFLOW_PROVIDER_NOTE`, moved here by [01](01-eval-catalog-changes.md).
- **Take-home:** a static line: "Take-homes aren't recorded. How they work with the agent is judged from session telemetry."
- **Settings summary and review step** (`describe-assessment-settings.ts:39-42`, `assessment-review-step.tsx:124`): "Recorded ·" follows the format, not a setting.

### Timed assessments

Already recorded end to end:

- consent at accept;
- pre-flight before Start;
- a live take required to Start;
- the resume gate;
- interruption alerts.

Only the "optional" branch goes.

### Work done while nothing is recording (timed)

A timed candidate can still work off camera: by closing the tab mid-assessment, or during a gap. Agent activity reaches us through hooks whether or not a take is live, so it's visible.

- **Always:** count **unrecorded agent activity**, meaning hook events (`prompt_submitted`, agent edits) during the timed window whose `occurredAt` falls outside every take.
  - Store it with the existing coverage (`assessment_recording_coverage`) as `unrecordedPromptCount` and `unrecordedEditCount`.
  - The recruiter sees it on the Recording card: "6 prompts were sent while nothing was recording."
  - Incidents in those stretches are judged on telemetry alone ([06](06-targeted-recording-check.md)).
- **Decided (2026-10-01): block prompts while nothing is recording.**
  - The Claude Code hook route already answers in Claude Code's hook-output shape (`server/routes/harness.ts:146-195`). A `UserPromptSubmit` reply of `{ "decision": "block", "reason": "Recording stopped. Return to Telos to keep working." }` stops the prompt and shows the reason.
  - This needs a fast "is a take live" read: a Redis key set when a take starts and refreshed by segment uploads, with a 4-minute TTL. It must **fail open** on any error or timeout, because a hook blocks the candidate's turn.
  - **Applies to timed attempts only.** Take-home hooks never block.
  - **Why block:** the resume gate already expects the tab open, and blocking makes off-camera agent use impossible rather than merely flagged.
  - Verified on Claude Code 2.1.286: an http `UserPromptSubmit` hook's `decision: block` drops the prompt and shows the reason.
  - Only the committed settings file's http hooks can block. The one-liner's async curl hooks are never read, so their prompts are counted, not refused.

### Take-homes

- **Not recorded:** no consent step, no pre-flight, no takes. Nothing in this doc changes the take-home flow.
- **In the chain:** every incident's recording status is `unavailable` with the new reason `TakeHome` ([06](06-targeted-recording-check.md)). Gemini is never called.
- **Effect on the level** ([07](07-ai-collaboration-judge.md)):
  - **Catching mistakes and recovery** are judged mostly from telemetry, so they work as normal.
  - **Oversight** can only use telemetry signals, such as a passing verify command after a change, so it's more often "Not enough evidence". The report says why.

### Eligibility

- `AssessmentEvalSettleReason.NoRecording` stays for timed attempts issued with recording off before this change.
- `RecordingConsentPredatesAnalysis` stays for V1 consents.
- Neither can happen for new timed attempts.

## Done when

- A new timed code assessment is always recorded, and the wizard has no switch.
- A new take-home is never recorded, and the wizard says so.
- Agent prompts sent outside any take during a timed attempt are counted and shown. Committed-capture prompts are refused with the reason, and the route fails open when Redis is down.
- Old unrecorded timed attempts still render, with "not recorded".
