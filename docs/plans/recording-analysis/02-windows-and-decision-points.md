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
  - `loadRecordingPlaybackRows` and `findRecordingCoverageStamp` in `src/server/services/assessment-recordings/helpers.ts`. The first is member-gated (`assertOrganizationMember`), so a worker needs an ungated split (see Loading);
  - `src/lib/helpers/assessment-recordings/{list-recording-gaps,resolve-recording-clock-window,resolve-recording-seek}.ts`.
- **Session events:** `assessment_session_event` (~L1718: `kind`, `source`, `payload`, `occurredAt`, `agentSessionId`), with kinds in `AssessmentSessionEventKind` (`src/lib/enums/workbench.ts:268`).
- **Edit ledger:** `assessment_code_edit` (~L1866: `origin`, `status`, `toolUseId`, `toolName`, `path`, `proposedAt`, `resolvedAt`), whose statuses are merged by `src/lib/helpers/harness/merge-code-edit.ts`.
- **Commits:** the counted commits `listCountedCommits` returns for `build-recording-markers.ts`.
- **Prior art for windowing, caps and watermarks:** `group-reasoning-chunks-into-windows.ts`, R2's `omittedWindowCount`, and `load-ai-collaboration-session-windows.ts`'s `recordedBefore`.

## Design

### Windows

`src/lib/helpers/recording-observations/build-recording-observation-windows.ts` is pure and unit-tested.
- **Input:** the work session's **uploaded screen** segments, each carrying its take's id, ordered by `startedAt`.
- **Grouping:**
  - Walk each take and cut a window every `RECORDING_OBSERVATION_WINDOW_SEGMENTS` segments.
  - Start a new window whenever consecutive segments are more than `ASSESSMENT_RECORDING_GAP_TOLERANCE_MS` apart, the same 3 s tolerance `resolve-recording-coverage.ts` uses.
  - A window never spans a gap or a take boundary, and a short tail window is fine.
- **Output:** `RecordingObservationWindow = { key, ordinal, startedAt, endedAt, clips: RecordingObservationClip[] }`.
  - `key` is the first segment id.
  - Each clip is `{ index, segmentId, storageKey, mimeType, startedAt, endedAt }`.
- **Cap:** `select-recording-observation-windows.ts` keeps at most `RECORDING_OBSERVATION_MAX_WINDOWS` windows and returns `omittedWindowCount`:
  1. windows containing decision points first, as an even spread of them if they alone overflow;
  2. then an even spread of the rest.

  Dropping a window full of approvals would hide exactly what this eval is for.

### Loading, and the watermark

The services run in a worker, so they read **without** a member check.
- `loadRecordingPlaybackRows` asserts membership before its two queries (takes, uploaded segments). Those queries are split into an ungated `loadRecordingRows({ assessmentId, kind, database })` in the same `helpers.ts`, and the gated function calls it.
- `listCountedCommits` gets the same split: an ungated `readCountedCommits({ assessmentId, database })` in `assessment-activity/helpers.ts`.
- `loadRecordingObservationPlan({ assessmentId, recordedBefore, database })` in `src/server/services/recording-observations/helpers.ts` loads the brief, the work-session segments, events of the context kinds, agent sessions, `agent_tool` ledger rows and counted commits. It then builds the windows and decision points and applies the cap.
- **`list-recording-observation-windows.ts`** is 04's `list-windows` step. It returns serialisable window bounds, `omittedWindowCount` and `recordedBefore = now` as ISO.
- **`load-recording-observation-window.ts`** is what 03's observe step calls with a window key and that `recordedBefore`. It rebuilds the plan and returns the window, its decision points and the rendered context, or `null` when the key no longer resolves.

Only bounds cross an Inngest step. Every step rebuilds the plan from the same rows, because events and ledger rows received at or after `recordedBefore` are ignored, as in R2. `D<n>` keys are numbered across **all** windows before the cap, so they can't shift between steps and dropping a window never renumbers the ones kept.

### Decision points

`src/lib/helpers/recording-observations/build-decision-points.ts` is pure. Decisions are **driven by permission prompts**: a prompt is the one moment telemetry proves the candidate was asked. The edit ledger only refines a prompted edit.

