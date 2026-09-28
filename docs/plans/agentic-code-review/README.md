# Agentic code review: plan series

This series moves the `code_quality` eval off our own single-shot judge and onto a purpose-built coding agent. **OpenCode** comes first; the **Claude Agent SDK** comes later behind the same seam. The agent runs headless in E2B, and one VM serves up to 8 candidates' reviews at once.

Written 2026-09-28 against main `88583a1`. Each PR has its own doc. Where a PR doc and this README disagree, the PR doc wins.

## Why

Today `code_quality` (R1, [r1-eval-pipeline-code-quality.md](../timed-assessments/mvp/r1-eval-pipeline-code-quality.md)) is a single structured completion:

- **The input is thin.** One GitHub `compare` call gives per-file patch text only. It's capped at 300 files and at 120k characters (`ASSESSMENT_EVAL_MAX_DIFF_CHARS`), and files that don't fit are skipped whole. The judge never sees:
  - a whole file;
  - the callers of a changed function;
  - the tests next to it;
  - the conventions of the code around it.
- **The routing is wrong.** `createStructuredCompletion` tries union-alpha first with no provider block, so candidate code goes out without ZDR ([B1](../metrics-cleanup/b1-structured-completion-model-routing.md)).
- **We maintain a harness** (diff budgeting, prompt layout, retry plumbing) that coding agents already do better.

**What stays the same:**
- the eval contract: dimensions, level descriptors and the output schema shape;
- verified citations;
- the `assessment_eval_run` row and its claim, store, fail and re-run lifecycle;
- the A1 answer-board UI.

**What changes:**
- the review runs as an agent inside the candidate's checked-out repo;
- citations point at line ranges in the file at the submitted head;
- the model is reached through our own metered proxy, which forces ZDR.

## Decisions

| Topic | Decision |
|---|---|
| Agent | OpenCode (`opencode serve` + `@opencode-ai/sdk`), pinned. A Claude Agent SDK driver comes later. |
| Model | `MODEL_ASSESSMENT_EVAL` (deepseek) through OpenRouter, reached **only** through our proxy. The key never enters the VM. |
| Packing | Inngest `batchEvents { maxSize: 8, timeout: "45s" }` gives one E2B VM per batch and one `opencode serve` process per candidate ("slot"), each running as its own unix user. At most 4 review VMs are live at once, enforced by a Postgres capacity gate, because Inngest concurrency doesn't count sleeping functions. |
| VM lifetime | The VM lives for its batch only. There is no warm pool; one is an upgrade path if boot latency ever matters. |
| Cost cap | $1 per run, enforced by the proxy. |
| Clone | Partial clone (`--filter=blob:none`) of head and baseline, with the changed blobs prefetched while the token is present. |
| Citations | `{ path, startLine, endLine, quote }` at head. The range must overlap lines the candidate changed. |
| Rollout | A server env `CODE_QUALITY_REVIEW_ENGINE = structured \| agent` (C4), then a cutover PR (C5) that deleted the old path and the switch. |
| Other evals | `ai_collaboration` and `engineering_process` are untouched. Runnability (R4) later reuses the template, runner and proxy, but keeps one VM per candidate because it executes code. |

### Cost, roughly

An E2B VM with 2 vCPU and 4 GiB costs about $0.17/hr.

| Setup | Cost per review |
|---|---|
| One VM per candidate, ~8 min each | ≈ $0.02 |
| 8 candidates per VM, ~12 min per batch | ≈ $0.004 |

