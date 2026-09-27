# P1 — AI-collaboration eval: per-window loads and the settle wait

PR title: `perf(evals): load one window per digest step and drop the snapshot wait`

**Status:** topic 2 (the settle wait) shipped in P2 (#124); this PR is topic 1.

Part of [README](README.md) · Track: Performance · Parallel-safe with: P2, P3, P4, B1, B2, B3, B5 (see [Depends on](#depends-on) for the text overlaps with P2 and B4)

## Context

R2 (`ai_collaboration`, [R2 doc](../timed-assessments/mvp/r2-ai-collaboration-eval.md)) has two latency and cost problems.

**1. Every digest step reloads and re-renders the whole session.** The per-session loop runs `list-windows-<session>` once, then `digest-window-<session>-<windowKey>` for each window. Both call `loadAiCollaborationSessionWindows`, which loads every message and event of the session, renders the full slice and packs every window. The digest step then keeps one window and throws the rest away.

- **Worst case, from the real constants.** `ASSESSMENT_EVAL_AI_MAX_SESSIONS` = 12 and `ASSESSMENT_EVAL_AI_MAX_WINDOWS_PER_SESSION` = 40 give 12 × (1 + 40) = **492 full-session loads per run** where 12 would do. Each load is 3–4 queries: the session row, then messages and events in parallel, then worktree events.
- **Rendered work is O(W²).** A capped session renders at least 40 × 60k (`ASSESSMENT_EVAL_AI_WINDOW_MAX_CHARS`) = 2.4M chars per load, so 40 loads come to 96M chars rendered per session, and about 1.15G per run.
- **Raw bytes are larger than rendered bytes (estimate).** Transcript rows store tool output up to `WORKBENCH_TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS` (16k); the Full slice renders at most 600 chars of it and shows edits as line counts. A plausible 10–25 MB of jsonb per capped-session load means about **1.2–12 GB of DB egress per worst-case run**, against 60–600 MB after this PR. Up to 6 runs (`ASSESSMENT_EVAL_GLOBAL_CONCURRENCY`) can each hold a whole session in worker memory per step. The user can confirm the ratio with `select sum(pg_column_size(payload)) from assessment_agent_message where agent_session_id = '<id>'`.
- **Model calls still dominate wall time.** There are up to 480 sequential digest calls, each up to `ASSESSMENT_EVAL_TIMEOUT_MS` (180 s). The reload is a DB, CPU and memory cost, and a determinism risk.
- **Determinism is implicit.** The comment at `load-ai-collaboration-session-windows.ts:48–50` says every step agrees on the windows because rendering is deterministic. That holds only if no row lands between steps. The ingest gate (`is-telemetry-ingest-open.ts`, used at `authenticate-harness.ts:78` and `record-session-events.ts:166`) closes at `submittedAt + WORKBENCH_TELEMETRY_LATE_GRACE_MS`. A batch accepted just before that instant can still commit after R2 wakes. A late row shifts window edges, so `findIndex` at `digest-ai-collaboration-window.ts:51` returns −1 and the step quietly returns `false` (line 53), or the ordinal, `windowNumber` and `windowCount` shift under the stored row.
- **Failures are silent.** The three `catch {}` blocks at `evaluate-ai-collaboration.ts:115`, `:134` and `:151` swallow the error with no log. Coverage counts go up, and nobody can tell why.
- **Minor.** `Math.min(...times)` at `load-ai-collaboration-session-windows.ts:111` spreads every row time into one call. At tens of thousands of rows that risks a `RangeError`.

**2. The settle wait polls for a snapshot the judge can't cite.** After `sleepUntil(settleAt)` (`evaluate-ai-collaboration.ts:77`), the loop at lines 79–87 reads the settle state up to `ASSESSMENT_EVAL_AI_SETTLE_POLL_ROUNDS` (10) times, sleeping `ASSESSMENT_EVAL_AI_SETTLE_POLL_MS` (60 s) between reads, until a `final` 09c snapshot is not `pending`.

- **What it costs.** `freeze-repository.ts:61–84` sleeps the same grace from freeze, then sends the final snapshot event, so the final 09c run starts at about R2's `settleAt`. That run makes up to `WORKBENCH_REASONING_MAX_CHUNKS_PER_RUN` (6) chunk calls of up to `WORKBENCH_REASONING_TIMEOUT_MS` (120 s) each. A typical wait is 2–6 min. The cap is 10 min and 20 steps, and round 10 sleeps once more after its last read, so the final minute is always wasted.
- **What it buys.** The narrative lands only in `<reasoning_narrative>`, which the citation contract at `build-ai-collaboration-messages.ts:50` marks as never citable. `snapshot-reasoning` is a skipping singleton, so a final run dropped behind a scheduled one is picked up by the hourly cron, long after the 10 rounds end. The judge then reads a non-final narrative anyway (coverage line 154).
- **What the grace itself buys.** The grace sleep is what makes R2's inputs stable, because ingest closes at `settleAt`. It stays.

## Depends on

- Nothing unmerged. It builds on R2 (#117) and on #119 at `8d1c931`.
- **P2** bounds `derive-reasoning-slice.ts` and may touch `build-reasoning-slice.ts`. This PR adds one optional input field there, so a rebase is mechanical.
- **B1** adds a required `routing` field to `createStructuredCompletion`. The digest and rollup calls here each gain one line, so whichever lands second resolves a one-line conflict.
- **B4** fixes drift in `06-evals.md` but leaves the R2 doc to this PR. B4's R2 row in 06 only links here, so the two don't overlap.
- **P2 removes the 09c reasoning graph** (the user's decision on D2). That makes option (a) of topic 2 mandatory: the snapshot R2 polls for and reads its narrative from stops existing. P2 carries topic 2 as written here, because it can't compile without it. If P2 lands first, this PR ships topic 1 only. If this PR lands first in full, P2 skips that block. See [P2](p2-reasoning-graph-removal.md).

## Current code (read before coding)

| File | What matters |
|---|---|
| `workers/workflows/assessment-evals/evaluate-ai-collaboration.ts` | Handler takes `{ event, step }` (line 62). Settle read + `sleepUntil` 72–77, poll 79–87, per-session loop 105–167 with empty catches at 115, 134, 151. `totalWindowCount` passed at 148. |
| `src/server/services/assessment-evals/load-ai-collaboration-session-windows.ts` | Full load: session row 57–69, messages + session events 71–92, worktree events between min/max time 94–116, `buildReasoningSlice` 120–128, windows 130–134. |
| `workers/activities/assessment-evals/list-ai-collaboration-windows.ts` | Same full load, returns `{ windowKeys, omittedWindowCount }` (25–29). |
| `src/server/services/assessment-evals/digest-ai-collaboration-window.ts` | Full load 46–50, `findIndex` 51–53, message build 58–64 (`windowNumber: ordinal + 1`, `windowCount: windows.length`), store 82–93. |
| `src/lib/helpers/assessment-evals/group-reasoning-chunks-into-windows.ts` | `readLineKey` 35–37, `toReasoningWindow` 62–69, head/tail trim 93–98. Windows are contiguous runs of the rendered line order. |
| `src/lib/helpers/workbench/build-reasoning-slice.ts` | Session-wide `toolTranscriptSessionIds` 249–255, `AgentToolUsed` filter 258–265, total sort by (time ms, key) 300–307, run collapse 314–358, `refIndex.set(line.key, line.iso)` 398. |
| `src/server/services/assessment-evals/read-ai-collaboration-settle-state.ts` | `submittedAt` + final snapshot read 33–50, `settleAt` 53–56, `isFinalSnapshotSettled` 60. |
| `src/server/services/assessment-evals/load-ai-collaboration-inputs.ts` | `loadLatestReasoningSnapshot` at 216, `narrative` at 238–245. |
| `src/lib/helpers/assessment-evals/build-ai-collaboration-messages.ts` | Contract line 50, coverage narrative line 154, `renderNarrative` 160–171, appended at 208. |
| `src/lib/types/assessment-evals.ts` | `AiCollaborationSettleState` 505, `ReasoningWindow` 547–554, `AiCollaborationWindowList` 563–566, `AiCollaborationNarrative` 722, `AiCollaborationInputs.narrative` 746. |
| `src/lib/constants/assessment-evals.ts` | `AI_COLLABORATION_PROMPT_VERSION` 298, `SETTLE_POLL_MS` 301, `SETTLE_POLL_ROUNDS` 304, `NARRATIVE_MAX_CHARS` 338. |
| `src/server/services/workbench/derive-reasoning-slice.ts` | The precedent: 09c captures receivedAt and per-session ordinal watermarks at claim, so re-derivation is deterministic. P2 deletes this file; only the pattern carries over. |

## Change

### 1. One window per digest step (option a: bounds + watermark)

**How a window maps to a range.** The slice sorts items by (time ms, key) with a total order. A rendered line "owns" every item from itself up to the next line: absorbed `AgentToolUsed` events and the tail of a collapsed run. A window is a contiguous run of lines. So window *i* is exactly the lines with `(window.startAt, window.key) ≤ (time, key) < (endAt, endKey)`, where `endKey` is the first line of window *i + 1* in the **untrimmed** list, omitted middle windows included. Rendering only the items in that range gives the same lines, with three exceptions, all handled below:
- **Tool results** are looked up by `toolUseId` and can sit outside the range. Load them by id.
- **The `AgentToolUsed` filter** depends on whether the session has any `ToolUse` transcript row. That is a session-wide fact, so pass it in.
- **Postgres keeps µs, JS keeps ms.** Widen the SQL range by 1 ms on each side, then filter the rendered lines by the exact tuple. Every ms-bucket in `[startAt − 1 ms, endAt]` is then loaded whole, so the loaded items are a contiguous stretch of the full order and runs can't merge across the start edge.

**Types** (`src/lib/types/assessment-evals.ts`):

```ts
/** What a session's render is bounded by, fixed when its windows are listed. */
export type AiCollaborationSessionWatermark = {
  worktreeId: string;
  spanStartAt: string;
  spanEndAt: string;
  throughMessageOrdinal: number;
  throughEventReceivedAt: string;
  /** Whether any transcript row is a tool call, which drops name-only tool events session-wide. */
  hasTranscriptToolCalls: boolean;
};

/** Where one kept window sits in the session's rendered line order, and its size to check a re-render against. */
export type AiCollaborationWindowBounds = {
  key: string;
  startAt: string;
  /** The first line of the next window, omitted ones included; null for the session's last window. */
  endKey: string | null;
  endAt: string | null;
  lineCount: number;
  charCount: number;
  continuesTurn: boolean;
};

/** A session's windows as bounds; null watermark when the session rendered nothing. */
export type AiCollaborationWindowList = {
  watermark: AiCollaborationSessionWatermark | null;
  windows: AiCollaborationWindowBounds[];
  omittedWindowCount: number;
};
```

`ReasoningWindow` gains `nextKey: string | null`, set in `groupReasoningChunksIntoWindows` **before** the head/tail trim at lines 93–98. `readLineKey` stays. It is safe: slice lines are flattened, so none holds a newline, and no key (`E:`, `M:`, `C:`) contains `"] "`. It ignores `chunk.refKeys` on purpose, because a window can hold split pieces of a chunk.

**`buildReasoningSlice`** gets one optional field on `BuildReasoningSliceInput`: `toolTranscriptSessionIds?: ReadonlySet<string>`. When set, it replaces the derived set at lines 249–255. Nothing else sets it. Once P2 removes 09c, R2 is the slice builder's only caller.

**`loadAiCollaborationSessionWindows`** (list step only) captures the watermark from the rows it loaded: max ordinal, max `receivedAt`, span min/max, and the tool-call flag. It maps each kept window to bounds, taking times from `slice.refIndex`. Replace the `Math.min(...)` spread with a reduce. It stays the full-load path and gains an optional `watermark` input, which bounds messages by `ordinal ≤ throughMessageOrdinal` and events by `receivedAt < throughEventReceivedAt + 1 ms`.

**New `src/server/services/assessment-evals/load-ai-collaboration-window.ts`:**

```ts
/** Render one window of a session from its bounds, reading only the rows it covers. */
export async function loadAiCollaborationWindow(
  input: LoadAiCollaborationWindowInput, // { assessmentId, agentSessionId, watermark, bounds, database? }
): Promise<ReasoningWindow | null>
```

1. **Messages.** Rows of the session with `occurredAt` in `[startAt − 1 ms, (endAt ?? spanEndAt) + 1 ms)` and `ordinal ≤ throughMessageOrdinal`.
2. **Session events** (`agentSessionId` = session) and **worktree events** (`worktreeId`, null `agentSessionId`), both over the same range clamped to the span, both bounded by `receivedAt`.
3. **Tool results.** One query: `payload->>'kind' = 'tool_result'` and `payload->>'toolUseId'` in the window's ToolUse ids, `ordinal` between the window's first ToolUse ordinal and the watermark. The `payload->>` filter follows `src/server/services/copilot/propose-copilot-action.ts:62`.
4. **Render.** `buildReasoningSlice` with the same options as the list step, plus `toolTranscriptSessionIds` from the watermark flag. Keep the lines in `[start, end)` by the slice's own comparator.
5. **Check.** Return `null` if the line count, char count or first key differs from the bounds. Otherwise return `{ key, text, shownKeys, continuesTurn, nextKey: endKey }`.

**`digestAiCollaborationWindow`** now takes `{ runId, attempt, assessmentId, agentSessionId, watermark, bounds, windowNumber, windowCount, omittedWindowCount }`. It calls `loadAiCollaborationWindow`. On `null`, it falls back to the watermark-bounded full load and finds the window by key. The ordinal it stores is `windowNumber − 1`, taken from the list, so it can no longer drift. It returns a new non-DB enum, `AiCollaborationWindowDigestOutcome`, in `src/lib/enums/assessment-evals.ts`, with the values `Digested`, `DigestedFromFullLoad`, `CitationsRejected` and `WindowNotFound`. This replaces the `boolean`, so the workflow can log why, and the service still never logs.

**Workflow.** Destructure `logger` from the handler context. Pass bounds and numbering from the list output. Count both `Digested*` outcomes. Call `logger.warn` on `DigestedFromFullLoad`, `WindowNotFound` and in each of the three catches, with `{ runId, attempt, agentSessionId, windowKey, error: error instanceof Error ? error.message : String(error) }`. Use Inngest's `logger`, not `console`. It starts disabled and is enabled only once replay reaches new code (`node_modules/inngest/middleware/logger.js:29`, `components/Inngest.js:679`), so a caught failure logs once, not on every later replay. Keep the step ids: they are keyed on identity already. `totalWindowCount` becomes `windows.length + omittedWindowCount`.

**Memo size.** A list output is about 150 B per window: about 6 KB per session and 72 KB per run, well under Inngest's 4 MiB per-run step-output cap.

### 2. Drop the narrative and the snapshot poll (option a)

- **Workflow.** Delete lines 79–87. Keep `read-settle-state-0` → `sleepUntil("await-late-telemetry", settleAt)` and its comment, unchanged. A run in flight at deploy simply finds the removed `read-settle-state-N` and `await-derived-N` memos unused.
- **`readAiCollaborationSettleState`.** Drop the snapshot join. `AiCollaborationSettleState` becomes `{ settleAt: string }`.
- **`loadAiCollaborationInputs`.** Drop `loadLatestReasoningSnapshot` (line 216) and `narrative` (238–245). Delete `AiCollaborationNarrative` and `AiCollaborationInputs.narrative`.
- **`buildAiCollaborationMessages`.** Drop `<reasoning_narrative>` from the contract (line 50), the coverage line (154), `renderNarrative` (160–171) and its call (208). `renderCoverage` takes coverage only.
- **Constants.** Delete `ASSESSMENT_EVAL_AI_SETTLE_POLL_MS`, `_SETTLE_POLL_ROUNDS` and `_NARRATIVE_MAX_CHARS`. Bump `ASSESSMENT_EVAL_AI_COLLABORATION_PROMPT_VERSION` to 2, because the judge prompt changes.
- **R2 doc.** Rewrite the settle bullet (line 93) and the Steps bullet (113–117) of `docs/plans/timed-assessments/mvp/r2-ai-collaboration-eval.md` to match.

## Schema changes

None. The digest table keeps its unique keys and its invariant: "session text is never stored" (`schema.ts:2042–2044`). No migration.

## Files added / changed

| File | Change |
|---|---|
| `src/server/services/assessment-evals/load-ai-collaboration-window.ts` | **New.** Range-bounded load and render of one window, with the fingerprint check. |
| `src/server/services/assessment-evals/load-ai-collaboration-session-windows.ts` | Returns the watermark and bounds, takes an optional watermark, and reduces instead of spreading. |
| `src/server/services/assessment-evals/digest-ai-collaboration-window.ts` | Takes bounds, numbering and the watermark, falls back to the full load, and returns an outcome enum. |
| `workers/activities/assessment-evals/list-ai-collaboration-windows.ts` | Returns `AiCollaborationWindowList` with bounds. |
| `workers/activities/assessment-evals/digest-ai-collaboration-window.ts` | Passes the new input through and returns the outcome. |
| `workers/workflows/assessment-evals/evaluate-ai-collaboration.ts` | New digest inputs, outcome counting, `logger.warn`, poll loop removed. |
| `src/lib/helpers/assessment-evals/group-reasoning-chunks-into-windows.ts` | Sets `nextKey` before the trim. |
| `src/lib/helpers/workbench/build-reasoning-slice.ts` | Optional `toolTranscriptSessionIds` override. |
| `src/server/services/assessment-evals/read-ai-collaboration-settle-state.ts` | Returns `settleAt` only. |
| `src/server/services/assessment-evals/load-ai-collaboration-inputs.ts` | Stops loading the snapshot. |
| `src/lib/helpers/assessment-evals/build-ai-collaboration-messages.ts` | Stops rendering the narrative. |
| `src/lib/types/assessment-evals.ts`, `src/lib/types/workbench.ts` | New and changed types listed above; narrative types removed. |
| `src/lib/enums/assessment-evals.ts` | `AiCollaborationWindowDigestOutcome`. |
| `src/lib/constants/assessment-evals.ts` | Three constants removed, prompt version bumped to 2. |
| `docs/plans/timed-assessments/mvp/r2-ai-collaboration-eval.md` | Settle and steps bullets. |
| `tests/unit/assessment-evals/*`, `tests/unit/workbench/build-reasoning-slice.test.ts` | See Verification. |

## Verification

`bun run check` must pass.

**Vitest.**
- `tests/unit/assessment-evals/group-reasoning-chunks-into-windows.test.ts`:
  - `nextKey` links each window to the next;
  - past the cap, the last head window's `nextKey` is the first omitted window, not the first tail window;
  - the last window has `nextKey` null.
- `tests/unit/workbench/build-reasoning-slice.test.ts`: with the override set, `AgentToolUsed` events are dropped even when no `ToolUse` row is in the input. Without it, output is byte-identical to today.
- **New `tests/unit/assessment-evals/load-ai-collaboration-window.test.ts`**, mocking the DB. For every window of a fixture session, a range render equals the full-render window (`text`, `shownKeys`, `continuesTurn`). Cases:
  - a collapsed `agent ran X ×n` run ending just before a window edge;
  - a ToolUse whose ToolResult row sits after `endAt`;
  - several items at the same ms on both sides of an edge;
  - µs timestamps 0.4 ms either side of an edge;
  - worktree events at the span ends;
  - the last window (`endKey` null);
  - a row past the watermark, which is ignored.
- `tests/unit/assessment-evals/digest-ai-collaboration-window.test.ts`:
  - uses the list's `windowNumber`, `windowCount` and ordinal;
  - on a fingerprint mismatch, falls back and returns `DigestedFromFullLoad`;
  - returns `WindowNotFound` when the full load also misses;
  - `CitationsRejected` after `ASSESSMENT_EVAL_CITATION_ATTEMPTS`.
- `tests/unit/assessment-evals/build-ai-collaboration-messages.test.ts`: replace "quotes and clips the narrative, and says it is not final" with a test that the prompt has no `<reasoning_narrative>` and no narrative coverage line.

**Manual (the user runs the stack; agents never start servers).**
1. Submit a workbench or own-harness assessment with at least one multi-window session.
2. Run `bun run ops:run-evals --assessment <id> --eval ai_collaboration`.
3. In the Inngest dev UI, confirm that:
   - there are no `read-settle-state-N` or `await-derived-N` steps after `await-late-telemetry`;
   - `list-windows-*` output shows bounds;
   - each `digest-window-*` step finishes well under the old time.
4. Check that `assessment_ai_collaboration_digest` rows have ordinals 0..n−1 and prompt version 2.
5. The judge result renders on the org assessment page.
6. Optional: force a digest failure (for example a bad model id in env) and confirm one `warn` line per failed window in the Inngest logs, not one per replay.

## Decisions

- **Topic 1, which option.** Recommend **(a) bounds + watermark**.
  - (b) persisting window plans needs a migration and either stores session text, which breaks the digest table's invariant, or re-renders anyway. At the caps that is up to about 29 MB of text per run.
  - (c) a Redis cache per (run, attempt, session) is lossy: `src/server/redis.ts` falls back when Redis is down, which leaves the O(W²) path in place. It also puts candidate text in Redis.
  - (a) needs no schema and follows 09c's claim-time watermark.
- **Keep a full-load fallback?** Recommend yes. It is cheap, deterministic under the watermark, and logged, so a slicing bug degrades to today's cost instead of a missing window.
- **Topic 2, which option.** **Settled: (a) drop the narrative and the poll.** The user is removing the 09c reasoning graph (P2), so (b) and (c), which both read its snapshot, are no longer available. (a) saves up to 10 min and 20 steps per run.
- **What the judge loses under (a).** Three things:
  - its only chronological view across sessions (digests arrive ordered by prompt count, per `select-ai-collaboration-sessions.ts`);
  - a glimpse of sessions past the 12-session cap;
  - commit context, since R2 passes `commits: []`.

  Recommend accepting this. The citable evidence doesn't change, `<coverage>` still counts what is left out, and R3 judges commits.
- **Final-metrics ordering.** Today the poll implicitly runs the judge after freeze's `final-metrics-rollup`. Without it, `<metrics>` can miss a batch accepted in the last minute of the grace, until the debounced rollup (60 s, max 3 min) lands. Recommend accepting this: metrics are uncitable context, and the gap is at most one batch.
- **Prompt version.** Bump to 2, because the prompt loses `<reasoning_narrative>`.
