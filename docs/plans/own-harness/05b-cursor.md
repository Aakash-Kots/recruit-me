# 05b — Cursor adapter

## Goal

A Cursor candidate installs Cursor's own `.cursor/hooks.json` through a one-liner and every prompt, tool call and reply lands in the same tables as Claude Code, mapped on the server. This is the first harness whose wire shape genuinely differs from Claude's, so it also carries the **generalization** of the ingest pipeline that every remaining adapter (05c, 05d) depends on.

## Depends on

- 01 (harness source, push/setup tokens, `harnessAuthMiddleware`, `rateLimitByAssessment`, `harnessHookRateLimiter`, `HOOK_BODY_LIMIT_BYTES`).
- 02 (the mapper output contract `MappedClaudeHookEvent`, `ingest-claude-hook-event.ts`, `to-harness-client-event-id.ts`, `to-cwd-relative-path.ts`, `to-stored-prompt-text.ts`, the command-hook transport in `render-claude-setup-script.ts`).
- 05a (`AGENT_PROVIDER_LABELS`, `provider` already threaded through the mapper and ingest, the connect-card picker).

---

### 1. The generalization (folded in here)

The merged pipeline is Claude-only in three places; this PR makes it provider-neutral without changing Claude behavior:

- **Rename** `src/server/services/harness/ingest-claude-hook-event.ts` → `ingest-harness-hook-event.ts`, export `ingestHarnessHookEvent`. Update the one caller in `server/routes/harness.ts`.
- **Inject the mapper and provider** instead of the hardcoded `mapClaudeHookEvent` import and `AgentProviderKind.ClaudeCode` literal. Each route hands the ingest service its mapper and provider; the service stays responsible for the transaction, ordinal offset, session close and rollup.
- **Generalize the turn correlator.** `computeStopMetrics` today reconstructs the prompt's `clientEventId` from `prompt_id`. Model the correlator as a small per-provider strategy passed alongside the mapper: Claude keys on `prompt_id`; Cursor keys on `conversation_id` + `generation_id`. The wall-time and tool-count logic is unchanged.
- **Widen `toHarnessClientEventId`.** Its `hookEventName` param is typed `ClaudeHookEventName`; widen to a union of the per-harness event-name enums (or a shared string key) so each adapter's events dedup on their own natural keys.
- **Rename the output type** `MappedClaudeHookEvent` → `MappedHarnessHookEvent` in `src/lib/types/harness.ts` (still `{ sessionEvents, transcriptEntries, closesSession }`); `map-claude-hook-event.ts` returns it unchanged.

The existing Claude mapper and ingest tests must pass **unchanged** after this refactor — that is the regression gate.

### 2. Verified hook facts (re-verify before implementing)

Cursor reads `.cursor/hooks.json`, supports `command` and `prompt` hook types only (**no `http`**), and uses lowerCamelCase event names. Verified 2026-09-18; re-verify and capture fixtures first.

### 3. The Cursor mapper

`src/lib/helpers/harness/map-cursor-hook-event.ts`, pure, returning `MappedHarnessHookEvent`:

| Cursor event | Session events | Transcript rows |
|---|---|---|
| `sessionStart` | `agent_session_started { provider: cursor }` | — |
| `beforeSubmitPrompt.prompt` | `prompt_submitted` | `user` / `user_prompt` via `toStoredPromptText` |
| `postToolUse.{tool_name, tool_input, tool_output, duration}` | `agent_tool_used` with a real `durationMs` | `assistant` / `tool_use` then `tool` / `tool_result` |
| `afterAgentResponse.text` | `assistant_text` and `agent_turn_completed`, correlated by `conversation_id` + `generation_id` | `assistant` / `assistant_text` then `system` / `turn_result` |
| `sessionEnd` | `agent_session_closed` (`closesSession: true`) | — ; session status → `closed` |

`workspace_roots[0]` is the working directory for `toCwdRelativePath`. Redaction (`toStoredPromptText`, tool-detail redaction, sensitive-`Read` suppression) runs at the mapper edge exactly as the Claude mapper does. `durationMs` on tools is real here, unlike Claude's zero, because Cursor's `postToolUse` carries `duration`.

### 4. Enums, schema, route, setup

