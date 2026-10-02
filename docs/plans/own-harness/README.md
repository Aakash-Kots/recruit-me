# Own-harness assessments — plan series

This series extends the workbench plan series (`docs/plans/workbench/`). The workbench measures a candidate inside our E2B sandbox: a daemon posts telemetry to `assessment_session_event`, the rollup folds it into `assessment_workbench_metrics`, prompts are scored into `assessment_prompt`, and the reasoning graph reads all of it. That pipeline forces every candidate through our environment. An own-harness assessment lets the candidate run the same assessment in their own harness on their own machine — Claude Code first, Copilot, Cursor, Codex and Gemini later — while we receive the same analytics into the same tables. Nothing downstream changes; what changes is where the harness runs and who pushes the telemetry.

These are design documents. No application code ships with them; each numbered doc is one independently shippable PR, and every doc names the files it reuses by path so the implementer starts from existing code rather than from a blank file.

## The core idea

> The workbench witnesses the candidate; an own-harness assessment asks the candidate's harness to witness itself and tell us.

Friction is the primary driver. A candidate on a Claude Pro or Max subscription, or with their own API key, in a plain terminal with no editor, should be able to take an assessment in the setup they use every day. We accept MEDIUM integrity for this mode: the data is self-reported by an instrumented harness rather than observed by a sandbox we control, and later screening rounds catch gaps. What makes the same tables possible is that the recruiter-facing pipeline already reads by assessment id with no source filter: `src/server/services/workbench/recompute-workbench-metrics.ts` loads every session event for the assessment, `score-workbench-session-prompts.ts` pairs `prompt_submitted` events to `user_prompt` transcript rows by text, and `derive-reasoning-slice.ts` reads the same rows. A pushed row is indistinguishable downstream except by its `source` column.

## Topology

```text
Candidate machine                                          Our side
┌─────────────────────────────────┐  https, per-assessment  ┌──────────────────────────────────────┐
│ Claude Code (subscription/key)  │  HMAC push token        │ Hono :4000  (server/)                │
│  .claude/settings.local.json    │ ──────────────────────► │  /api/harness/hooks/claude-code  (02)│ raw hook JSON
│   http hooks: SessionStart,     │                         │  /api/harness/telemetry          (01)│ neutral batch (03/04/05)
│   UserPromptSubmit,             │                         │  /api/harness/setup/…            (02)│ one-line install
│   PostToolUse(+Failure),        │                         └───────────────┬──────────────────────┘
│   Stop, StopFailure, SessionEnd │                                         ▼
│ optional: harness CLI (03)      │                   record-session-events → record-agent-transcript
│ optional: VS Code ext (04)      │                   → record-workbench-prompts → Inngest rollup,
│ git push ───► GitHub webhooks   │                   prompt scoring, reasoning snapshots (unchanged)
└─────────────────────────────────┘
```

The Next.js app never fetches Hono routes; the candidate dashboard mints tokens through a server action and the harness talks to Hono directly at `WORKBENCH_API_PUBLIC_URL`, exactly as the sandbox daemon does today.

## Product-defining constraints

### 1. Everything captured is disclosed first

An own-harness assessment is accepted under a new disclosure version, V3, whose "what we see" list names prompts, agent replies, tool calls and their outputs, and session lifecycle. V2's promise that we see nothing outside the workbench is never edited; a change of policy is a new entry in `ASSESSMENT_VISIBILITY_DISCLOSURES`, never an edit to an old one.

### 2. We never touch model traffic or provider credentials

Claude Code is captured through its own hook system, on the candidate's machine, with the harness's own auth (subscription or API key). No `ANTHROPIC_BASE_URL` gateway, no proxying of OAuth sessions, no credential ever leaves the candidate's machine. The API-key gateway idea from the earlier draft is recorded below as rejected for now.

### 3. Same tables, same pipeline

Pushed rows land in `assessment_session_event`, `assessment_agent_message`, `assessment_agent_session` and `assessment_prompt` with `source = harness`. The rollup, prompt scoring and reasoning graph consume them unchanged. Commits already arrive through the GitHub App webhooks for local assessments, so commit signal needs no new work.

