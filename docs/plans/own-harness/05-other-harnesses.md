# 05 — Other harnesses (umbrella)

## Goal

Candidates on Copilot, Cursor, Codex or Gemini get agent capture through their harness's own hook system, each through a thin adapter that maps its payloads into the same rows doc 02 produces. Each adapter is its own PR with its own migration; this doc is the umbrella that states the shared shape, the sequence, and the rejected API-key gateway. The per-adapter detail lives in the sub-docs.

## Sub-docs and sequence

| PR | Doc | What ships |
|---|---|---|
| 05a | [05a-copilot.md](05a-copilot.md) | Copilot provenance via `User-Agent` on the existing Claude route; `copilot` enum value; provider labels. No new route or mapper. |
| 05b | [05b-cursor.md](05b-cursor.md) | Cursor adapter (first real mapper) — folds in the ingest generalization every later adapter needs. |
| 05c | [05c-codex.md](05c-codex.md) | Codex adapter — Claude-shaped events with a `turn_id` correlator. |
| 05d | [05d-gemini.md](05d-gemini.md) | Gemini adapter — `Before/After` turn bracketing. |

Copilot is first because it is nearly free (it reuses the Claude route). Cursor is second because it is the first harness whose wire shape differs, so it carries the generalization; Codex and Gemini then ride on that generalized pipeline.

## Depends on

- 01 (harness source, push and setup tokens, `/api/harness` routes, `harnessAuthMiddleware`, `rateLimitByAssessment`, `harnessHookRateLimiter`, `HOOK_BODY_LIMIT_BYTES`).
- 02 (the mapper output contract, `ingest-claude-hook-event.ts`, `to-harness-client-event-id.ts`, `to-cwd-relative-path.ts`, `to-stored-prompt-text.ts`, `render-claude-setup-script.ts` and its command transport).
- Existing: the `agent_provider` pgEnum in `src/server/db/schema.ts` and `AgentProviderKind` in `src/lib/enums/workbench.ts`.

## Contract as merged in 01–02 (correct these facts, not the earlier draft)

An earlier draft of this doc described the doc-02 pipeline inaccurately. The merged code is:

- The mapper `src/lib/helpers/harness/map-claude-hook-event.ts` returns `MappedClaudeHookEvent = { sessionEvents, transcriptEntries, closesSession: boolean }` (`src/lib/types/harness.ts`) — **not** `sessionPatch`. The session status/`closedAt` mutation lives in the ingest service, gated on `closesSession`.
- The ingest service is `src/server/services/harness/ingest-claude-hook-event.ts`, function `ingestClaudeHookEvent`. It is **hardcoded to Claude** today (direct `mapClaudeHookEvent` import, `AgentProviderKind.ClaudeCode` literal). 05a threads a `provider` through it; 05b renames it to `ingest-harness-hook-event.ts` and parameterizes it by mapper + provider + correlator.
- `AgentProviderKind` and `agentProviderEnum` currently hold exactly one value, `claude_code`. Each adapter PR adds one value to **both**, same change, then the user runs `bun run db:generate` and `bun run db:migrate`.
- No provider→label map exists yet. 05a introduces `AGENT_PROVIDER_LABELS` in `src/lib/constants/workbench.ts` and humanizes the provider in `to-session-event-payload-entries.ts`. The recruiter provider **badge** and coverage wording are doc 06, not here.

Reusable as-is (provider-agnostic): `toCwdRelativePath`, `toStoredPromptText`, `ensureHarnessAgentSession` (already takes `provider`), `authenticateHarness` and token mint/exchange, and the whole `recordSessionEvents` / `recordAgentTranscript` / `recordWorkbenchPrompts` / `sendWorkbenchMetricsRollup` downstream.

## Shared shape every adapter follows

- One `POST /api/harness/hooks/<harness>` and one `GET /api/harness/setup/<harness>` in `server/routes/harness.ts`, reusing `harnessAuthMiddleware`, the body limit, the rate limiter, the **200-on-bad-body** validator, and the subagent drop. The reply is always `{}`/200; ingest faults are swallowed to 200. (Copilot is the exception: it reuses the Claude route.)
- A pure mapper `src/lib/helpers/harness/map-<harness>-hook-event.ts` returning `MappedHarnessHookEvent` (renamed from `MappedClaudeHookEvent` in 05b), living in `src/lib` so doc 03's CLI can bundle it, with redaction at the edge.
- A `<harness>HookEventSchema` discriminated union in `src/lib/schemas.ts`, every member `.loose()`, unknown event a 200 no-op.
- A per-harness event-name enum in `src/lib/enums/harness.ts`, and one `AgentProviderKind`/`agent_provider` value per adapter (twin, same change).
- A setup renderer in `server/lib/helpers/harness/render-<harness>-setup-script.ts` writing the harness's own hook file with the transport the harness supports, refusing to overwrite and excluding through `.git/info/exclude`.
- Fixtures captured with the doc-02 recipe, and mapper tests in `tests/unit/harness/`.

The ingest service (from 05b) is parameterized by mapper, provider and correlator; nothing else on the server changes per harness.

## The API-key gateway, rejected for now

The earlier draft proposed a gateway the candidate repoints `ANTHROPIC_BASE_URL` at, to capture prompts and responses from model traffic. Rejected:

- `ANTHROPIC_BASE_URL` alone keeps the claude.ai subscription as the credential, but any gateway credential displaces the subscription, and Anthropic disclaims third-party gateways. A subscription candidate would lose their subscription for the assessment or route OAuth through our proxy — the ToS and fragility problem this series exists to avoid.
- Every harness this series targets now has a hook system that yields prompts, responses and tool calls without touching model traffic.
- A gateway is a publicly reachable service holding other people's API keys in flight, a liability the rest of the product never carries.

If a harness with no hooks and repointable API-key traffic becomes a real target, the gateway is the fallback for that harness only, with the candidate's own API key and usage pricing, never OAuth. Until then it is not built.

## Key decisions

- One adapter per harness, each a pure mapper into doc 02's contract, so the server pipeline is shared and every harness is one PR.
- Copilot is captured by the Claude Code route through the shared settings file; only provenance detection (by `User-Agent`) is added.
- The ingest generalization ships folded into the first real mapper (Cursor), exercised by real rows, with the Claude tests as the regression gate.
- Provider enum values are added one per shipped adapter, so the pgEnum never lists a provider nothing writes.
- The gateway is rejected for now and would only ever be API-key, never OAuth.

## Rejected alternatives

- A single generic "harness hook" schema every vendor is coerced into on the client: the client is a shell hook; coercion belongs on the server where it is testable.
- Building the gateway now as a Cursor fallback: Cursor has command hooks.
- Adding all four provider enum values up front: dead values in a DB enum until each adapter ships.
- A standalone generalization PR before Cursor: churn with no behavior change and no new coverage.

## Verification

Per adapter, in its sub-doc. In summary: re-verify the vendor docs, capture fixtures, `bun run check`, fixture-driven mapper tests including correlator edge cases, and a manual session in the harness with the user's running stack confirming rows, rollup and the recruiter transcript. 05b additionally runs the Claude mapper + ingest tests unchanged as the refactor regression gate. Copilot runs one VS Code and one CLI session through the shared one-liner and confirms provenance.

## Open questions

- Whether the Copilot CLI and VS Code send distinguishable User-Agents. (05a)
- Whether Cursor's `generation_id` is stable across a retried generation. (05b)
- Which of Codex's hook types exist at implementation time. (05c)
- Whether Gemini exposes a turn id correlating `BeforeAgent`/`AfterAgent`, and whether it has an explicit session-end event. (05d)
