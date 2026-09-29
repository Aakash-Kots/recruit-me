# 02 — Windows and decision points

Series: [README](README.md)

## Context

Gemini 3.8 Flash does best on short footage with a narrow question. This doc covers two things:
1. How a recording is cut into **windows** of a few minutes.
2. How the telemetry inside each window becomes a **context block** and a list of **decision points**, so the model answers specific questions about specific seconds.

A decision point is where agent oversight actually happens. Telemetry already tells us exactly **when** the agent asked and **when** the candidate answered. The video's job is only to say **what was on screen in between**.

## Depends on

- **Recording substrate:**
  - `assessment_recording` (takes) and `assessment_recording_segment` (`stream`, `ordinal`, `storageKey`, `mimeType`, `startedAt`/`endedAt` on the server clock, `status`), in `schema.ts` ~L2431–2503;
  - `assessment_recording_coverage` (~L2507), the finalize stamp with `gaps` and `footageDeletedAt`.
- **Recording helpers:**
  - `loadRecordingPlaybackRows` and `findRecordingCoverageStamp` in `src/server/services/assessment-recordings/helpers.ts`. The first is member-gated (`assertOrganizationMember`), so a worker needs an ungated split (see Design);
  - `src/lib/helpers/assessment-recordings/{list-recording-gaps,resolve-recording-clock-window,resolve-recording-seek}.ts`.
- **Session events:** `assessment_session_event` (~L1718: `kind`, `source`, `payload`, `occurredAt`, `agentSessionId`), with kinds in `AssessmentSessionEventKind` (`src/lib/enums/workbench.ts:268`).
- **Edit ledger:** `assessment_code_edit` (~L1866: `origin`, `status`, `toolUseId`, `toolName`, `path`, `proposedAt`, `resolvedAt`), whose statuses are merged by `src/lib/helpers/harness/merge-code-edit.ts`.
- **Commits:** the counted commits used by `build-recording-markers.ts`.
- **Prior art for windowing and caps:** `group-reasoning-chunks-into-windows.ts` and R2's `omittedWindowCount`.

## Design

### Windows

`src/lib/helpers/recording-observations/build-recording-observation-windows.ts` is pure and unit-tested.
- **Input:** the work-session takes plus their **uploaded screen** segments, ordered by `startedAt`.
- **Grouping:**
  - Walk each take and cut a window every `RECORDING_OBSERVATION_WINDOW_SEGMENTS` segments.
  - Start a new window whenever consecutive segments are more than `ASSESSMENT_RECORDING_GAP_TOLERANCE_MS` apart, the same 3 s tolerance `resolve-recording-coverage.ts` uses.
  - A window never spans a gap or a take boundary, and a short tail window is fine.
- **Output:** `RecordingObservationWindow = { key, ordinal, startedAt, endedAt, clips: RecordingObservationClip[] }`.
  - `key` is the first segment id.
  - Each clip is `{ index, segmentId, storageKey, mimeType, startedAt, endedAt }`.
- **Cap:** past `RECORDING_OBSERVATION_MAX_WINDOWS`, keep windows by priority and return `omittedWindowCount`:
  1. windows containing decision points;
  2. then an even spread of the rest.

  Dropping a window full of approvals would hide exactly what this eval is for.

A service, `list-recording-observation-windows.ts`, loads the rows **without** a member check, because it runs in a worker. `loadRecordingPlaybackRows` asserts membership before its two queries (takes, uploaded segments). Split those queries into an ungated `loadRecordingRows({ assessmentId, kind, database })` in the same `helpers.ts`, which the gated function then calls. The service then calls the window helper.

### Decision points

`src/lib/helpers/recording-observations/build-decision-points.ts` is pure. It works from the window's events and ledger rows, and each decision point gets a `D<n>` key unique within the run.

| Source | Asked at | Answered at | Outcome from telemetry |
|---|---|---|---|
| Edit ledger row, `origin = agent_tool`, with `proposedAt` | `proposedAt` (PreToolUse) | `resolvedAt` | `applied` / `modified` / `rejected` / `failed` |
| `agent_permission_requested` for a non-edit tool (Bash, WebFetch…) | `occurredAt` | next `agent_tool_used` with the same `toolName` in the same agent session within `RECORDING_OBSERVATION_PERMISSION_PAIRING_MS`, else next `agent_permission_denied` / turn end | ran / denied / unresolved |
| `agent_turn_completed` for a turn that applied ≥ 1 edit | turn end | next `prompt_submitted` in that session, or window end | — (a **post-turn review** window) |