### 4. Medium integrity, always labeled

Every recruiter surface that shows own-harness data says it is self-reported by the candidate's harness, and every metric the harness cannot observe renders as absent with a reason, never as a zero.

### 5. Install is nothing, or one line

From 08 on, provisioning commits the capture config (`.claude/settings.json`, and from 09 `.cursor/hooks.json`) into the assessment repository before the invite, and that commit is the baseline, so the candidate installs nothing and every clone and worktree is captured. Repositories provisioned before 08 keep 02's one-line install, which writes a private, uncommitted settings file and excludes it from git.

### 6. We never slow or break the candidate's harness

Hook timeouts are seconds, not minutes. A hook failure is non-blocking. When our server is down, events are lost silently and the candidate's turn continues; the optional CLI in 03 adds an offline spool for candidates who want it.

## Decision log

| Decision | Chosen | Rejected | Why |
|---|---|---|---|
| How an own-harness assessment is modeled | Third `assessment_environment` value `own_harness`, pinned from the brief at issue | A boolean flag on `local`; a separate table | The environment already drives disclosure version, dashboard shape and pipeline gates through exhaustive switches; a third value makes `tsc` list every site that must decide |
| Disclosure | New V3 entry mapped from `own_harness` | Reusing V2 | V2 promises we see nothing outside the workbench. Own-harness captures tool outputs from the candidate's machine, which is a policy change and therefore a new entry |
| Event provenance | `SessionEventSource.Harness` plus per-kind allowed-source lists | Posting as `daemon` | Recruiter surfaces must be able to say which signals were self-reported; the source column is the only place that survives the rollup |
| Push credential | Stateless HMAC token bound to the assessment, revoked by the assessment status gate | A token table with revocation rows | `is-telemetry-ingest-open.ts` already closes ingest 15 minutes after submit or close; a token outlives nothing that matters, and re-minting is idempotent |
| First Claude Code capture path | Native `type: "http"` hooks in `.claude/settings.local.json` posting raw hook JSON; the server maps it | A local CLI first; OpenTelemetry export; transcript tailing | Zero install and no runtime on the candidate's machine. OTel redacts prompt content by default and needs env plumbing; noted as a future channel for token usage. The transcript JSONL is documented as internal and unstable |
| Hook transport fallback | `type: "command"` with `curl` and `async: true`, selectable at setup | — | http hooks cannot be async and stall up to their timeout during our outage; doc 02 specifies both and the implementation PR measures before choosing the default |
| Where the hook config lives | ~~`.claude/settings.local.json` written by the setup script~~ **Revised by 08:** committed `.claude/settings.json` (and `.cursor/hooks.json`, 09) at provisioning, before the invite, with the baseline moved to that commit; the one-liner remains for pre-08 repositories | Keeping the uncommitted one-liner as the default | The one-liner captures only the clone it ran in and misses every new clone, machine and worktree tool. The two original objections are answered in 08 §2: the baseline moves to the settings commit, and the committed token is a separate `repo` purpose bound to one assessment, expiring at due date plus grace and dead once ingest closes |
| Per-edit AI diffs | `PreToolUse`/`PostToolUse` on edit tools into an `assessment_code_edit` ledger, using `tool_response`'s own before-file and patch (08c) | Reading files in a hook; OTel edit decisions only | Exact per-edit diffs plus accept/modify/reject with nothing installed |
| Commit attribution | Line-level matching of GitHub commit patches against the edit ledger; unexplained lines are `unknown`, never `human` (09a) | Cursor's AI Code Tracking API; trusting co-author trailers | The Cursor API is Enterprise-only over the paying team; trailers are user-controlled |
| Transcript ordinals | Server-assigned under a per-session advisory lock | Client-assigned ordinals | Hooks carry no sequence number and Claude Code runs tools in parallel; only the server sees arrival order |
| Redaction | At the ingest edge before any write (02); on-device with the CLI (03) | On-device only | The zero-install path has no code on the candidate's machine to redact with; the deviation is stated in the V3 copy |
| API-key gateway | Rejected for now | Building it as the Cursor fallback | Every target harness now has hooks; a gateway credential displaces a subscription; Anthropic disclaims third-party gateways |
| Editor extension location | In-repo `packages/vscode-extension/`, a second unlinked Bun package like `sandbox-daemon/` | Separate repo; Marketplace-first | It bundles `src/lib` schemas exactly as the daemon does, and `scripts/check.sh` already knows how to check a sibling package |
| Copilot | Agent capture through the shared `.claude/settings.local.json`; extension only for keystroke signal | Extension-only | Copilot in VS Code and the Copilot CLI read Claude settings files and support http hooks, so the 02 one-liner already works |

