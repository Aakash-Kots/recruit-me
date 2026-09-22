# 05 — Other harnesses

## Goal

Candidates on Copilot, Cursor, Codex or Gemini get agent capture through their harness's own hook system, each through a thin adapter that maps its payloads into the same rows doc 02 produces. The API-key gateway from the earlier draft is recorded here as rejected for now, with the reasons.

## Depends on

- 01 (harness source, push and setup tokens, `/api/harness` routes, `ingestClaudeHookEvent`'s transaction shape).
- 02 (the mapper output contract `{ sessionEvents, transcriptEntries, sessionPatch }`, `to-harness-client-event-id.ts`, `to-cwd-relative-path.ts`, `render-claude-setup-script.ts`).
- Existing: the `agent_provider` pgEnum in `src/server/db/schema.ts` and `AgentProviderKind` in `src/lib/enums/workbench.ts`.

---

### 1. One adapter per harness

Each harness gets `POST /api/harness/hooks/<harness>` in `server/routes/harness.ts`, a pure mapper `src/lib/helpers/harness/map-<harness>-hook-event.ts` returning doc 02's contract, a schema union in `src/lib/schemas.ts`, a setup script renderer in `server/lib/helpers/harness/render-<harness>-setup-script.ts`, and fixtures captured with the same recipe as doc 02. The ingest service from doc 02 is parameterized by mapper and provider; nothing else on the server changes per harness. `AgentProviderKind` grows one value per adapter shipped, twin to the `agent_provider` pgEnum, and each adapter is its own PR with its own migration.

Hook facts below were verified against each vendor's docs on 2026-09-18 and must be re-verified before each adapter is implemented.

### 2. Copilot (VS Code and CLI)

Copilot in VS Code and the Copilot CLI read `.claude/settings.json` and `.claude/settings.local.json` hooks directly, support `http` hooks, and post Claude-shaped payloads (PascalCase event names, snake_case fields; VS Code ignores matchers). The doc 02 one-liner therefore already captures Copilot with no adapter. What this PR decides is provenance: a `User-Agent` check in the Claude Code route tags the session's `provider` as `Copilot` when the header identifies Copilot, and otherwise records `ClaudeCode`. Fixtures are captured from both Copilot surfaces to confirm the field names match; where they differ, the Claude schema members gain optional aliases rather than a second route. `AgentProviderKind.Copilot = "copilot"`.

### 3. Cursor

> Superseded by [09](09-cursor-hooks-and-attribution.md) §3, which commits the hooks at provisioning, adds Tab and sub-agent capture, and handles Cursor running Claude Code hooks.

Cursor reads `.cursor/hooks.json`, supports `command` and `prompt` hook types only, and uses lowerCamelCase event names. The adapter's setup script writes `command` hooks using the `curl` transport from doc 02 (`--max-time 3 --retry 2`, `head -c` truncation), since there is no http type. Mapping:

| Cursor event | Rows |
|---|---|
| `sessionStart` | `agent_session_started { provider: cursor }` |
| `beforeSubmitPrompt.prompt` | `prompt_submitted` and `user_prompt` |
| `postToolUse.{tool_name, tool_input, tool_output, duration}` | `agent_tool_used` with a real `durationMs`, `tool_use` and `tool_result` |
| `afterAgentResponse.text` | `assistant_text` and `agent_turn_completed`, correlated to the prompt by `conversation_id` and `generation_id` |
| `sessionEnd` | `agent_session_closed` |

`workspace_roots[0]` is the working directory for relative paths. `AgentProviderKind.Cursor = "cursor"`.

### 4. Codex

Codex reads `.codex/hooks.json`, PascalCase Claude-shaped events, with `turn_id` as the turn correlator instead of `prompt_id`. The mapper is doc 02's with the correlator renamed; the schema union accepts either. `AgentProviderKind.Codex = "codex"`. Whether Codex supports http hooks or only commands is a fixture-capture question; the setup script writes whichever the docs at implementation time support.

### 5. Gemini

Gemini CLI reads `.gemini/settings.json` with `BeforeAgent`, `AfterAgent`, `BeforeTool` and `AfterTool`. `BeforeAgent` carries the prompt and bounds the turn's start; `AfterAgent` bounds its end and carries the response; `AfterTool` maps to the tool rows. `AgentProviderKind.Gemini = "gemini"`.

### 6. The API-key gateway, rejected for now

The earlier draft proposed a gateway the candidate repoints `ANTHROPIC_BASE_URL` at, so we capture prompts and responses from model traffic. Verified facts:

- `ANTHROPIC_BASE_URL` alone keeps the claude.ai subscription as the credential (OAuth passthrough is documented), but any gateway credential displaces the subscription, and Anthropic disclaims third-party gateways. A subscription candidate would either lose their subscription for the assessment or route OAuth through our proxy, which is the ToS and fragility problem the series exists to avoid.
- Every harness this series targets now has a hook system that yields prompts, responses and tool calls without touching model traffic.
- A gateway is a publicly reachable service that holds other people's API keys in flight, a liability the rest of the product never carries.

If a harness with no hooks and repointable API-key traffic becomes a real target, the gateway is the fallback for that harness only, with the candidate's own API key and usage pricing, never OAuth. Until then it is not built.

## Schema changes

Per adapter, in its own PR:

```ts
// src/server/db/schema.ts
export const agentProviderEnum = pgEnum("agent_provider", [
  "claude_code",
  "copilot", // and later: "cursor", "codex", "gemini", one per adapter PR
]);
```

Twin `AgentProviderKind` value in `src/lib/enums/workbench.ts` with the identical string, in the same change.

> After editing `schema.ts`, tell the user to run `bun run db:generate` and then `bun run db:migrate`. Never run them, and never edit `src/server/db/migrations/`.

## Files added / changed

| File | Change |
|---|---|
| `src/server/db/schema.ts` | One `agent_provider` value per adapter |
| `src/lib/enums/workbench.ts` | Matching `AgentProviderKind` value |
| `src/lib/enums/harness.ts` | Per-harness hook event name enums |
| `src/lib/schemas.ts` | Per-harness hook event unions; Claude members accept Codex's `turn_id` and Copilot aliases |
| `src/lib/helpers/harness/map-cursor-hook-event.ts`, `map-codex-hook-event.ts`, `map-gemini-hook-event.ts` | **new** |
| `src/lib/helpers/harness/detect-hook-provider.ts` | **new** — User-Agent to `AgentProviderKind` for the shared Claude route |
| `src/server/services/harness/ingest-harness-hook-event.ts` | Parameterized by mapper and provider (generalized from doc 02's service) |
| `server/routes/harness.ts` | `POST /hooks/<harness>`, `GET /setup/<harness>` |
| `server/lib/helpers/harness/render-<harness>-setup-script.ts` | **new** per adapter |
| `src/lib/constants/assessments.ts` or `workbench.ts` | Provider labels for the recruiter session list |
| `src/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-progress.tsx` | Harness picker on the connect card |
| `tests/unit/harness/<harness>-hook-fixtures.ts`, `map-<harness>-hook-event.test.ts` | **new** per adapter |

## Key decisions

- One adapter per harness, each a pure mapper into doc 02's contract, so the server pipeline is shared and every harness is one PR.
- Copilot is captured by the Claude Code route through the shared settings file; only provenance detection is added.
- The gateway is rejected for now and would only ever be API-key, never OAuth.
- Provider enum values are added one per shipped adapter, not all at once, so the pgEnum never lists a provider nothing writes.

## Rejected alternatives

- A single generic "harness hook" schema every vendor is coerced into on the client: the client is a shell hook; the coercion belongs on the server where it is testable.
- Building the gateway now as a Cursor fallback: Cursor has command hooks.
- Adding all four provider enum values in 01: dead values in a DB enum until each adapter ships.

## Verification

1. Per adapter: re-verify the vendor docs, capture fixtures, `bun run check`, fixture-driven mapper tests including correlator edge cases (missing `turn_id`, `generation_id` reuse), and a manual session in the harness with the user's running stack confirming rows, rollup and the recruiter transcript.
2. Copilot: one session from VS Code and one from the CLI through the doc 02 one-liner, confirming the provider is detected and the rows match the Claude Code shape.

## Open questions

- Whether Copilot should be told apart from Claude Code at all, or whether "captured through Claude-compatible hooks" is the honest provider label.
- Which of Codex's hook types exist at implementation time.
- Whether Cursor's `generation_id` is stable across a retried generation.
