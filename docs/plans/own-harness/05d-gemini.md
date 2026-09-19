# 05d — Gemini adapter

## Goal

A Gemini CLI candidate installs hooks through `.gemini/settings.json` and their session lands in the same tables. Gemini's lifecycle brackets a turn with `BeforeAgent`/`AfterAgent` rather than a single `Stop`, so this is the most structurally different mapping in the series. It rides on the pipeline generalized in [05b](05b-cursor.md).

## Depends on

- 01, 02 (the mapper contract, `ingest-harness-hook-event.ts`, the shared helpers).
- 05b (the parameterized `ingestHarnessHookEvent`, the per-provider correlator strategy, `MappedHarnessHookEvent`).

---

### 1. Verified hook facts (re-verify before implementing)

Gemini CLI reads `.gemini/settings.json` with `BeforeAgent`, `AfterAgent`, `BeforeTool` and `AfterTool`. `BeforeAgent` carries the prompt and bounds the turn's start; `AfterAgent` bounds its end and carries the response; `AfterTool` maps to the tool rows. Verified 2026-09-18; re-verify and capture fixtures first, paying attention to whether a turn id correlates `BeforeAgent`/`AfterAgent` and whether http hooks are supported.

### 2. The mapper

`src/lib/helpers/harness/map-gemini-hook-event.ts`, pure, returning `MappedHarnessHookEvent`:

| Gemini event | Session events | Transcript rows |
|---|---|---|
| `BeforeAgent` | `agent_session_started` (if new) and `prompt_submitted` | `user` / `user_prompt` via `toStoredPromptText` |
| `BeforeTool` | — (or a no-op; tool rows are written at `AfterTool`) | — |
| `AfterTool` | `agent_tool_used` | `assistant` / `tool_use` then `tool` / `tool_result` |
| `AfterAgent` | `assistant_text` and `agent_turn_completed`, correlated to the `BeforeAgent` that opened the turn | `assistant` / `assistant_text` then `system` / `turn_result` |

The turn is bracketed by `BeforeAgent`/`AfterAgent`, so the correlator strategy from 05b keys the stop metrics on the Gemini turn id (or, absent one, the most recent open `BeforeAgent` for the session). Redaction runs at the mapper edge as elsewhere. Session close: Gemini has no explicit `SessionEnd` in this set, so the session is left to the idle path or an explicit end event if the fixtures reveal one — decided from fixtures.

### 3. Enums, schema, route, setup

- **Enums** (`src/lib/enums/harness.ts`): `GeminiHookEventName`.
- **Schema** (`src/lib/schemas.ts`): `geminiHookEventSchema`, discriminated union, every member `.loose()`; unknown event → 200 no-op.
- **Route** (`server/routes/harness.ts`): `POST /api/harness/hooks/gemini`, `GET /api/harness/setup/gemini`, same middleware, body limit, rate limiter, validator and subagent drop; the hook route calls `ingestHarnessHookEvent` with the Gemini mapper, `AgentProviderKind.Gemini`, and the Gemini correlator.
- **Setup** (`server/lib/helpers/harness/render-gemini-setup-script.ts`): writes `.gemini/settings.json` with the confirmed transport, refusing to overwrite and excluding through `.git/info/exclude`.

### 4. Candidate connect card

Add the Gemini option to the `own-harness-section.tsx` picker.

## Schema changes

```ts
// src/server/db/schema.ts
export const agentProviderEnum = pgEnum("agent_provider", [
  "claude_code",
  "copilot",
  "cursor",
  "codex",
  "gemini",
]);
```

Twin `AgentProviderKind.Gemini = "gemini"` in `src/lib/enums/workbench.ts`, same change.

> After editing `schema.ts`, tell the user to run `bun run db:generate` then `bun run db:migrate`. Never run them, and never edit `src/server/db/migrations/`.

## Files added / changed

| File | Change |
|---|---|
| `src/server/db/schema.ts`, `src/lib/enums/workbench.ts` | `gemini` provider value (twin) |
| `src/lib/enums/harness.ts` | `GeminiHookEventName` |
| `src/lib/schemas.ts` | `geminiHookEventSchema` union |
| `src/lib/helpers/harness/map-gemini-hook-event.ts` | **new** — pure mapper, Before/After bracketing |
| `server/routes/harness.ts` | `POST /hooks/gemini`, `GET /setup/gemini` |
| `server/lib/helpers/harness/render-gemini-setup-script.ts` | **new** — writes `.gemini/settings.json` |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/own-harness-section.tsx` | Gemini picker option |
| `tests/unit/harness/gemini-hook-fixtures.ts`, `map-gemini-hook-event.test.ts` | **new** |

## Key decisions

- The turn is reconstructed from the `BeforeAgent`/`AfterAgent` bracket through the 05b correlator strategy, not a single stop event.
- `BeforeTool` writes no rows; tool rows land at `AfterTool` where the output exists, matching the Claude "write at result time" rule.

## Rejected alternatives

- Emitting a tool row at `BeforeTool` and patching it at `AfterTool`: two writes for one tool call, and the output is only present at the end.
- Treating each `AfterAgent` as a session close: it ends a turn, not the session.

## Verification

1. Re-verify Gemini's hook docs; capture fixtures and pin the Gemini CLI version.
2. `bun run check` passes.
3. Vitest: the Before/After turn bracketing, including a turn with tools between them; a turn missing its `AfterAgent`; id determinism; redaction byte-equality.
4. Manual, with the user's running stack: run the Gemini one-liner, drive one session with a prompt, a tool call and a failing tool, end it. Confirm the session row (`provider: gemini`), events, transcript ordinals, rollup and the recruiter transcript viewer.

## Open questions

- Whether Gemini exposes a turn id correlating `BeforeAgent`/`AfterAgent`, or whether the mapper must pair them by session and recency.
- Whether an explicit session-end event exists, or sessions rely on the idle path.
- Whether Gemini supports http hooks or only commands.