- **Enums** (`src/lib/enums/harness.ts`): `CursorHookEventName`, plus any Cursor-specific source/error enums the fixtures reveal.
- **Schema** (`src/lib/schemas.ts`): `cursorHookEventSchema`, a discriminated union on the event name, every member `.loose()`; an unknown event is a 200 no-op, mirroring the Claude route's validator failure hook.
- **Route** (`server/routes/harness.ts`): `POST /api/harness/hooks/cursor` and `GET /api/harness/setup/cursor`, reusing `harnessAuthMiddleware`, `bodyLimit(HOOK_BODY_LIMIT_BYTES)`, `rateLimitByAssessment(harnessHookRateLimiter)`, the 200-on-bad-body validator, and the subagent drop. The hook route calls `ingestHarnessHookEvent` with the Cursor mapper, `AgentProviderKind.Cursor`, and the Cursor correlator.
- **Setup** (`server/lib/helpers/harness/render-cursor-setup-script.ts`): writes `.cursor/hooks.json` using the **command** transport (`head -c 1000000 | curl -sS --max-time 3 --retry 2 --data-binary @- …`), since Cursor has no `http` type. Reuse the command-hook shape from `render-claude-setup-script.ts`; refuse to overwrite an existing file and exclude it through `.git/info/exclude`, as doc 02 does.

### 5. Candidate connect card

Add the Cursor option to the `own-harness-section.tsx` picker, switching the setup route segment to `cursor` and the copy to Cursor.

## Schema changes

```ts
// src/server/db/schema.ts
export const agentProviderEnum = pgEnum("agent_provider", [
  "claude_code",
  "copilot",
  "cursor",
]);
```

Twin `AgentProviderKind.Cursor = "cursor"` in `src/lib/enums/workbench.ts`, same change.

> After editing `schema.ts`, tell the user to run `bun run db:generate` then `bun run db:migrate`. Never run them, and never edit `src/server/db/migrations/`.

## Files added / changed

| File | Change |
|---|---|
| `src/server/services/harness/ingest-claude-hook-event.ts` → `ingest-harness-hook-event.ts` | Renamed, parameterized by mapper + provider + correlator |
| `src/lib/types/harness.ts` | `MappedClaudeHookEvent` → `MappedHarnessHookEvent` |
| `src/lib/helpers/harness/to-harness-client-event-id.ts` | Widen `hookEventName` beyond `ClaudeHookEventName` |
| `src/lib/helpers/harness/map-cursor-hook-event.ts` | **new** — pure mapper |
| `src/lib/enums/harness.ts` | `CursorHookEventName` (+ any source/error enums) |
| `src/lib/schemas.ts` | `cursorHookEventSchema` union |
| `server/routes/harness.ts` | `POST /hooks/cursor`, `GET /setup/cursor`; Claude route now calls `ingestHarnessHookEvent` |
| `server/lib/helpers/harness/render-cursor-setup-script.ts` | **new** — writes `.cursor/hooks.json`, command transport |
| `src/server/db/schema.ts`, `src/lib/enums/workbench.ts` | `cursor` provider value (twin) |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/own-harness-section.tsx` | Cursor picker option |
| `tests/unit/harness/cursor-hook-fixtures.ts`, `map-cursor-hook-event.test.ts` | **new** |

## Key decisions

- The generalization ships with the first adapter that needs it, not as a standalone refactor, so it is exercised by real Cursor rows immediately and the Claude tests are the regression gate.
- The correlator is a per-provider strategy, so Cursor's two-key correlation and Claude's `prompt_id` share one `computeStopMetrics`.
- Cursor uses the command transport because it has no `http` hook type; the transport already exists from doc 02.
- Tool `durationMs` is real for Cursor, since its `postToolUse` reports duration.

## Rejected alternatives

- A standalone generalization PR with no new caller: churn with no behavior change and no new coverage; folding it into Cursor proves it against real data.
- Coercing Cursor into the Claude schema on the client: the client is a shell hook; coercion belongs on the server where it is testable.

## Verification

1. Re-verify Cursor's hook docs; capture fixtures and pin the Cursor version in the fixtures header.
2. `bun run check` passes, including `daemon:check` if any bundled `src/lib` helper moved.
3. Vitest: one mapper test per Cursor event; correlator edge cases (missing `generation_id`, reused `generation_id`); id determinism for keyed events; cwd-relative paths incl. a path outside the worktree; redaction byte-equality. **Regression:** the existing Claude mapper + ingest tests pass unchanged against the renamed, parameterized service.
4. Manual, with the user's running stack: run the Cursor one-liner in a fresh clone, drive one session with a prompt, a tool call and a failing tool, end it. Confirm the session row (`provider: cursor`), events, transcript ordinals, real tool durations, rollup, pending prompt, and the recruiter transcript viewer.

## Open questions

- Whether Cursor's `generation_id` is stable across a retried generation; the correlator tests must cover reuse.
- Whether Cursor's `prompt` hook type carries anything the `command` transport does not, and whether it is worth using.