## Schema overview

| PR | Tables | Enums |
|---|---|---|
| 01 | Partial unique index `assessment_agent_session (assessment_id, provider_session_id) where provider_session_id is not null` | `assessment_environment` + `own_harness`; `session_event_source` + `harness` |
| 02 | — | — |
| 03 | — | — |
| 04 | — | — (new allowed kinds for the harness source only) |
| 05 | — | `agent_provider` + one value per adapter shipped (`copilot`, `cursor`, `codex`, `gemini`) |
| 06 | — | — |
| 07 | `assessment_worktree` +4 cols +git-key index; `assessment_agent_session` +3 cols, rewritten partial unique index (both shipped by 08b/08d instead) | — |
| 08 | `assessment_repository` +3 cols; `assessment_agent_session` 07's cols + model/mode/effort/token cols; new `assessment_code_edit`; `assessment_worktree` 07's cols; new `assessment_otel_datapoint` (08f) | `assessment_session_event_kind` + 12 values; new `code_edit_origin`, `code_edit_status` |
| 09 | new `assessment_commit_attribution`, `assessment_commit_attribution_line_ref` | new `commit_attribution_unknown_reason`; `agent_provider` + `cursor`; `code_edit_origin` + `tab_completion`; `assessment_session_event_kind` + `agent_thought` |

Every schema change edits `src/server/db/schema.ts` and the twin TS enum in `src/lib/enums/` in the same change; `src/server/db/migrations/` is never edited by hand.

## PR index