LLM tokens dominate either way. Packing mostly buys E2B concurrency headroom (the workbench shares the plan's limit) and saves boot and clone overhead. The per-run proxy cap is the cost lever that matters.

## Architecture

```text
collect-assessment → run-evals.ts (unchanged) → "assessment/eval-run.requested" { runId, eval, organizationId, attempt }
                                                   │ if eval == code_quality  (engine = agent)
                                                   ▼
review-code-quality-batch  (batchEvents 8 / 45s; live VMs capped by a Postgres capacity gate)
  claim ─► [reserve ─► sleep 60s]* ─► start ─► [sleep 30s ─► poll]* ─► collect ─► store-<runId> …
            │                                  │
            │  one E2B "recruit-me-reviewer" VM │ reads report.json + cited-files.json per slot,
            │  /review/<slot>/repo   × up to 8  │ verifies citations, kills VM, revokes tokens
            │  runner as unix user reviewer<slot> → opencode serve (own port, XDG dirs, run token)
            │        └─► POST {WORKBENCH_API_PUBLIC_URL}/api/evals/model/openrouter/v1/chat/completions
            ▼                                            (Hono proxy: auth run token, force model + ZDR,
         clone.sh with a one-shot GitHub token             meter usage → llm_usage + cost_nano_usd, cap → 402)
```

**Trust model.** Candidate code is never executed. The agent can read, grep, glob and list, and it can run `git diff`, `git log` and `git show`. Nothing else is allowed.

That is why sharing a VM is safe:
- each slot runs as its own unix user and owns a `chmod 700` directory, so even a bash escape can't read another candidate's repo;
- each slot's agent is rooted in its own repo;
- `external_directory` is denied;
- symlinks are checked out as plain files;
- candidate-committed OpenCode config and plugins are quarantined before OpenCode starts.

The run token sits in the runner's environment. It is worth at most the rest of one run's $1 cap.

## PRs

| Doc | PR | What it does |
|---|---|---|
| [C1](c1-model-proxy-and-run-tokens.md) | `feat(evals): metered model proxy and run-scoped tokens` | Adds 3 `assessment_eval_run` columns (migration), mint/revoke/authenticate services and an OpenAI-compatible Hono proxy. The proxy forces model + ZDR, meters into `llm_usage` + `cost_nano_usd`, and enforces the cap. Unreachable until C3. |
| [C2](c2-line-citations-and-agent-prompt.md) | `feat(evals): line-range code citations and the agent review prompt` | Adds a pure line-citation schema and verifier, a changed-line parser, the v2 agent prompt and retry builders, and a UI branch that renders line citations beside old hunk ones. No behaviour change. |
| [C3](c3-reviewer-template-and-runner.md) | `feat(evals): reviewer template, OpenCode runner and review sandbox` | Adds the `reviewer-runner/` package, the E2B template, `clone.sh`, the server sandbox module, slot services and a dev smoke script. **Spike gate:** proves OpenCode headless end to end on one real submission. |
| [C4](c4-batch-review-workflow.md) | `feat(evals): batched agentic code-quality reviews` | Adds the Inngest batch function (claim/start/poll/collect/store), the engine switch, the stuck-run sweep and error mapping. |
| [C5](c5-cutover.md) | `refactor(evals): cut code quality over to the agent reviewer` | Deletes the structured path and the engine switch, and makes prompt v2 current. The parity run was skipped. |

## Order

- **C1 and C2 can start together.** C1 is server plumbing plus a migration. C2 is pure `src/lib` code plus UI, with no shared files except `src/lib/constants/code-review.ts`. Whichever lands second adds its constants to that file.
- **C3 needs C1 and C2.** The runner imports C2's verifier and prompt types, and the smoke script needs C1's proxy.
- **C4 needs C3.** C5 needs C4.

## What the user runs

| After | Command / action |
|---|---|
| C1 | `bun run db:generate` then `bun run db:migrate` (3 new columns) |
| C3 | `cd reviewer-runner && bun run build && bun run build:template`, set `E2B_REVIEWER_TEMPLATE_ID`, have cloudflared available, then run the smoke script with the stack up |
| C4 | Set `CODE_QUALITY_REVIEW_ENGINE=agent` in dev, run the stack + Inngest dev server, then `bun run ops:run-evals` for several assessments |
| Any change to `reviewer-runner/` | Rebuild the template |

## Later (not planned yet)

- **Claude Agent SDK driver.** A second driver in `reviewer-runner/drivers/`, plus the proxy's Anthropic `/v1/messages` passthrough from [r4a](../timed-assessments/mvp/r4a-runnability-sandbox-and-proxy.md), plus the SDK's native linux binary in the template.
- **Runnability (R4a/R4b)** rebased on this template, runner and proxy. It keeps one VM per candidate and a Bash-capable agent.
- **Warm pool** (a `reviewer_host` table and slot leases) if the 45s batching wait plus cold boot ever matter.
- **E2B egress allowlist** (proxy + github.com only) as defense in depth.
