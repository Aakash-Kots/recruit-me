# B2 — Stable ids for unkeyed Claude hooks

PR title: `fix(harness): stable client event ids for unkeyed claude hooks`

Part of [README](README.md) · Track: Bugs · Parallel-safe with: P1, P2, P4, B1, B3, B4, B5. Sequence with P3, since both edit `ingest-claude-hook-event.ts`. Land one, then rebase the other.

## Context

Every Claude hook becomes a session event with a server-derived `clientEventId`. Idempotency rests on the unique index `(assessment_id, client_event_id)` together with `onConflictDoNothing`. A redelivered hook is a no-op only if it derives the **same** id.

Nine hooks pass `discriminator: null`, so `toHarnessClientEventId` returns `crypto.randomUUID()`. A redelivery of any of them inserts a second row. Two of them also have side effects that a redelivery disturbs:
- **`SessionEnd`** reopens the closed session, inserts a second `AgentSessionClosed` row, and restamps `closedAt`.
- **`PostCompact`** inserts a second `ContextCompacted` row, which bumps `compactionCount`, and writes a second compaction note into the transcript.

There is one more bug on the same path. It already affects **keyed** hooks:
- `ensureHarnessAgentSession` always reopens a closed session.
- The close in `ingestClaudeHookEvent` is gated on `acceptedCount > 0`.
- So a redelivered `SubagentStop` reopens the closed child. Its events dedup, the close is skipped, and the child is left `Idle` for good.
- Once `SessionEnd` is keyed, it would do the same to top-level sessions. This PR fixes both together.

**How often this happens.** Rarely, under committed capture (08a). Duplicates need a redelivery, and the realistic sources are these:

| Source | Reaches the nine unkeyed hooks? |
|---|---|
| **Async `command` hooks retry.** `build-claude-capture-settings.ts:58` runs `curl --max-time <timeout> --retry 2`. Claude Code doesn't enforce the hook timeout on an `async: true` command hook, so curl's own retries all run. curl retries on its own timeout and on 408/429/5xx. An ingest slower than the 3 s budget commits, then the retry lands again. So does a 502/504 from cloudflared or a proxy. The route itself never 5xxs (`server/routes/harness.ts:187-191`). | **Only on the one-liner with `transport=command`.** The committed file uses http for every event except the `commandOnly` ones (`SessionStart`, `PostToolBatch`, `PreToolUse`), and all of those are keyed. |
| **Two push-channel installs with different tokens,** for example the one-liner run twice into different settings scopes. Claude Code runs an identical handler once, but these differ by their `Authorization` header, so both run. | Yes. Both copies arrive about simultaneously. |
| **Committed file plus a stale one-liner.** | No. The route drops `Push` when `isCaptureCommitted` (`server/routes/harness.ts:173-177`). |
| **Cursor replaying Claude's settings.** | No. It is dropped by host header (`server/routes/harness.ts:169-171`). |
| **`harness-cli` alongside committed capture.** | Not through this route. It pushes through `/telemetry` ([B5](b5-harness-cli-capture.md)). |
| **An http hook timing out.** | No. Claude Code documents no retry for http hooks. |

So B2 is a correctness fix for pre-08a one-liner assessments and for misconfigured installs. It is cheap, and it also fixes the `SubagentStop` reopen bug, which affects every channel.

**Ids change going forward only.** Old rows keep their random ids. Nothing is backfilled.

## Depends on

- **Nothing unmerged.**
- **P3** edits the same transaction. It adds `knownSessions`/`resolvedRefs` to the calls at `ingest-claude-hook-event.ts:399` and `:416`. It doesn't change `lastMessageAt` semantics, which B2 relies on. Rebase whichever lands second.
- **B5 Option A** deletes `harness-cli/commands/hook.ts`, which is a second `mapClaudeHookEvent` caller. If B5 lands first, drop that row from the table below.

## Current code (read before coding)

- **Id derivation.** `src/lib/helpers/harness/to-harness-client-event-id.ts:27-35`:
  - line 30 returns `crypto.randomUUID()` for a null discriminator;
  - otherwise it returns uuid v5 of `${sessionId}|${hookEventName}|${discriminator}` (`src/lib/helpers/common/to-uuid-v5.ts`, SHA-1, so a name of any length works).
  - The comments at 9–11 and 23–25 say "random, since it carries nothing stable to key on".