| # | Doc | Goal | Depends on |
|---|---|---|---|
| 01 | [01-push-substrate.md](01-push-substrate.md) | Own-harness environment, disclosure V3, harness source, push token, `/api/harness` ingest, agent-session upsert, pipeline gates, provenance-aware metrics | — |
| 02 | [02-claude-code-hooks.md](02-claude-code-hooks.md) | Zero-install Claude Code capture through http hooks and a server-side mapper | 01 |
| 03 | [03-capture-cli.md](03-capture-cli.md) | Optional `npx @telos/cli` CLI: offline spool, on-device redaction, transcript enrichment | 01, 02 |
| 04 | [04-editor-extension.md](04-editor-extension.md) | Optional VS Code-family extension for human behavioral signal | 01 |
| 05 | [05-other-harnesses.md](05-other-harnesses.md) | Copilot, Cursor, Codex and Gemini hook adapters; gateway recorded as rejected | 01, 02 |
| 06 | [06-recruiter-provenance.md](06-recruiter-provenance.md) | Provenance labels, coverage notes, absent-metric reasons, candidate connection status | 01 (grows with 02–05) |
| 07 | [07-working-topology.md](07-working-topology.md) | Real git branch, one worktree per real git worktree, base-branch lineage, sub-agent session tree | 01, 02, 03 |
| 08 | [08-committed-claude-capture.md](08-committed-claude-capture.md) (umbrella), split into [08a](08a-committed-settings-provisioning.md), [08b](08b-full-hook-set-and-subagents.md), [08c](08c-per-edit-ai-diffs.md), [08d](08d-working-tree-snapshots.md), [transcript sync, now agentic-data 10](../agentic-data/10-claude-code-transcript.md), [08f](08f-opentelemetry-export.md) | Capture config committed at provisioning (zero install); every useful Claude Code hook; sub-agent tree; per-edit AI diffs; working-tree snapshots with git topology; optional transcript sync and OTel | 01, 02 (07's schema) |
| 09 | [09-cursor-hooks-and-attribution.md](09-cursor-hooks-and-attribution.md) | Line-level commit attribution (agent / shell / Tab / human / unknown); committed Cursor hooks with Tab capture | 08 |

The spine is 01 then 02. After 01, an own-harness assessment exists end to end: a brief is issued with the new environment, accepted under V3, a token is minted, a `curl` batch lands, the rollup runs, and the recruiter sees metrics. After 02, that is real for Claude Code with nothing installed. Everything after is optional depth: 03 for candidates who want offline safety and token usage, 04 for keystroke-level behavior, 05 for other harnesses, 06 for the presentation that keeps self-reported data honest, 07 for the real working topology (git branch, one row per real worktree, base-branch lineage and the sub-agent tree). 07 revises 01's "one worktree per assessment" to one per real git worktree and reverses 02's dropping of sub-agent events; it depends on 03 for the git dimensions, since only the CLI can read git on the candidate's machine. 08 reverses principle 5's "commits nothing": capture config is committed at provisioning, which makes capture automatic in every clone and worktree (Conductor included). It ships as six PRs, 08a–08f, each taking its own disclosure version. 08b ships 07's sub-agent tree and 08d ships 07's git dimensions through a committed script, so neither needs the CLI; 07 remains the CLI transport for them. 08 also corrects doc 02 (`SessionStart` does not support http hooks; `StopFailure` carries `error`; settings-file hooks do wait for workspace trust in interactive sessions). 09 builds commit attribution on 08's edit ledger and supersedes 05 §3 for Cursor.

## Glossary

| Term | Meaning |
|---|---|
| Own-harness assessment | An assessment with `environment = own_harness`, worked in the candidate's own tools and instrumented by them |
| Push token | The per-assessment HMAC bearer token a harness presents to `/api/harness/*`; stateless, 30-day TTL, revoked by the assessment status gate |
| Setup token | A 10-minute HMAC token embedded in the one-line install URL and exchanged for a push token, so the long-lived token never appears in a URL |
| Harness source | `SessionEventSource.Harness`, the `source` value on every row a harness pushes |
| Hook event | One JSON document Claude Code (or another harness) emits for one lifecycle moment: `SessionStart`, `UserPromptSubmit`, `PostToolUse`, … |
| Provider session | The harness's own session id (`session_id` in Claude Code), stored in `assessment_agent_session.provider_session_id` |
| Capture CLI | The optional local Bun program from 03 that hosts hooks, spools offline and redacts on-device |
| Coverage note | The recruiter-facing sentence that names which sources were present for an assessment and which signals are therefore absent |

## Assumptions this series was written under

- Claude Code is at least the version that shipped `type: "http"` hooks and the `prompt_id` field (2.1.196 or later). Hook names and payload shapes were verified against the Claude Code docs on 2026-09-18 and must be re-verified before 02 is implemented.
- Candidates have `git` and `curl` (for the setup one-liner and the command-hook transport).
- The Hono server is publicly reachable at `WORKBENCH_API_PUBLIC_URL`, through a tunnel in development, exactly as sandboxes require today.
- The GitHub App path already records commits for local assessments, so own-harness commit signal is already covered.
- The separate cross-assessment developer-analytics layer described in `.context/plans/dev-analytics-aggregation-layer-overview-architect.md` is out of scope. Its seam is a later `provider_activity_event` fed from these same rows.

## Open questions

- Can a `local` assessment be upgraded to `own_harness` after accept? It needs re-consent under V3; deferred until someone asks.
- npm scope and publishing for the 03 CLI, versus `bunx github:…` from a tag.
- Marketplace listing versus a VSIX download from the dashboard for the 04 extension.
- Whether Copilot traffic arriving through the shared settings file should be told apart from Claude Code (by User-Agent) or recorded as Claude Code. Carried into 05.
