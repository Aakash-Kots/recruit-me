# Workbench

Design docs for the candidate workbench: a browser-based coding environment where a candidate works on their assessment inside a cloud sandbox — driven primarily by the Claude Agent SDK, with a real editor and terminal beside it — instead of cloning the repository to their own machine.

This series extends the assessment track of [`docs/plans/business-platform/`](../business-platform/README.md) (`04`–`09`). Everything there stays true: the GitHub App still provisions the repository, webhooks still feed `assessment_commit` and `assessment_pull_request`, submission is still a pull request the candidate opens on GitHub. What changes is *where the work happens* and therefore *what the platform can witness*.

These are design documents. No application code ships with them. Each numbered file describes one future PR, follows the shape of the business-platform series, and ends with the questions still open. Assumptions the whole series rests on are listed at the bottom; each is cheap to change before its PR starts and expensive after.

---

## The core idea

> **GitHub shows the platform what a candidate produced. The workbench shows how they produced it.**

Webhook ingestion sees commits, pull requests, and CI — artefacts. It cannot see the fifteen minutes between two prompts, the prompt that was one vague sentence versus the one that named the constraint, the diff that was reviewed line by line versus merged unread, the manual edit that fixed what the agent got wrong, or the test run in the terminal before pushing. That behavioral layer is the signal a recruiter actually wants when "assume AI assistance" is already the ground rule (business-platform Constraint 5): not *whether* the model typed the code, but *how well the candidate drove it*.

So the candidate gets a full working environment in the browser:

- **A sandbox per assessment** — an E2B container holding a clone of the provisioned repository, created when they first open the workbench and paused when they walk away.
- **The agent** — the Claude Agent SDK running *inside* the sandbox on the candidate's own Claude subscription, in chat sessions organized as tabs.
- **Worktrees** — real `git worktree`s, one branch each, listed in a left rail; each worktree carries its own agent sessions.
- **An editor and a terminal** — CodeMirror 6 and xterm.js, because the candidate must be able to fix, verify, and explore by hand.
- **A diff panel** — the right rail, always showing what changed in the active worktree; time spent reading it is itself signal.

Every meaningful act — prompt, turn, edit, save, terminal command, diff dwell, worktree switch — lands in an append-only event table, rolls up into behavioral metrics, and (for prompts) is scored for quality by a model. All of it is disclosed to the candidate before they accept, under a new disclosure version.

---

## Topology

```text
Browser ──(session cookie)── Next app ─── E2B SDK ──► sandbox create/pause/resume/terminate
   │                            │ ▲                        │
   │   server actions,          │ │                        │  E2B template (Docker image:
   │   telemetry beacon POST ───┘ │                        ▼   bun, git, claude CLI, daemon)
   │                              │           ┌────────── E2B sandbox ───────────┐
   └──(WSS, short-TTL HMAC token)─┼─────────► │ workbench daemon (Bun)           │
                                  │           │  ├─ PTYs            (terminal)   │
                                  ▼           │  ├─ AgentProvider → Claude SDK   │
                           Postgres ◄─────    │  ├─ fs read/write, git ops       │
                                  ▲      \    │  └─ telemetry forwarder          │
                                  │   Inngest │ /home/user/repo   (clone)        │
                (daemon token)    │   rollups │ /home/user/worktrees/<slug>      │
   Hono :4000 ◄───────────────────┴────────── └───────────────┬──────────────────┘
   /api/workbench/daemon/git-credentials                      │ git push
   /api/workbench/daemon/agent-credentials                    ▼
   /api/workbench/daemon/telemetry             GitHub ──► webhooks ──► existing 04/07 pipeline
```

Three planes, deliberately separated:

- **Control plane (Next).** Auth, sandbox lifecycle, worktree and session records, browser telemetry. Cookie-scoped, server actions and one beacon route.
- **Interactive plane (browser ↔ daemon).** One multiplexed WebSocket straight to the sandbox: agent streams, terminal bytes, file operations. Our servers never relay a keystroke.
- **Daemon plane (sandbox → Hono).** The daemon is exactly the "non-web client" the Hono server exists for: it fetches short-lived git credentials, escrows the Claude token, and posts sandbox-side telemetry, authenticated by a hashed per-sandbox token.