- **The nine hard-null hooks** in `src/lib/helpers/harness/map-claude-hook-event.ts`. All nine are confirmed on HEAD:

  | Hook | Lines | Payload fields (`src/lib/schemas.ts`) | Side effects beyond the row |
  |---|---|---|---|
  | `SessionEnd` | 490–508 | `reason?` (3673–3678) | `closesSession: true` |
  | `PermissionRequest` | 535–552 | `tool_name`, `tool_input` (3689–3695) | feeds `permissionPromptCount` (`compute-workbench-metrics.ts:215-216`) |
  | `PermissionDenied` | 555–579 | `tool_name`, `tool_input`, `reason?` (3696–3703) | none |
  | `Notification` | 596–607 | `notification_type` (3710–3715) | none |
  | `PreCompact` | 675–692 | `trigger`, `custom_instructions` (3729–3735) | start edge for `computeCompactionDurationMs` (`ingest-claude-hook-event.ts:195-219`, latest edge wins) |
  | `PostCompact` | 697–737 | `trigger`, `compact_summary?` (3736–3742) | transcript `SystemNote` (721–731); feeds `compactionCount` (`compute-workbench-metrics.ts:218-221`) |
  | `ConfigChange` | 761–778 | `source`, `file_path?` (3751–3757) | read by `load-workbench-disclosure.ts` |
  | `PostModelSwitch` | 781–796 | `from_model?`, `to_model` (3758–3764) | `updateSessionSettings` writes `model` |
  | `CwdChanged` | 800–815 | `old_cwd?`, `new_cwd` (3765–3771) | none |

- **The `?? null` fallbacks stay random.** These are:
  - `UserPromptSubmit` `prompt_id` (289);
  - `PostToolUse`/`Failure` `tool_use_id` (345);
  - `Stop` (414) and `StopFailure` (455);
  - `UserPromptExpansion` (515);
  - `PostToolBatch` (586).

  Current Claude Code always sends these keys. The tests at `map-claude-hook-event.test.ts:393` and `to-harness-client-event-id.test.ts:58` pin the fallback.
- **No hook carries a per-invocation id or timestamp.** Every hook gets:
  - `session_id`, `prompt_id` (within a turn), `transcript_path`, `cwd`, `permission_mode`;
  - `agent_id`/`agent_type` inside a sub-agent.

  The captured fixtures (`tests/unit/harness/claude-hook-fixtures.ts`, Claude Code 2.1.280) confirm this:
  - `PermissionRequest` (164) has `prompt_id` but no `tool_use_id`;
  - `SessionEnd` (116) has neither `prompt_id` nor `transcript_path`;
  - `PreCompact` (309), `PostCompact` (319), `ConfigChange` (340) and `CwdChanged` (350) all carry `prompt_id`.
  - There are no fixtures for `Notification`, `PermissionDenied` or `PostModelSwitch`.
- **Schemas are `.loose()`** (`schemas.ts:3577-3579`), so the parsed event keeps every field Claude Code sent, including `transcript_path`.
- **Unique index.** `assessment_session_event_client_event_idx` on `(assessmentId, clientEventId)` (`src/server/db/schema.ts:1578-1581`). `recordSessionEvents` inserts with `.onConflictDoNothing({ target: [assessmentId, clientEventId] })` (`record-session-events.ts:203-231`) and counts accepted versus duplicate.
- **The ingest transaction.** `src/server/services/harness/ingest-claude-hook-event.ts:342-455`:
  - 343 `ensureHarnessAgentSession`;
  - 356–358 `updateSessionSettings`, **ungated** on the insert;
  - 399 `recordSessionEvents`;
  - 408–422 transcript, gated on `acceptedCount > 0`;
  - 426–435 close, gated on `acceptedCount > 0 && closesSession && status !== Closed`;
  - 437–451 sub-agent patch and pending-edit rejection, both gated;
  - 457–459 rollup, gated.
- **The unconditional reopen.** `ensure-harness-agent-session.ts:232-253` sets a found `Closed` session to `Idle` with `closedAt: null` before any event is recorded. The comment gives the reason: a resumed session or a teammate's next message must reopen.
- **The session row has a transcript watermark.** `assessment_agent_session.last_message_at` (`schema.ts:1642`, nullable). `record-agent-transcript.ts:186` advances it to `GREATEST(existing, max occurredAt)` on every transcript write. That happens on `UserPromptSubmit`, `PostToolUse`/`Failure`, `Stop`, `StopFailure`, `SubagentStop` and `PostCompact`. `findHarnessAgentSession` selects the whole row, so the ingest already holds it under the advisory lock (`ensure-harness-agent-session.ts:216-223`).
- **Stale doc.** `docs/plans/own-harness/02-claude-code-hooks.md` §6 (118–126) still lists these hooks as random. Leave it: plan docs are history.

## Change

### 1. A content key for hooks with no natural key

The discriminator for the nine hooks becomes **the canonical JSON of the whole parsed hook, scoped by the session's `lastMessageAt`**.

