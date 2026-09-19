# 05a — Copilot provenance

## Goal

A candidate on GitHub Copilot (VS Code or the Copilot CLI) takes an own-harness assessment through the **existing** Claude Code one-liner — Copilot reads `.claude/settings.json`/`.claude/settings.local.json`, supports `http` hooks, and posts Claude-shaped payloads — and the session is recorded as `provider: copilot` rather than `claude_code`. No new route, no new mapper, no new setup script: this PR only adds provenance and the enum value it needs.

## Depends on

- 01 (harness source, push/setup tokens, `/api/harness` routes, `harnessAuthMiddleware`).
- 02 (`POST /api/harness/hooks/claude-code`, `map-claude-hook-event.ts`, `ingest-claude-hook-event.ts`, the `.claude/settings.local.json` setup script).
- Existing: `AgentProviderKind` in `src/lib/enums/workbench.ts`, `agentProviderEnum` in `src/server/db/schema.ts`, `to-session-event-payload-entries.ts` for the recruiter event log.

---

### 1. Why Copilot needs no adapter

Copilot in VS Code and the Copilot CLI read the same `.claude/settings*.json` hook files, honor `http` hooks, and emit the same PascalCase event names and snake_case fields Claude Code does (VS Code ignores matchers). The doc 02 one-liner therefore already captures Copilot end to end. What this PR decides is **provenance**: a session driven by Copilot must not be mislabeled `claude_code` on the recruiter surface. The vendor facts above were verified on 2026-09-18 and must be re-verified, with fixtures captured from both Copilot surfaces, before this PR ships.

### 2. Provenance by User-Agent

`POST /api/harness/hooks/claude-code` reads the request `User-Agent` and resolves the provider before ingest:

- A new pure helper `src/lib/helpers/harness/detect-hook-provider.ts` — `detectHookProvider(userAgent: string | undefined): AgentProviderKind` — matches the Copilot UA substring(s) confirmed from the captured fixtures and returns `AgentProviderKind.Copilot`; anything else returns `AgentProviderKind.ClaudeCode`. Pure and unit-tested, so a UA string Copilot changes later fails one focused test rather than silently mislabeling.
- The route computes `const provider = detectHookProvider(c.req.header("User-Agent"))` and passes it into `ingestClaudeHookEvent`. The reply stays `{}`/200 and nothing else on the route changes.

### 3. Threading the provider (provider-only parameterization)

This PR does the minimal parameterization; the full mapper-injection generalization is deferred to [05b](05b-cursor.md).

- `src/lib/helpers/harness/map-claude-hook-event.ts`: add `provider: AgentProviderKind` to `MapClaudeHookEventInput` and stamp it onto the `agent_session_started` payload instead of the hardcoded `AgentProviderKind.ClaudeCode` literal.
- `src/server/services/harness/ingest-claude-hook-event.ts`: add `provider: AgentProviderKind` to `IngestClaudeHookEventInput`, pass it into `ensureHarnessAgentSession({ session: { provider, … } })` and into `mapClaudeHookEvent`. `ensureHarnessAgentSession` already accepts `provider`, so no change there.

### 4. Field aliases, only if fixtures differ

Fixtures are captured from **both** Copilot surfaces. Where a field name differs from Claude's, the affected `claudeHookEventSchema` member in `src/lib/schemas.ts` gains an optional alias — the members are already `.loose()`, so an added field never yields a 400. A second route is never introduced. If the fields match Claude's exactly, `schemas.ts` is untouched.

### 5. Labels and the event log

- `src/lib/constants/workbench.ts` gains `AGENT_PROVIDER_LABELS: Record<AgentProviderKind, string>` (`ClaudeCode → "Claude Code"`, `Copilot → "Copilot"`), the single source of truth every later adapter and doc 06 extends.
- `src/lib/helpers/workbench/to-session-event-payload-entries.ts` humanizes the `provider` value through `AGENT_PROVIDER_LABELS` so the recruiter event log stops printing a raw `copilot`.

### 6. Candidate connect card

`src/app/dashboard/(shell)/assessments/[assessmentId]/components/own-harness-section.tsx` gains a small provider picker, modeled as a discriminated selection so later adapters slot in. Copilot and Claude Code share the same `/setup/claude-code` one-liner (Copilot reads Claude settings), so for these two the picker only switches the surrounding copy — the route segment stays `claude-code`.

## Schema changes

```ts
// src/server/db/schema.ts
export const agentProviderEnum = pgEnum("agent_provider", [
  "claude_code",
  "copilot",
]);
```

Twin `AgentProviderKind.Copilot = "copilot"` in `src/lib/enums/workbench.ts`, identical string, same change.

> After editing `schema.ts`, tell the user to run `bun run db:generate` then `bun run db:migrate`. Never run them, and never edit `src/server/db/migrations/`.

## Files added / changed

| File | Change |
|---|---|
| `src/server/db/schema.ts` | `copilot` in `agentProviderEnum` |
| `src/lib/enums/workbench.ts` | `AgentProviderKind.Copilot` |
| `src/lib/helpers/harness/detect-hook-provider.ts` | **new** — User-Agent → `AgentProviderKind` |
| `src/lib/helpers/harness/map-claude-hook-event.ts` | `provider` on the input, stamped on `agent_session_started` |
| `src/server/services/harness/ingest-claude-hook-event.ts` | `provider` on the input, threaded to session + mapper |
| `server/routes/harness.ts` | `/hooks/claude-code` computes provider from the User-Agent |
| `src/lib/schemas.ts` | Optional Copilot field aliases **only if fixtures differ** |
| `src/lib/constants/workbench.ts` | `AGENT_PROVIDER_LABELS` |
| `src/lib/helpers/workbench/to-session-event-payload-entries.ts` | Humanize `provider` through the labels |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/own-harness-section.tsx` | Provider picker (Claude Code + Copilot share the one-liner) |
| `tests/unit/harness/copilot-hook-fixtures.ts`, `detect-hook-provider.test.ts` | **new** |

## Key decisions

- Copilot is captured by the Claude Code route through the shared settings file; only provenance is added.
- Provenance is a pure, tested `User-Agent` helper, so a UA change is a one-test failure, not silent mislabeling.
- Only the `provider` is parameterized here; the mapper-injection generalization waits for the first real mapper in 05b.
- `AGENT_PROVIDER_LABELS` is introduced now as the one place provider strings become English.

## Rejected alternatives

- A second `/hooks/copilot` route: the payloads are Claude-shaped, so a route would duplicate ingest for no gain; differences are absorbed as optional schema aliases.
- Labeling every shared-route session `claude_code`: loses a real provenance signal the recruiter surface can honestly show, and the UA distinction is cheap.

## Verification

1. Re-verify the Copilot hook facts against current docs; capture fixtures from VS Code and the Copilot CLI and pin both versions in the fixtures file header.
2. `bun run check` passes.
3. Vitest: `detectHookProvider` returns `Copilot` for the real Copilot UAs and `ClaudeCode` otherwise; a Copilot fixture maps to the Claude-shaped rows with `provider: copilot`.
4. Manual, with the user's running stack: one session from VS Code and one from the Copilot CLI through the shared one-liner; confirm the session row's provider is `copilot`, the events and transcript match the Claude Code shape, and the event log renders "Copilot".

## Open questions

- Whether Copilot should be told apart at all — resolved for now: **yes, by User-Agent**. Revisit only if the UA proves unstable, in which case fall back to a "captured via Claude-compatible hooks" label.
- Whether the Copilot CLI and VS Code send distinguishable UAs, or only a shared Copilot marker.