The "web app never fetches Hono" rule survives intact: the browser talks to Next and to the daemon (the documented WebSocket exception), never to Hono. `CLAUDE.md`'s topology paragraph gains one sentence naming the browser↔daemon WebSocket.

---

## Product-defining constraints

Inherited from business-platform and extended:

### 1. Everything captured is disclosed first

Behavioral capture goes far beyond disclosure V1 (milestones, PR facts, aggregate code shape). A workbench assessment therefore requires **disclosure V2** at acceptance, which says in plain words: the company will see your prompts and their timing, your agent transcripts, how long you spent reviewing diffs, your manual edits, and your terminal commands. The V1 mechanism carries this unchanged — `disclosureVersion` on the assessment row, dashboards render only what the accepted version permits, never retroactive.

### 2. The candidate's credentials stay the candidate's

The agent runs on the candidate's own Claude subscription. Their OAuth token is encrypted at rest, decrypted only into their sandbox's environment, never readable by the company, and survives freeze (it is theirs, useful for their next assessment). The only GitHub credential in the sandbox is a one-hour installation token scoped to their one repository.

### 3. The sandbox is the permission boundary

Inside it, the agent runs unconstrained (`bypassPermissions`) and the terminal is a real shell with open egress. The candidate can only reach their own repository and their own Anthropic account; the worst they can exfiltrate from their own sandbox is their own credentials.

### 4. Local work is tolerated, not punished

The candidate remains a push collaborator. Work done locally still lands through webhooks and still counts; behavioral metrics are simply partial, and the dashboard says what share of commits came through the workbench rather than penalizing the remainder. Absence stays neutral (business-platform Constraint 4).

### 5. GitHub remains the source of truth for code

Worktree branches push to the real repository. Nothing in this series stores a copy of the repo outside the sandbox, and terminating a sandbox never loses pushed work.

---

## Decision log