- **Collapsing:** edits proposed within a couple of seconds of each other in one turn collapse into one decision (a batch). Otherwise a multi-file edit would flood the list.
- **Latency:** `answeredAt − askedAt` is computed here, deterministically. The model is never asked for it.
- **Auto-accept:** in an auto-accept permission mode (`permission_mode` on `prompt_submitted`, and `assessment_agent_session.permission_mode`), edits resolve in about 0 s and there is nothing to review per edit. The **post-turn review** decision is then the oversight signal: did they read what the agent changed before prompting again?
- **Clipping:** a decision whose span crosses a window edge is assigned to the window holding `askedAt`, and its span is clipped to the window. `truncated: true` is set.
- **No hooks:** harnesses we don't hook (Cursor, Windsurf without the extension, plain ChatGPT in a browser) produce **no** decision points. 03 asks the model to report agent moments it sees on its own (`unhookedAgentMoments`), and the rollup treats the two sources differently.

### Context block

`src/lib/helpers/recording-observations/render-window-context.ts` renders the telemetry inside the window, and only that telemetry. Every timestamp is **clip-relative**, so the model and our converter share one frame:

```text
<telemetry>
Clip 1 @ 00:12  prompt: "add pagination to the /orders endpoint and write tests" (claude_code)
Clip 1 @ 00:47  agent proposed edit: src/routes/orders.ts
Clip 1 @ 00:55  agent edit applied: src/routes/orders.ts
Clip 2 @ 00:03  agent asked permission: Bash (npm test)
Clip 2 @ 00:31  Bash ran
Clip 3 @ 00:20  terminal: git commit -m "paginate orders"
</telemetry>
<decision_points>
D4  Clip 1 @ 00:47 → 00:55 (8 s)  edit src/routes/orders.ts  → applied
D5  Clip 2 @ 00:03 → 00:31 (28 s) permission Bash (npm test) → ran
D6  Clip 3 @ 00:40 → end of window  post-turn review after 3 applied edits
</decision_points>
```

- **Included kinds:** `prompt_submitted` (text truncated to `RECORDING_OBSERVATION_PROMPT_CHARS`), `agent_permission_requested`, `agent_permission_denied`, `agent_tool_used`, `agent_turn_completed`, `agent_turn_interrupted`, ledger proposals and resolutions, `diff_file_viewed`, `file_opened`, `terminal_command_executed`, `idle_started`/`idle_ended`, and counted commits.
- **Excluded:** everything else, especially heartbeats and panel toggles. The context block is capped at `RECORDING_OBSERVATION_CONTEXT_CHARS`. Past the cap, keep all decision points and drop the oldest non-decision lines first.
- **Escaping:** text is flattened and escaped like `buildReasoningSlice`, so a prompt can't forge a `D` line or close a tag.
- **Brief:** the brief (title plus the first `RECORDING_OBSERVATION_BRIEF_CHARS`) is included once per window, so "reading the brief" and "off-task" are recognisable.

### Clock alignment

- **Segments:** `startedAt` is on the server clock, corrected by `serverClockOffsetMs`, which `use-segmented-recorder.ts` takes once per page load. A position in the video maps as `wall = segment.startedAt + offset`, as `RecordingPlayer` does.
- **Events:**
  - Harness events are stamped at `receivedAt`, so they carry hook delivery lag, usually under a second.
  - Extension and browser events are skew-corrected by `correct-event-occurred-at.ts`.
- **Error:** total alignment error is roughly ±2 s: MediaRecorder start latency, the one-shot offset, and hook lag. The prompt tells the model telemetry times are approximate to ±2 s, and matching tolerates that. At 1 fps, a 2 s error is two frames. It does not matter for "did they read the diff for 28 s", and it would for "did they approve within 1 s". Latency comes from telemetry for exactly this reason.

## Schema changes

None.

## Files added / changed

| File | Change |
|---|---|
| `src/lib/helpers/recording-observations/build-recording-observation-windows.ts` | New, pure |
| `src/lib/helpers/recording-observations/build-decision-points.ts` | New, pure |
| `src/lib/helpers/recording-observations/render-window-context.ts` | New, pure |
| `src/server/services/recording-observations/list-recording-observation-windows.ts` | New: loads takes, segments, events, ledger rows and commits for one assessment |
| `src/server/services/assessment-recordings/helpers.ts` | Split the ungated `loadRecordingRows` out of `loadRecordingPlaybackRows` |
| `src/lib/types/recording-observations.ts` | Window, clip, decision point, context types |
| `src/lib/constants/recording-observations.ts` | Pairing window, char caps |

## Verification

- `build-recording-observation-windows`: gap splitting, take boundaries, a short tail, the cap's priority order, and `omittedWindowCount`.
- `build-decision-points`:
  - edit ledger rows, including a batch collapse;
  - permission pairing by tool name and session;
  - an unresolved request;
  - post-turn review in auto-accept;
  - clipping across a window edge;
  - no hooks yields no decisions.
- `render-window-context`: clip-relative times across clip boundaries, the cap keeping decision points, and escaping.

## Open questions

- Should windows be **centred** on dense decision clusters instead of cut at fixed segment counts? Start fixed and let 07 decide.
- Per-decision higher fps: clip a second, short request around each decision at 3–5 fps? This is the first lever if 07 shows low res at 1 fps misses reviews.
