# 05c — Codex adapter

## Goal

A Codex candidate installs `.codex/hooks.json` through a one-liner and their session lands in the same tables. Codex emits PascalCase, Claude-shaped events, so the mapping is doc 02's with the turn correlator swapped from `prompt_id` to `turn_id`. It rides on the pipeline generalized in [05b](05b-cursor.md).

## Depends on

- 01, 02 (the mapper contract, `ingest-harness-hook-event.ts`, the shared helpers).
- 05b (the parameterized `ingestHarnessHookEvent`, the per-provider correlator strategy, the widened `toHarnessClientEventId`, `MappedHarnessHookEvent`).

---

### 1. Verified hook facts (re-verify before implementing)

Codex reads `.codex/hooks.json` and emits PascalCase Claude-shaped events, with `turn_id` as the turn correlator instead of `prompt_id`. Verified 2026-09-18; re-verify and capture fixtures first. **Open until fixtures:** whether Codex supports `http` hooks or only `command` — the setup renderer writes whichever the docs support at implementation time, reusing the transport helpers from doc 02.

### 2. The mapper

Because Codex is Claude-shaped, the mapper is the Claude mapper with the correlator swapped. Given 05b's per-provider correlator strategy, express this as configuration passed to the shared path rather than a copy — do not add a wrapper that only forwards. Where a genuine per-event divergence exists, `src/lib/helpers/harness/map-codex-hook-event.ts` holds it; otherwise the Claude mapper is reused with `provider: AgentProviderKind.Codex` and the `turn_id` correlator. The event/transcript row shapes match doc 02's Claude table exactly.

### 3. Enums, schema, route, setup

- **Enums** (`src/lib/enums/harness.ts`): `CodexHookEventName` only if the names diverge from `ClaudeHookEventName`; if identical, reuse it.
- **Schema** (`src/lib/schemas.ts`): `codexHookEventSchema` accepting `turn_id` where the correlator reads it. Claude's members are already `.loose()`, so extra fields never 400; add `turn_id` explicitly on the correlated events.
- **Route** (`server/routes/harness.ts`): `POST /api/harness/hooks/codex`, `GET /api/harness/setup/codex`, same middleware, body limit, rate limiter, 200-on-bad-body validator and subagent drop; the hook route calls `ingestHarnessHookEvent` with the Codex mapper, `AgentProviderKind.Codex`, and the `turn_id` correlator.
- **Setup** (`server/lib/helpers/harness/render-codex-setup-script.ts`): writes `.codex/hooks.json` with whichever transport (`http` or `command`) the fixtures confirm, refusing to overwrite and excluding through `.git/info/exclude`.

### 4. Candidate connect card

Add the Codex option to the `own-harness-section.tsx` picker.

## Schema changes

```ts
// src/server/db/schema.ts
export const agentProviderEnum = pgEnum("agent_provider", [
  "claude_code",
  "copilot",
  "cursor",
  "codex",
]);
```

Twin `AgentProviderKind.Codex = "codex"` in `src/lib/enums/workbench.ts`, same change.

> After editing `schema.ts`, tell the user to run `bun run db:generate` then `bun run db:migrate`. Never run them, and never edit `src/server/db/migrations/`.

## Files added / changed

| File | Change |
|---|---|
| `src/server/db/schema.ts`, `src/lib/enums/workbench.ts` | `codex` provider value (twin) |
| `src/lib/enums/harness.ts` | `CodexHookEventName` only if names diverge |
| `src/lib/schemas.ts` | `codexHookEventSchema` accepting `turn_id` |
| `src/lib/helpers/harness/map-codex-hook-event.ts` | **new** only if Codex diverges beyond the correlator |
| `server/routes/harness.ts` | `POST /hooks/codex`, `GET /setup/codex` |
| `server/lib/helpers/harness/render-codex-setup-script.ts` | **new** — writes `.codex/hooks.json` |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/own-harness-section.tsx` | Codex picker option |
| `tests/unit/harness/codex-hook-fixtures.ts`, `map-codex-hook-event.test.ts` | **new** |

## Key decisions

- Codex reuses the Claude mapper through the correlator strategy from 05b rather than duplicating it, since only the correlator differs.
- The transport is decided from fixtures at implementation time, not assumed.

## Rejected alternatives

- A full copy of the Claude mapper for Codex: it would drift from the original for a one-field difference.
- A second correlator implementation: 05b already models the correlator as per-provider strategy.

## Verification

1. Re-verify Codex's hook docs; capture fixtures and pin the Codex version.
2. `bun run check` passes.
3. Vitest: one mapper test per event; missing `turn_id` records zeroed stop metrics; id determinism; redaction byte-equality.
4. Manual, with the user's running stack: run the Codex one-liner, drive one session with a prompt, a tool call and a failing tool, end it. Confirm the session row (`provider: codex`), events, transcript ordinals, rollup and the recruiter transcript viewer.

## Open questions

- Which of Codex's hook types exist at implementation time (`http` vs `command` only).
- Whether Codex's event names match `ClaudeHookEventName` or need their own enum.