| Source | Asked at | Answered at | Outcome |
|---|---|---|---|
| `edit`: `agent_permission_requested` whose `toolKind` is `file_edit` / `file_write` | `occurredAt` | as for `permission` | `applied` / `failed` from the tool call, refined by the matching ledger row to `modified` / `rejected` / `failed` |
| `permission`: `agent_permission_requested` for any other tool | `occurredAt` | the pairing `agent_tool_used`'s start (`occurredAt − durationMs`), else the next `agent_permission_denied`, else the turn end | `ran` / `denied` / `unresolved` |
| `post_turn_review`: `agent_turn_completed` of a top-level session whose turn applied ≥ 1 edit | turn end | next `prompt_submitted` in that session | — |

- **Pairing:** a prompt carries only `toolName` and `toolKind`, not the command. It pairs with the first *unused* `agent_tool_used` of the same tool in the same agent session, within a horizon of the next turn end or `RECORDING_OBSERVATION_PERMISSION_PAIRING_MS`, whichever comes first. Failing that, it pairs with the first unused denial of that tool in the horizon.
- **Ledger match:** an `agent_tool` row in the same session with the same `toolName`, a `proposedAt` within `RECORDING_OBSERVATION_LEDGER_MATCH_MS` of the prompt, and the tool call's path when there was one. The closest match wins and each row is used once.
- **Edits nobody was asked about** (accept-edits, bypass, a session-wide allow) surface only as that turn's **post-turn review**: did they read what the agent changed before prompting again? No `permission_mode` parsing and no batch collapse are needed. Sub-agents' edits count toward the top-level turn that spawned them.
- **Latency:** `answeredAt − askedAt`, computed here from telemetry. The model is never asked for it.
- **Placement and clipping:** a decision goes to the window holding `askedAt`, where a seam of up to the gap tolerance before a window counts as that window. A decision asked in a gap is dropped. `visibleUntil` is clipped to the window end, and `truncated: true` is set when the answer falls past it or never came. The latency stays the real one.
- **No hooks:** harnesses we don't hook (Cursor, Windsurf without the extension, plain ChatGPT in a browser) produce **no** decision points. 03 asks the model to report agent moments it sees on its own (`unhookedAgentMoments`), and the rollup treats the two sources differently.
- **Workbench out of scope.** The in-browser E2B workbench is deprioritised. Nothing here handles or tests daemon sessions specially.

### Context block

`src/lib/helpers/recording-observations/render-window-context.ts` renders the brief, the telemetry inside the window (and only that), and the window's decision points. Every timestamp is **clip-relative**, via `to-clip-time-label.ts`, so the model and our converter share one frame. An instant in the seam between two clips snaps to the next clip at `00:00`, and offsets are floored, never rounded up.

```text
<brief>
Paginate the orders API
…
</brief>
<telemetry>
Clip 1 @ 00:12  prompt: "add pagination to the /orders endpoint and write tests"
Clip 1 @ 00:45  agent asked permission: Edit
Clip 1 @ 00:47  agent proposed edit: src/routes/orders.ts
Clip 1 @ 00:55  agent used Edit: src/routes/orders.ts
Clip 2 @ 00:03  agent asked permission: Bash
Clip 2 @ 00:31  agent used Bash
Clip 3 @ 00:20  commit 1a2b3c4: "paginate orders"
Clip 3 @ 00:40  agent turn completed (4 tool calls)
</telemetry>
<decision_points>
D4  Clip 1 @ 00:45 → Clip 1 @ 00:55 (10.0 s)  edit src/routes/orders.ts via Edit → applied
D5  Clip 2 @ 00:03 → Clip 2 @ 00:31 (28.0 s)  permission Bash → ran
D6  Clip 3 @ 00:40 → end of window  post-turn review after 3 applied edits (src/routes/orders.ts, …)
</decision_points>
```

- **Included kinds** (`RECORDING_OBSERVATION_CONTEXT_EVENT_KINDS`): `prompt_submitted` (cut to `RECORDING_OBSERVATION_PROMPT_CHARS`), `agent_permission_requested`, `agent_permission_denied`, `agent_tool_used`, `agent_turn_completed`, `agent_turn_interrupted`, `diff_file_viewed`, `file_opened`, `terminal_command_executed` (cut to `RECORDING_OBSERVATION_COMMAND_CHARS`), `idle_started`/`idle_ended`. Ledger proposals, and resolutions other than `applied` (an applied edit already reads as its tool call), and counted commits are added.
- **Excluded:** everything else, especially heartbeats and panel toggles.
- **Cap:** `RECORDING_OBSERVATION_CONTEXT_CHARS`. The brief and every decision line always survive. The oldest telemetry lines go first and one `(N earlier telemetry lines omitted)` line replaces them.
- **Escaping:** prompt, command and commit text is whitespace-flattened, cut and quoted with `quoteUntrustedText`. Paths and tool names are flattened and passed through `escapeTagDelimiters`. So a prompt can't forge a `D` line or close a tag.
- **Brief:** the title plus the first `RECORDING_OBSERVATION_BRIEF_CHARS` of the body, once per window, so "reading the brief" and "off-task" are recognisable.