| Decision | Chosen | Rejected | Why |
|---|---|---|---|
| Domain name | `workbench` | `workspace`, `session` | "Workspace" already means organization across this product; "session" is Better Auth's word. A collision poisons grep, enums, and store names. |
| Sandbox host | E2B, behind a `SandboxProvider` type | Fly Machines, Modal, self-hosted Docker | Purpose-built agent sandboxes: sub-second create from a template, pause/resume with filesystem+memory snapshot, per-port public URLs, a TS SDK. The provider type keeps the exit open. |
| Where the agent runs | Inside the sandbox | On our servers, operating the sandbox remotely | The SDK's value is its native tool loop against a real filesystem. Server-side would re-export the sandbox FS/shell as custom tools — rebuilding what the SDK gives free — and would put the candidate's Claude token in our runtime. |
| Agent funding | The candidate's own Claude subscription, hard requirement | Platform API key; company key | The user's call. Company-funded keys (with limits) or company subscriptions are the recorded next step, as an `AgentProvider` credential variant, not a redesign. |
| Vendor SDK exception | `@anthropic-ai/claude-agent-sdk` in the daemon only | Routing agent traffic through OpenRouter | The OpenRouter-only rule governs *our* LLM spend on *our* servers. The daemon runs on candidate credentials in candidate compute; our servers never hold the token or make the calls. Prompt-quality scoring stays on OpenRouter. |
| Browser transport | One multiplexed WebSocket, browser → daemon direct | SSE per stream relayed through Next | The terminal decides it: xterm needs low-latency bidirectional bytes, and a relay puts a stateful hop in every keystroke plus a connection per stream. Direct WS also survives our deploys mid-session. |
| Which assessments use it | Per brief: `assessment_brief.environment` (`local` \| `workbench`), pinned onto `assessment` at issue like `briefVersion` | Every assessment moves to the workbench | Disclosure V2 and the subscription requirement must only apply where the workbench is actually used, and existing local-mode assessments must keep behaving exactly as `06` shipped them. |
| Repo in the sandbox | Clone of the same provisioned repository; worktrees push back | A sandbox-local repo synced at submit | Keeps the entire 04/07 ingestion pipeline and the PR submission flow untouched, and keeps GitHub the source of truth. |
| Worktrees | Literal `git worktree`s in one clone | Separate clones per branch | Shared object store, instant creation, one fetch. It is also simply the true name for the left rail. |
| Git auth in the sandbox | Credential helper minting 1-h installation tokens on demand via Hono | Long-lived token in the sandbox env; candidate's OAuth token | The candidate's Better Auth GitHub token has `read:user user:email` only — it cannot push. Installation tokens are already scoped to one repo, and on-demand minting means nothing durable sits on disk. |
| Commit attribution | Git author = candidate's noreply identity | Committing as the App bot | `assessment_commit.isCandidateAuthored` keys on the commit author. The pusher becomes the App; authorship stays the candidate's, and 07's metrics keep working unmodified. |
| Claude connect flow | `claude setup-token` run by the daemon in a wrapped PTY | Pasting a token into our UI; scraping `~/.claude` | The flow needs a terminal and we have one. The token never appears in browser JS and never crosses our UI; the daemon parses it and escrows it directly to Hono. |
| Token storage | AES-256-GCM in `candidate_agent_credential`, keyed by `INTEGRATION_ENCRYPTION_KEY` | Plaintext column; per-assessment storage | The crypto helper is the one business-platform `10`/`11` already specified; building it here means they inherit it. Candidate-scoped because the subscription is the person's, not the assessment's. |
| Telemetry storage | Append-only `assessment_session_event` + precomputed rollups | Metrics computed on read (the 07 pattern) | 07's metrics derive from hundreds of rows; behavioral metrics derive from tens of thousands of events per assessment. Raw events are the audit trail; rollups are the read path. |
| Prompt text | Stored, and visible to the company under V2 | Metrics only | The user's call. The prompt is the work product being assessed when AI assistance is assumed; V2 says so before acceptance. |
| Uncommitted work | Push real commits on pause; warn about stale uncommitted changes | Shadow autosave refs | Auto-commits would pollute `assessment_commit` and the authorship metrics unless filtered like `isBaseline` everywhere. Warn-only is honest; revisit if loss actually bites. |
| Submission | Unchanged: PR on GitHub, Submit on the platform | In-workbench PR creation | An installation-token PR is authored by the App bot; the candidate's PR should be the candidate's. The workbench links to the compare page. |
| Frontend state | Zustand (first use in the repo), thin actions over pure reducers | `useReducer` per component | N agent streams must keep appending while their tab — or their whole worktree — is unmounted, and three panes plus telemetry observe the same transitions. The reducer discipline (`reduce-search-terminal.ts`) is kept: stores are wiring, reducers are the tested logic. |
| Diff rendering | `@codemirror/merge` over (baseline, current) file pairs | diff2html; hand-rolled unified diff | Shares CodeMirror's theme and language machinery, so diffs are syntax-highlighted and dark-mode correct for free. diff2html brings its own CSS universe that cannot speak semantic tokens. |

---

## Schema overview

New tables, by PR. Same conventions as every series: `text` ids with `$defaultFn(crypto.randomUUID)`, `$onUpdate` on `updatedAt`, every DB enum declared twice (`pgEnum` in `schema.ts`, TS enum in `src/lib/enums/workbench.ts`).

| PR | Tables | Enums |
|---|---|---|
| 01 | — | — |
| 02 | `assessment_sandbox`; `environment` column on `assessment_brief` and `assessment` | `sandbox_provider`, `workbench_sandbox_status`, `assessment_environment`; TS `AssessmentDisclosureVersion` gains `V2` |
| 03a | `assessment_worktree` (default row only) | `worktree_status` |
| 03b | — | — |
| 04 | `assessment_session_event` | `assessment_session_event_kind`, `session_event_source` |
| 05 | `candidate_agent_credential` | `agent_provider`, `agent_credential_status` |
| 06 | `assessment_agent_session`, `assessment_agent_message` | `agent_session_status`, `agent_message_role` |
| 07 | — | — |
| 08 | — | — |
| 09a | `assessment_workbench_metrics` | — (TS-only `WorkbenchDisclosureKind`, `DashboardAudience`) |
| 09b | `assessment_prompt` | `prompt_score_status`; `llm_call_stage` gains `workbench_prompt_score` |
| 09c | ~~`assessment_reasoning_snapshot`~~ (dropped) | ~~`reasoning_snapshot_trigger`, `reasoning_snapshot_status`~~ (dropped); `llm_call_stage` keeps `workbench_reasoning_graph` as a retired value |
| 10 | — | `assessment_session_event_kind` gains `preview_port_opened`, `preview_port_closed`, `preview_opened` |
| 11 | `assessment_chat_thread`, `assessment_chat_message` | `assessment_chat_message_role`, `assessment_chat_message_status`; `llm_call_stage` gains `recruiter_assessment_chat` |

