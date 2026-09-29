# Company-provided AI keys for candidates

A workspace pays for a candidate's model calls during an assessment. The candidate copies one key from the portal into Claude Code, Codex, Gemini CLI or an SDK. The key stops working at the deadline, on submit, or once the budget is spent.

v1 is built on `aakash-expiring-candidate-api-keys` (uncommitted as of 2026-09-27). This doc records what v1 does and plans what comes next, organised by moving piece. PR splits come later.

---

## v1 — what exists

| Piece | Where | What it does |
|---|---|---|
| Workspace keys | `organization_ai_key`, `services/organizations/{save,remove,list}-organization-ai-key.ts`, `settings/components/ai-keys-settings-card.tsx` | One key per provider per workspace (Anthropic, OpenAI, OpenRouter, Gemini). Each key is verified against the provider, sealed with `encryptSecret`, and stored with a last-4 hint |
| Role-assessment settings | `role_assessment.ai_key_providers` / `ai_budget_usd`, `AiKeyFields` in `assessment-settings-fields.tsx` | Chooses providers and one shared dollar budget. A provider can only be chosen if the workspace holds its key. The values are pinned onto `assessment` at issue |
| Candidate token | `mint-candidate-ai-key.ts`, `deriveAssessmentAiKeySecret` | Stateless `rmk_` HMAC of `{ assessmentId, expiresAt: dueAt }`. It is deterministic, so the portal re-renders the same key without storing it |
| Proxy | `server/routes/ai-key-proxy.ts`, `server/middleware/ai-key-auth.ts`, `services/ai-key-proxy/*` | Serves `/api/ai-key/<provider>/…` against a route allowlist. Before forwarding it checks status, deadline, provider, workspace key and budget, using `resolveAiKeyAccess`. It tees the response to meter usage and bills only 2xx responses. Errors are returned in each provider's own shape |
| Metering | `accumulate-ai-usage.ts`, `ai-key-prices.ts`, `record-candidate-ai-spend.ts` | Prices come from a table in nano-USD per token; OpenRouter uses its reported `usage.cost`. A model not in the table gets a 400. Spend is an atomic increment of `assessment.ai_spent_nano_usd` |
| Candidate UI | `ai-key-card.tsx`, acceptance and start-screen notices | Masked key with reveal and copy, the expiry, spend against the budget, and per-provider env snippets |
| Recruiter UI | `assessment-detail-header.tsx` | "AI spend $x of $y" |

**Known limits of v1**
- The budget is checked before a request is forwarded, so requests already in flight can overshoot it.
- The price table was seeded by hand on 2026-09-27, and any model missing from it is refused.
- Nothing records per-request history.
- The recruiter can't revoke, top up or extend a key.
- The workbench ignores the key entirely.

**To ship v1**
1. Rebase onto `origin/main`, which is now at migration 0062 plus PR #128.
2. `bun run db:generate` (the migration should come out as 0063), then `db:migrate`.
3. Run the manual QA in the implementation plan.
4. Record the exact paths each CLI hits, then tighten the allowlists.

---

## Next

### 1. The workbench runs on the company key

**Today.** The workbench agent runs only on the candidate's own Claude subscription:
- `open-workbench.ts:143` passes the escrowed `CLAUDE_CODE_OAUTH_TOKEN` to `buildSandboxEnvs`.
- The daemon refuses prompts without it (`agent-session-supervisor.ts:974`, `AGENT_CREDENTIAL_MISSING`).
- The acceptance screen tells the candidate "Without one you cannot start this assessment."

That requirement is the biggest barrier to entry for the workbench. A company key removes it.

**Target.** When the assessment enables Anthropic, the sandbox gets `ANTHROPIC_BASE_URL=<apiOrigin>/api/ai-key/anthropic` and `ANTHROPIC_API_KEY=<rmk token>` instead of an OAuth token.

- **Daemon.** `createCredentialStore` gains a company-key credential kind. `buildAgentEnv` (`src/lib/helpers/workbench/build-agent-env.ts`) sets the base URL and key for it.
- **Auth failures.** The daemon's auth-failure path (`:399`) must not mark a company key "invalid". A 401 "expired" or 402 "over budget" from the proxy needs its own message in the chat panel. Otherwise the candidate is sent to reconnect a subscription they don't have.
- **UI.** `workbench-shell.tsx:495` treats a company key as an active credential, so the connect panel never shows.
- **Acceptance notice.** It names the company key instead of demanding a subscription.
- **Network.** The sandbox already reaches `WORKBENCH_API_PUBLIC_URL` for the daemon, so no new egress is needed.
- **Rollout.** The daemon changes, so this needs an E2B template rebuild and a fresh sandbox.

**Open question.** Which credential wins when a candidate has their own subscription connected and the assessment also provides a key? Recommendation: the company key. The recruiter chose to pay, and spend is then visible and capped. A candidate who prefers their own subscription can disconnect the company key in the panel. That escape hatch is deferred.

### 2. Own harness: Claude Code configures itself

**Today.** Own-harness candidates paste shell exports by hand. Provisioned repos already carry a committed `.claude/settings.json`:
- it is built by `renderCommittedClaudeSettings` (`src/lib/helpers/harness/render-committed-claude-settings.ts:60`);
- `executeWriteHarnessSettingsActivity` writes it;
- it holds the hook URL and a repo bearer token.

**Target.** When Anthropic is enabled, the committed settings also carry:
- `env.ANTHROPIC_BASE_URL`, which is stable because it is just `apiOrigin`;
- an `apiKeyHelper` that fetches the live `rmk_` token.