### Clock alignment

- **Segments:** `startedAt` is **stored** on the server clock. `use-segmented-recorder.ts` stamps it with `readServerNow`, so nothing is corrected at read time. A position in the video maps as `wall = segment.startedAt + offsetInClip`, as `RecordingPlayer` does.
- **Events:**
  - Harness events and ledger `proposedAt`/`resolvedAt` are the server's receipt of the hook, so they carry hook delivery lag, usually under a second.
  - Extension events were skew-corrected at insert (`record-session-events.ts`).
- **Error:** total alignment error is roughly ±2 s: MediaRecorder start latency, the one-shot offset, and hook lag. The prompt tells the model telemetry times are approximate to ±2 s, and matching tolerates that. At 1 fps, a 2 s error is two frames. It does not matter for "did they read the diff for 28 s", and it would for "did they approve within 1 s". Latency comes from telemetry for exactly this reason.

## Schema changes

None.

## Files added / changed

| File | Change |
|---|---|
| `src/lib/enums/recording-observations.ts` | New: `DecisionPointSource`, `DecisionPointOutcome` (TS-only; stored in jsonb by 04) |
| `src/lib/helpers/recording-observations/build-recording-observation-windows.ts` | New, pure |
| `src/lib/helpers/recording-observations/build-decision-points.ts` | New, pure |
| `src/lib/helpers/recording-observations/select-recording-observation-windows.ts` | New, pure: the cap |
| `src/lib/helpers/recording-observations/to-clip-time-label.ts` | New, pure: wall instant → `Clip n @ mm:ss` |
| `src/lib/helpers/recording-observations/render-window-context.ts` | New, pure |
| `src/server/services/recording-observations/helpers.ts` | New: `loadRecordingObservationPlan` |
| `src/server/services/recording-observations/list-recording-observation-windows.ts` | New: bounds + `recordedBefore` for the list step |
| `src/server/services/recording-observations/load-recording-observation-window.ts` | New: one window's clips, decisions and context |
| `src/server/services/assessment-recordings/helpers.ts` | Split the ungated `loadRecordingRows` out of `loadRecordingPlaybackRows` |
| `src/server/services/assessment-activity/helpers.ts`, `list-counted-commits.ts` | Split the ungated `readCountedCommits` out of `listCountedCommits` |
| `src/lib/types/recording-observations.ts` | Window, clip, decision point, telemetry, plan and context types |
| `src/lib/constants/recording-observations.ts` | Window cap, pairing and ledger-match windows, char caps, context event kinds |

## Verification

Unit tests in `tests/unit/recording-observations/`, sharing `_recording-observation-fixtures.ts`:
- `build-recording-observation-windows`: five-clip cuts with a short tail, gap splitting, take boundaries, camera and pending segments left out.
- `select-recording-observation-windows`: under the cap, decision windows first, an even spread when they alone overflow, ordinal order.
- `to-clip-time-label`: flooring, clip ends, seams, clamping before and after.
- `build-decision-points`:
  - a prompt answered when the tool started;
  - pairing by tool and session, each call used once;
  - denied, unresolved at turn end, and unanswered;
  - an edit prompt refined by the ledger to `modified` and to `rejected`;
  - unprompted edits surfacing only as a post-turn review, with sub-agent edits counting toward the parent's turn;
  - clipping across a window edge;
  - a decision in a gap dropped, one in a seam kept;
  - keys stable when the cap drops a window;
  - no prompts or edits, no decisions.
- `render-window-context`: the full rendered block, an unanswered decision, escaping (a prompt can't close `</telemetry>` or forge `D9`), the brief cut, and the cap dropping the oldest telemetry but no decisions.

## Open questions

- Should windows be **centred** on dense decision clusters instead of cut at fixed segment counts? Start fixed and let 03's calibration decide.
- Per-decision higher fps: clip a second, short request around each decision at 3–5 fps? This is the first lever if 03's calibration shows low res at 1 fps misses reviews.