Cascades follow the house rule: everything under an assessment cascades from `assessment` (which cascades from `candidate_profile` — a candidate who deletes their account takes their sandbox records, transcripts, and events with them). `candidate_agent_credential` cascades from `candidate_profile` directly. Terminating a sandbox deletes nothing; rows are history.

---

## PR index

| # | Doc | Goal | Depends on |
|---|---|---|---|
| 01 | [`01-dashboard-route-groups.md`](./01-dashboard-route-groups.md) | Split the candidate dashboard into route groups so a full-viewport surface can exist; zero visual change | — |
| 02 | [`02-sandbox-platform.md`](./02-sandbox-platform.md) | `SandboxProvider` + E2B, sandbox lifecycle, the gated workbench shell with resizable panes, disclosure V2 | 01 |
| 03a | [`03a-daemon-protocol-git.md`](./03a-daemon-protocol-git.md) | The daemon, the WebSocket protocol and its auth, the Hono daemon API, clone + git identity + credential helper | 02 |
| 03b | [`03b-terminal.md`](./03b-terminal.md) | The PTY, the `terminal` channel, the xterm drawer, the shell hook | 03a |
| 04 | [`04-telemetry-ingest.md`](./04-telemetry-ingest.md) | Raw event table, both ingest edges, the browser telemetry layer with idle/dwell machines | 03a, 03b |
| 05 | [`05-claude-credential.md`](./05-claude-credential.md) | Connect a Claude subscription: setup-token flow, encrypted escrow, injection, revocation | 03a, 03b |
| 06 | [`06-agent-sessions.md`](./06-agent-sessions.md) | `AgentProvider` + Claude impl, chat sessions as tabs, durable transcripts, the stores | 04, 05 |
| 07 | [`07-worktrees.md`](./07-worktrees.md) | Multiple worktrees: create/delete, the left rail, per-worktree sessions, rebuild on recreate | 06 |
| 08 | [`08-editor-and-diff.md`](./08-editor-and-diff.md) | CodeMirror editor, file tabs and quick-open, the diff panel, review-dwell capture | 06 |
| 09 | [`09-metrics-and-insights.md`](./09-metrics-and-insights.md) | Rollup metrics, prompt-quality scoring, the reasoning reconstruction, the recruiter's workbench panel (split 09a/09b/09c) | 04, 06, 07 |
| 10 | [`10-app-preview.md`](./10-app-preview.md) | Run the app in the sandbox and open it: port detection, the Preview menu, Node in the template | 04, 06 |
| 11 | [`11-recruiter-assessment-chat.md`](./11-recruiter-assessment-chat.md) | Recruiter chat with read-only tools over one assessment's record | 09 |

01 → 02 → 03a → 03b is the spine; nothing renders without it. 03 was split at the terminal: 03a is the daemon, the protocol and git, 03b is the PTY and xterm, whose native-module risk it isolates. 04 and 05 both hang off 03b (05 reuses its PTY machinery) and can land in either order. 06 needs both (transcripts flow through 04's ingest; the agent needs 05's token). 07 and 08 are independent of each other after 06. 09 closes the loop; 09 and 11 are the PRs the business side sees. 09 was split vertically after 01–08 shipped: 09a is the rollup and the V2 disclosure branch, 09b is prompt scoring with the transcript viewer, 09c is the cron-gated reasoning graph — each ships its own recruiter UI, 09a first, then 09b and 09c in parallel. 11 is the follow-on that puts a tool-using assistant over everything 09 writes. 10 was added after the series was written; it needs only 06's toast and `useTelemetry`, so it can land any time after 06, in any order relative to 07–09.

A deployment that stops after 03b has a browser terminal on a real clone — already usable. One that stops after 06 has the full agent experience on a single branch. Worktrees, editor, and metrics are additive.

---

## Glossary

