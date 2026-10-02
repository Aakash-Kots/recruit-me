# PR 2 — Mandatory recording for timed

Part of [README](README.md). The build plan for PR 2 in [pr-plan.md](pr-plan.md#pr-2--mandatory-recording-for-timed), checked against `main` after PR 1 (`709aa3c`). The design is [02](02-mandatory-recording.md). This doc names the files and calls out where 02 no longer matches the code.

`feat(assessments): always record timed assessments`

## Corrections to 02

Read these before building. 02 was written before PR 1, and two of its pointers are wrong.

1. **The disclosure helper doesn't change.**
   - `resolveEnvironmentDisclosureVersion` (`src/lib/helpers/assessments/resolve-environment-disclosure-version.ts`) already takes the **attempt's** pinned `assessment.screen_recording_required`, never the role setting. Both callers pass the attempt row: `accept-assessment.ts:179` and `load-assessment.ts:96`.
   - Once issue pins `format === Timed`, the version follows the format for every new attempt with no change to the helper.
   - Branching on format instead would hand V8 ("you are recorded") to a legacy timed attempt issued unrecorded and accepted after this ships. Leave the helper alone.
2. **"Recorded ·" in the review step is the follow-up, not the screen.**
   - `assessment-review-step.tsx:120` prefixes the follow-up step's summary, because the follow-up interview is recorded. It stays.
   - The screen-recording line is `"screen + audio recorded"` in `describeAssessmentSettings` (`describe-assessment-settings.ts:39-42`). That's the one that changes.
3. **The provider note moved in PR 1.**
   - `OBSERVED_WORKFLOW_PROVIDER_NOTE` is now `RECORDING_ANALYSIS_PROVIDER_NOTE` (`src/lib/constants/assessment-evals.ts:453`).
   - It renders under the AI-collaboration eval switch in `assessment-eval-fields.tsx:56-63`, gated on the role setting.
   - It moves to the timed static line, and the eval-fields copy and its `isRecorded` go.

## Scope

### 1. Drop `role_assessment.screen_recording_required`

**Schema** (`src/server/db/schema.ts`):

- Delete the `role_assessment` column (`:1381-1385`) and its comment.
- Keep `assessment.screen_recording_required` (`:1737-1741`). Reword its comment: since this PR every timed code attempt pins `true`, take-homes pin `false`, and earlier timed attempts keep whatever they were issued with.
- Keep `assessment_screen_recording_timed_check` (`:1803-1806`).

**Settings type and schemas** (`src/lib/schemas.ts`). Every `z.object` here strips unknown keys, so copilot proposals stored with the field still parse.

- `roleAssessmentSettingsSchema` (`:1607`): remove the field.
- `addRoleAssessmentInputSchema`: remove the field (`:5897-5902`) and its superRefine branch (`:5920-5929`).
- `updateRoleAssessmentInputSchema`: remove the field (`:5991-5996`).
- Copilot `format` field, in both tools: extend `.describe()` to say timed assessments are always screen recorded and take-homes never are, so the copilot can answer "is this recorded?" without a field.

**Everything built on the setting.** Remove the field, or the branch that reads it:

| File | Change |
|---|---|
| `src/lib/types/assessments.ts:1084` | `RoleAssessmentSettingsDraft.screenRecordingRequired` |
| `src/lib/helpers/assessments/to-role-assessment-settings.ts:24` | draft → settings |
| `src/lib/helpers/assessments/to-role-assessment-settings-draft.ts:22` | settings → draft |
| `src/lib/helpers/assessments/normalize-role-assessment-settings.ts:29, 51` | both resets, and the "resets recording to its default" clause in the comment |
| `src/lib/constants/assessments.ts:184` | the `Timing` step mapping (the `Record<keyof RoleAssessmentSettings, …>` type forces this) |
| `src/lib/constants/assessments.ts:210, 232` | both default-settings objects |
| `src/lib/helpers/copilot/describe-role-assessment-changes.ts:56-60` | the recording on/off line. "make it timed" already implies recording |
| `src/server/services/copilot/build-action-tools.ts:153, 254-256, 339-345, 364-366` | the request pick, the add default, the take-home refusal, the update merge |
| `src/server/services/roles/helpers.ts:255` | the row → settings mapping |

**Issue** (`src/server/services/assessments/issue-assessment.ts:116-119`): `screenRecordingRequired: format === AssessmentFormat.Timed`. The simulation branch (`:145`, always `true`) is unchanged.

**Settings summary** (`describe-assessment-settings.ts:39-42`): show `"screen + audio recorded"` when `settings.kind === AssessmentKind.Code && settings.format === AssessmentFormat.Timed`.

- The kind check matters: a simulation is `Timed`, and today it shows no recording line, because normalisation forces its setting to `false`.

**Stays as is:** the timed demo fixture (`build-timed-assessment-demo-fixture.ts:247-250`), which models attempts and keeps its `isRecorded` scenarios. So does every reader of the **attempt** column:

- start;
- accept;
- begin-recording;
- collect;
- load;
- `readRecordingEvalStamp`.

### 2. Wizard copy

`src/app/org/[orgSlug]/components/assessment-timing-fields.tsx`:

- **Timed:** replace `ScreenRecordingSwitch` (`:75-99`) with a static note, `RecordingNote`:
  - "Screen and audio are recorded while they work."
  - Then `RECORDING_ANALYSIS_PROVIDER_NOTE`.
  - Use the same bordered row, with no `Label`/`Switch`. Drop the `useId`, `Label` and `Switch` imports if nothing else needs them.
- **Take-home:** `TakeHomeFields` gets the same note shape: "Take-homes aren't recorded. How they work with the agent is judged from session telemetry."
- **Simulation:** unchanged. Its comment already explains why it has no switch.

`src/app/org/[orgSlug]/components/assessment-eval-fields.tsx`: delete `isRecorded` and the provider-note paragraph (`:33-34`, `:59-63`), and the constant's import.

### 3. Unrecorded agent activity

**Schema:** two columns on `assessment_recording_coverage` (`schema.ts:2776`):

```ts
// Candidate prompts and landed agent edits inside the clock window but outside
// every recorded stretch; null on a stamp written before they were counted.
unrecordedPromptCount: integer("unrecorded_prompt_count"),
unrecordedEditCount: integer("unrecorded_edit_count"),
```

They're nullable, with no default. Stamps from before this PR read `null` and show no line. That's better than a false "0".

**Pure helper.** Add `src/lib/helpers/assessment-recordings/count-unrecorded-agent-activity.ts`:

- Input: the stamped `gaps`, plus `promptTimes: Date[]` and `editTimes: Date[]`.
- Output: `{ promptCount, editCount }`, the instants inside any gap.
- Gaps are treated as half-open `[startedAt, endedAt)`, so an instant on the boundary between two gaps is counted once. Say so in the helper's comment.
- Name the input and output types in `src/lib/types/assessment-recordings.ts`.

**Counting at finalize.** In `finalizeAssessmentRecording` (`src/server/services/assessment-recordings/finalize-assessment-recording.ts`), once `gaps` and `clockWindow` exist (`:162-180`), load two lists:

- **Prompts:** `occurredAt` of `assessment_session_event` rows with `kind = prompt_submitted` inside the clock window. Use the existing `(assessment_id, kind, occurred_at)` index.
- **Edits:** `resolvedAt` of `assessment_code_edit` rows with:
  - `origin` in `agent_tool` or `agent_shell`;
  - `status` in `applied` or `modified`;
  - `resolvedAt` inside the clock window.

Count them with the helper, and add both counts to `stamp`, so the upsert also rewrites them on a re-finalize.

- **Why finalize:** the clock window and the gaps are final there. It's also where PR 4 reads the counts from (`awaitRecordingEvalStamp`, then `inUnrecordedStretch` in [06](06-targeted-recording-check.md#unrecorded-agent-activity)).
- **Known edge:** finalize runs at collection + 10 min (`ASSESSMENT_RECORDING_UPLOAD_GRACE_MS`), but telemetry is accepted until + 15 min (`WORKBENCH_TELEMETRY_LATE_GRACE_MS`).
  - Claude Code's http hooks fire live, so only a retried delivery could land in that gap.
  - Accept the gap rather than delay the stamp. Say so in a comment.

**Read path:**

- `RecordingCoverageStamp` (`src/lib/types/assessment-recordings.ts:153`) gains `unrecordedActivity: UnrecordedAgentActivity | null`, mapped wherever the stamp row becomes the view type.
- `describeRecordingCoverage` puts it on the `Content` variant of `RecordingCoverageReading`, as `null` until the stamp exists.

**Card** (`assessment-recording-section.tsx`): when either count is above zero, add a muted line under the coverage strip.

- Both counts: "6 prompts and 3 agent edits happened while nothing was recording."
- Prompts only: "6 prompts were sent while nothing was recording."
- Edits only: "3 agent edits landed while nothing was recording."
- Build the line with `pluralize`, in a small exported helper beside `describeRecordingCoverage` so it can be unit tested.
- The pill doesn't change. PR 5 places the counts next to the level.

### 4. Prompt blocking

Approved 2026-10-01 (02's decision).

1. **Verified** on Claude Code 2.1.286: an http `UserPromptSubmit` hook that replies `{ "decision": "block", "reason": "…" }` drops the prompt and shows the reason.
2. **A "take is live" flag** in Redis, `recording-live:<assessmentId>`, in `src/server/cache/work-session-recording-live.ts`. The key prefix, TTL and read timeout live in `src/lib/constants/assessment-recordings.ts`.
   - **TTL: 4 min**, twice a segment plus its slack. Chrome can hold a rotation up to a minute, and an upload can be slow, so twice a bare segment would block a candidate who is recording.
   - **Set** in `begin-recording.ts` when a work-session take starts. The first segment confirms ≥ 60 s after Start, so setting it only on confirm would block every prompt before then.
   - **Refreshed** in `confirm-segment.ts` on every uploaded screen segment of a work-session take.
   - **Deleted** in `end-recording.ts`, so a deliberate stop blocks at once. Only an end that actually closed the take clears it, so a late stop never clears a newer take's flag.
   - Redis errors on set or delete are logged and swallowed. They never fail an upload.
3. **The hook route** (`server/routes/harness.ts`, `/hooks/claude-code`). `shouldGateUnrecordedPrompt` (`src/lib/helpers/harness/should-gate-unrecorded-prompt.ts`) applies the check only when all of these hold:
   - the event is `UserPromptSubmit`;
   - the token is the committed settings file's repo token. The one-liner's push-token hooks may be async curl commands whose reply is never read, so blocking them would only lose the prompt from telemetry;
   - the attempt is recorded and `in_progress`.

   If the flag is absent, the route replies `{ decision: "block", reason: "Recording stopped. Return to Telos to keep working." }` and doesn't ingest the prompt: it never reached the agent.
   - `authenticateHarness` now returns the attempt's `isScreenRecorded` and `status`.
   - **Fail open:** the Redis read is capped at 250 ms. A timeout or an error reads as live.
   - Take-home hooks never reach the check.
4. **Tests:** the gate helper (recorded, push token, unrecorded, submitted, other hook), and the flag with Redis mocked (set, missing, error, timeout, swallowed write errors).

## Migration

Generated, no hand fix:

- `ALTER TABLE role_assessment DROP COLUMN screen_recording_required`;
- two nullable `integer` columns on `assessment_recording_coverage`.

The agent edits `schema.ts` only. You run `db:generate` then `db:migrate`.

**Behaviour change for existing roles.** A timed role assessment saved with recording **off** records every attempt issued after this merges. Attempts already issued keep their pinned value. Put this in the PR description.

## Tests

**Update** (drop the field from fixtures, rewrite the cases that read it):

- `tests/unit/assessments/issue-assessment.test.ts:244-273`: a timed attempt now always pins `true`, and a take-home `false`, whatever the role row held.
- `tests/unit/copilot/build-action-tools.test.ts:1280-1307, 1582-1601`: delete the recording on/off cases and the take-home refusal. The fixtures at `:222, 280, 301` lose the field.
- `tests/unit/copilot/describe-role-assessment-changes.test.ts:84-102`: delete the recording-line cases.
- `tests/unit/assessments/normalize-role-assessment-settings.test.ts:18-31`.
- `tests/unit/assessments/describe-assessment-settings.test.ts:88`:
  - timed code shows the recording line;
  - take-home doesn't;
  - simulation doesn't.
- Fixtures in `decide-copilot-action.test.ts:272` and `build-workspace-tools.test.ts:265`.
- `resolve-environment-disclosure-version.test.ts` stays as is (correction 1).

**Add:**

- `count-unrecorded-agent-activity.test.ts`:
  - no gaps;
  - an instant on a gap's start edge (counted) and on its end edge (not counted);
  - several gaps.
- `finalize-assessment-recording.test.ts`: the stamp carries both counts, and a re-finalize overwrites them.
- `describe-recording-coverage.test.ts`: `null` before the stamp, and the counts after it.
- The card-line helper: both counts, one of each, and both zero (no line).

## Done when

02's "Done when", which here means:

- `rg screenRecordingRequired src/lib/schemas.ts src/lib/constants src/server/services/copilot` returns nothing.
- The wizard has no recording switch. Timed shows the recorded note with the Gemini line; take-home shows the unrecorded note.
- A new timed code attempt pins `screen_recording_required = true` and accepts under V8 own-harness. A new take-home pins `false` and accepts under V7.
- A legacy timed attempt with `false` still renders "Not recorded" and settles evals with `NoRecording`.
- On a dev timed attempt with a deliberate gap (stop sharing, send prompts, resume), the finalized stamp counts them and the Recording card shows the line.
- A committed-capture prompt sent during a gap is refused with the reason, and with Redis stopped, prompts go through.
- `bun run check` passes.

## Out of scope

- Any eval change: the counts are stored and shown, and nothing grades on them until PR 4.
- Candidate-facing copy: V8 and consent V2 already say the attempt is recorded.
- The recording sheet. PR 5 adds incident markers there.