The token itself can't be baked in. For timed assessments the repo is provisioned before Start, when `dueAt` doesn't exist yet. It would also be dead in git history after the deadline.

- **Helper endpoint.** `GET /api/ai-key/current` on Hono is authenticated by the repo token that is already committed. It returns the current `rmk_` token, or 401 until the assessment is in progress. The helper command is a `curl` that needs no install, so this doesn't wait on candidate-cli 03 (device login, not built).
- **Type change.** `ClaudeCaptureSettings` (`src/lib/types/harness.ts:158`) gains `env` and `apiKeyHelper`.
- **Other tools.** Codex and Gemini CLI stay copy-paste; neither reads project-committed config for a base URL in the same way.

**Open question.** A committed `ANTHROPIC_BASE_URL` routes every Claude Code call in that repo through the proxy, including for a candidate who would rather use their own plan. They can override it in `.claude/settings.local.json`. That is acceptable, but the notice should say so.

### 3. Per-request ledger

**Today.** Spend is a single counter on `assessment`. `llm_usage` (`schema.ts:2546`) deliberately has no subject id, so it is the wrong home.

**Target.** A new `assessment_ai_key_request` table, append-only, with these columns:
- `assessment_id`
- `provider`
- `route`
- `model`
- the token classes
- `cost_nano_usd`
- `upstream_status`
- `pricing_source`
- `created_at`

It is written in the same transaction as the counter increment in `recordCandidateAiSpend`. The counter stays as the hot-path budget read. The ledger is for display and reconciliation.

Declined requests (401/402/403/404) get a row with zero cost, so recruiters can see "hit the budget at 14:32".

**It feeds:**
- a recruiter breakdown by model and over time on the assessment page, as a sheet off the spend line;
- the candidate card ("12 requests, last at 14:30");
- later, evals (see 7).

**No prompt or response content is stored.** Storing content would change the visibility disclosure.

### 4. Recruiter controls

All of these are manager-gated actions on the assessment page, and all take effect on the candidate's next request.

- **Revoke now.** Add `assessment.ai_key_revoked_at`. `resolveAiKeyAccess` checks it, returning Closed. It doesn't need a version counter because nothing needs to be re-issued.
- **Raise the budget.** Update `assessment.ai_budget_usd`, bounded by `AI_BUDGET_MAX_USD`. It is optimistic in the UI. It is also a copilot action candidate (`copilot_action_kind`), confirm-before-run like the others.
- **Rotate.** Only if a key leaks. Add `ai_key_generation int` to the HMAC payload and the assessment, and bump it to kill the old token. Defer this until someone asks for it, because revoke covers the urgent case.
- **Extend.** Not a separate control. Expiry follows `due_at`, so extending the deadline extends the key.

### 5. Tighter budget enforcement

Overshoot is bounded only by the requests in flight. One agent can run several requests in parallel, each with a large `max_tokens`.

- **Cheap fix.** Cap concurrent in-flight requests per assessment at 4, using an in-memory counter next to the rate limiter. Return 429 in the provider's shape.
- **Stronger fix.** Reserve before forwarding: estimate the cost as `(input chars/3) × input price + max_tokens × output price`, and refuse if spent plus reservations would exceed the budget. Settle the reservation to the real cost on completion.

This is only worth it if QA shows real overshoot. Start with the cheap fix.

### 6. Keeping prices current

A model missing from `ai-key-prices.ts` is refused. When a provider ships a model, candidates hit 400s until someone edits the table.

- **Weekly Inngest cron.** It reads OpenRouter's public models endpoint (already used for pricing in `constants/openrouter`) and maps `anthropic/…`, `openai/…` and `google/…` ids to native ids.
- **What it does with the result.** It logs any model that exists upstream but not in the table, and any price that drifted. It does **not** auto-write prices, because the id mapping is fuzzy and a wrong price bills candidates' budgets wrongly.
- **UI.** The 400 message names the model and says the workspace can't use it yet, so the cause is obvious.

### 7. Proxy as an evidence source (idea, not planned)

The proxy sees every model call a candidate makes through the key, whatever the harness: Codex, Gemini CLI, Cursor with a custom base URL. That is AI-usage signal for tools that have no hooks.

The ledger (3) already gives timestamps, models and token volumes. Feeding it to R2 as a secondary source would need a disclosure update.

Parked. Claude Code capture fidelity comes first.

### 8. R4a reuses the proxy

R4a (`timed-assessments/mvp/r4a-runnability-sandbox-and-proxy.md`) plans its own Anthropic proxy with the same allowlist, tee metering, price table, budget check before forwarding, and provider-shaped errors. Only auth and billing differ:
- **auth:** a per-run hashed token versus a stateless per-assessment HMAC;
- **billing:** `llm_usage` plus the run cost versus the assessment counter.

**Plan.** Split `ai-key-proxy.ts` into a route factory that takes an auth middleware, the adapter lookup and an `onUsage` callback. R4a mounts its own instance with its token auth and `env.ANTHROPIC_API_KEY`. Update the R4a doc to point here rather than re-specifying the proxy.

---

## Out of scope

- **Per-provider budgets.** A shared budget is what recruiters reason about ("$10 of AI"). Splitting it adds settings without a clear ask.
- **Keys for AI calls candidates' apps make at runtime** (as opposed to calls made while coding).
- **Other providers** (Mistral, xAI, Bedrock, Vertex). The adapter shape takes them cheaply once someone needs one.