- **Why the whole payload.** Nothing in it varies between deliveries: curl retries re-send the same bytes, and a second install gets an identical body. So nothing needs excluding, and there is no field list to drift when Claude Code adds fields.
- **Why the watermark.** It separates genuine repeats that have identical payloads, because real activity always lands in the transcript between them:
  - the same permission prompt asked again after the tool ran;
  - a second auto-compaction in one prompt;
  - a second `idle_prompt` after the candidate replied.

  Two deliveries of one hook see the same watermark, because none of the eight event-only hooks writes a transcript row.
- **`PostCompact` is the exception, keyed on content alone.** It writes a transcript note itself, so its first delivery advances the watermark its redelivery would read. Its `compact_summary` makes it unique anyway.
- **Canonical JSON uses `canonicalize`** (RFC 8785, already in the tree as an `inngest` dependency). Add it directly with `bun add canonicalize`. It sorts keys recursively, so key order can't change the id.

New pure helper `src/lib/helpers/harness/to-claude-hook-content-key.ts`:

```ts
type ClaudeHookContentKeyInput = {
  event: ClaudeHookEvent;
  /** The session's last transcript write, or null to key on the payload alone. */
  watermark: Date | null;
};

// A hook with no id of its own is keyed on everything it sent; the watermark
// separates a genuine repeat, since real activity always lands in the transcript first.
/** A deterministic discriminator for a Claude hook that carries no natural key. */
export function toClaudeHookContentKey({
  event,
  watermark,
}: ClaudeHookContentKeyInput): string {
  return `${watermark?.toISOString() ?? "-"}|${canonicalize(event)}`;
}
```

`toUuidV5` hashes the full name, so a long `compact_summary` is fine. The hook body is already capped by `HOOK_BODY_LIMIT_BYTES`.

### 2. Minimal mapper change

- **`MapClaudeHookEventInput`** (`map-claude-hook-event.ts:46-63`) gains one required field:

  ```ts
  /** The session's last transcript write, scoping the key of a hook with no natural key. */
  sessionLastMessageAt: Date | null;
  ```
- **Each of the nine cases** swaps `discriminator: null` for:
  - `toClaudeHookContentKey({ event, watermark: sessionLastMessageAt })`;
  - for `PostCompact`, `watermark: null`.

  Nothing else in the file moves. The `?? null` fallbacks stay as they are.
- **Callers:**
  - `ingest-claude-hook-event.ts:387-397` passes `sessionLastMessageAt: session.lastMessageAt`.
  - `harness-cli/commands/hook.ts:168-182` passes `null`. The CLI has no session row, and of the nine hooks it only registers `SessionEnd`.
- **Comments to update:**
  - `to-harness-client-event-id.ts:9-11`: random now means "a natural key an old client omitted".
  - the schema comment at `schemas.ts:3688`: "each is keyed by content".

### 3. Closing hooks never reopen, and the close runs on a duplicate

- **`ensureHarnessAgentSession`** gains `reopenClosed?: boolean`, defaulting to `true`. The one input type is `EnsureHarnessAgentSessionInput` (`ensure-harness-agent-session.ts:24-28`).
  - When it is `false`, a found `Closed` session is returned as is, through `bindHarnessAgentSession`.
  - `ingestTelemetryBatch` is unchanged and keeps the default.
- **`ingestClaudeHookEvent`** passes `reopenClosed: false` for `SessionEnd` and `SubagentStop`. Use a file-local `CLOSING_HOOK_EVENTS` constant beside `TURN_END_HOOK_EVENTS`.
- **The close at 426–435 drops `ingest.acceptedCount > 0`.** It keeps `mapped.closesSession && status !== Closed`. The outcomes:

  | Case | Before | After |
  |---|---|---|
  | Redelivered `SubagentStop` | child reopened, close skipped, left `Idle` | child stays `Closed`, first `closedAt` kept |
  | Redelivered `SessionEnd` (now keyed) | would be the same bug | stays `Closed` |
  | Resume with no activity, then exit (`SessionEnd` content and watermark identical, so its event dedups) | — | the resume's `SessionStart` reopened it, so the close runs and the session ends `Closed` |
  | First `SessionEnd` | closes | closes |

- **Update the comment at `ensure-harness-agent-session.ts:232-233`:** a closing hook never reopens.

### What stays as is (document in the PR)

- **Identical genuine repeats with no activity between them collapse.** For example, two `idle_prompt` notifications with no reply in between, or two `PostCompact`s with no summary. One row is the right answer for both.
- **A redelivery that straddles a transcript write isn't caught.** This happens when a timed-out `PermissionRequest` retry lands after the tool's `PostToolUse`. It needs a >3 s ingest and a command transport, so it is accepted.
- **`updateSessionSettings` stays ungated.** A `PostModelSwitch` redelivered after a later switch could write the older model back. That needs two switches within curl's retry window, so it is accepted. Gating it on `acceptedCount` would lose the `permission_mode`/`effort` that any hook carries.
- **A teammate `SubagentStop` over several turns** still collides on `${agent_id}:turn`. That existing limit is out of scope.