| Term | Meaning |
|---|---|
| **Workbench** | The browser coding environment for one assessment: sandbox + daemon + UI. |
| **Sandbox** | One E2B container bound to one assessment, holding the clone, worktrees, PTYs, and the agent. |
| **Daemon** | The Bun process inside the sandbox that terminates the browser WebSocket and supervises everything else. |
| **Worktree** | A `git worktree` on its own `workbench/<slug>` branch; the unit the left rail lists. |
| **Agent session** | One Claude Agent SDK conversation, bound to one worktree, rendered as one tab. |
| **Session event** | One append-only behavioral fact, from the browser or the daemon, in `assessment_session_event`. |
| **Dwell** | Accrued time a surface (the diff panel) was visibly, attentively open. A pure state machine, not a timer on mount. |
| **Disclosure V2** | The new acceptance text covering behavioral capture, including prompt visibility. |
| **Daemon token** | The random per-sandbox secret (stored hashed) that authenticates the daemon to Hono. |
| **Workbench access token** | The short-TTL HMAC token a server action mints for the browser's WebSocket upgrade. |
| **Preview** | A server the candidate (or the agent) runs in the sandbox, opened in a new tab through E2B's per-port public host. |

---

## Assumptions this series was written under

- **E2B pause retention outlasts every deadline** (`02`): paused sandboxes are retained on the order of weeks, past any `deadlineDays` in use. If a pause expires, the recovery path is sandbox recreation from remote branches, losing only unpushed work — designed in `02`/`03`, but as the exception, not the norm.
- **A Claude subscription is a hard requirement** (`02`, `05`): the acceptance screen says so, and a candidate without one cannot start a workbench assessment. The recorded future: the company provides an API key with limits, or a company subscription, as a new credential source in `05`'s table — additive, not a migration.
- **The candidate keeps push access** (`02`, `09a`): hybrid local work is tolerated; the dashboard reports workbench coverage rather than enforcing exclusivity. Reversal (downgrade to `pull` for workbench assessments) is a provisioning-time permission change, not a schema change.
- **Prompts are company-visible under V2** (`02`, `09b`): the single most privacy-sensitive call in the series, made deliberately. Reversal to metrics-only is a dashboard predicate and a disclosure edit, not a storage change — the events are stored either way.
- **One sandbox per assessment, one browser at a time** (`02`, `03a`): a second tab attaches to the same daemon; the design fences duplicate agent streams but does not support two active browsers editing at once.
- **The webhook pipeline needs no changes** (`03a`): pushes from the sandbox are ordinary pushes. The one thing `03a` must verify in code before relying on it: ingestion keys on commit *author*, never on *pusher* (the pusher becomes the App bot).
- **The daemon is reachable from the sandbox to Hono** (`03a`): in production the Hono origin is public; in development a tunnel URL via `WORKBENCH_API_PUBLIC_URL`, mirroring the existing webhook-proxy pattern.
- **Submission flow untouched** (`README`, `06`): the workbench adds a "create a pull request" link, never a PR-creating button.

---

## Open questions

Questions that reach across the series. Per-PR questions live in each doc.

- **Does the candidate see their own behavioral metrics?** V1 established the mirror principle — the candidate sees what the company sees. Applied to V2 that means their own prompt-quality scores and review-time metrics, which may shape behavior mid-assessment (gaming the dwell timer, padding prompts). `09a` resolves this toward mirroring after submission rather than live, but the tension is real and the disclosure wording depends on the answer.
- **Time limits in the workbench.** `dueAt` exists; whether the header shows a countdown, and whether expiry hard-closes a live session, is product tone as much as design. Currently: display-only, matching `06`'s expiry posture.
- **Spend controls.** E2B compute per assessment is bounded by pause-on-idle and terminate-on-freeze, but there is no per-organization budget or usage surface. Becomes urgent the moment assessments are paid.
- **Caps.** Worktrees per assessment and concurrent agent turns per sandbox have soft caps in `03a`/`06`; whether they need to be product-visible limits is open.
- **Accessibility of the recorded terminal.** Terminal commands are captured as events; whether the company sees the raw command stream or only counts is decided in `09b` the same way prompts were — currently: visible under V2, same as prompts.
- **A second agent provider.** The `AgentProvider` seam is designed for a Codex-style CLI; nothing in the series exercises it. The first real second provider will tell us whether the normalized event union was drawn correctly.