## Schema changes

None. The unique index already exists. There is no migration.

## Files added / changed

| File | Change |
|---|---|
| `package.json`, `bun.lock` | `bun add canonicalize` |
| `src/lib/helpers/harness/to-claude-hook-content-key.ts` | **new**, pure |
| `src/lib/helpers/harness/map-claude-hook-event.ts` | `sessionLastMessageAt` input; nine discriminators |
| `src/lib/helpers/harness/to-harness-client-event-id.ts` | comments only |
| `src/lib/schemas.ts` | comment at 3688 only |
| `src/server/services/harness/ensure-harness-agent-session.ts` | `reopenClosed` input |
| `src/server/services/harness/ingest-claude-hook-event.ts` | pass `sessionLastMessageAt` and `reopenClosed`; close no longer gated on accepted |
| `harness-cli/commands/hook.ts` | pass `sessionLastMessageAt: null` (skip if B5 Option A landed) |
| `tests/unit/harness/to-claude-hook-content-key.test.ts` | **new** |
| `tests/unit/harness/map-claude-hook-event.test.ts` | `sessionLastMessageAt` in `map()`; new cases |

## Verification

1. **`tests/unit/harness/to-claude-hook-content-key.test.ts`** (new):
   - the same event with keys in a different order gives the same key;
   - a different watermark gives a different key;
   - a null watermark is stable, and differs from any dated one;
   - a changed nested field (`tool_input.command`) gives a different key.
2. **`tests/unit/harness/map-claude-hook-event.test.ts`.** `map()` (72–91) gains a `sessionLastMessageAt` option, defaulting to `null`. New cases:
   - "a redelivered `<hook>` maps to the same client event id", once for each of the nine hooks, using the existing fixtures or the inline events at 474, 485, 514, 566, 579, 615, 625 and 642;
   - "a permission prompt after new transcript activity gets a new id": same event, different `sessionLastMessageAt`;
   - "a PostCompact ignores the watermark": same event, two watermarks, same id;
   - "two PostCompacts with different summaries get different ids".
   - The existing 393 ("not deterministically keyed") stays green, because the fallbacks are untouched.
3. **`tests/unit/harness/to-harness-client-event-id.test.ts`** is unchanged. All four cases stay green.
4. **`bun run check`** (includes `harness:check`, which compiles the CLI caller).
5. **Manual (ask the user to run the stack; agents never start servers).** Use an own-harness assessment on the **one-liner with `transport=command`**, or a committed one with an extra push install. Then run:
   ```sh
   # replay one captured hook body twice
   curl -s -X POST "$ORIGIN/api/harness/hooks/claude-code" -H "Authorization: Bearer $PUSH" \
     -H 'Content-Type: application/json' --data-binary @permission-request.json
   ```
   - [ ] Two posts of the same `PermissionRequest` body leave one `agent_permission_requested` row: `select count(*) from assessment_session_event where assessment_id = … and kind = 'agent_permission_requested'`.
   - [ ] Replaying a `SessionEnd` body after the session closed leaves `status = 'closed'` and the original `closed_at`, with one `agent_session_closed` row.
   - [ ] Replaying a `SubagentStop` body leaves the child `closed`, not `idle`.
   - [ ] A real Claude session with one approved permission, a second prompt that triggers the same permission, and `/compact` twice shows 2 permission rows and 2 completed compactions on the metrics panel.

## Decisions

- **D-B2-1: the content key, the watermark, or both?**
  - A pure content hash collapses genuine repeats: the same permission asked twice in a prompt, and every `idle_prompt`.
  - A watermark alone would key every hook on "last activity", which is also wrong.
  - **Recommendation:** use both, with `PostCompact` on content only.
- **D-B2-2: key the `?? null` fallbacks by content too?** The watermark breaks for the transcript-writing hooks (`UserPromptSubmit`, `PostToolUse`, `Stop`), and no current Claude Code omits these ids. **Recommendation:** no. Leave them random.
- **D-B2-3: add `canonicalize`, or hand-roll a sorted stringify?** The repo rule prefers established packages, and this one is already in the tree. **Recommendation:** `bun add canonicalize`.
- **D-B2-4: should the close stay gated on `acceptedCount`?** The gate existed to avoid restamping `closedAt`. The status guard already does that, once closing hooks stop reopening. **Recommendation:** drop the gate.
- **D-B2-5: dedupe old duplicate rows?** They can't be told apart from genuine repeats, and all the affected counts are small. **Recommendation:** no backfill.
