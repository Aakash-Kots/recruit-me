# Candidate CLI: plan series

This series turns `harness-cli/` into a published, general-purpose candidate CLI, `recruit-me`, whose first product command is **`recruit-me submit`**. Today:

- **The CLI isn't publishable.** `harness-cli/` (`@recruit-me/harness` v0.1.0) is a Bun-only telemetry capture tool. It has never been published, and its `publishConfig.access` is `restricted`, so a candidate could not install it even if it were.
- **Submitting is web-only and requires a pull request.** Candidates can only submit on the web, where they have to pick a GitHub pull request (`submitAssessment` in `src/server/services/assessments/submit-assessment.ts`).

After this series, a candidate runs one command in their assessment repo:

1. The CLI checks their work, confirms with them, and submits.
2. The repo is locked.
3. Local capture is torn down.

These are design documents; no application code ships with them. Each numbered doc is one independently shippable PR, and each one names the files it reuses by path.

## The core idea

> Submitting is the candidate saying "I'm done", not choosing a pull request. The server records the final commit and locks the repository. The CLI is the most natural place to say it, because the candidate is already in a terminal in the repo.

Three decisions shape the series (made by the user on 2026-09-26):

| Decision | Chosen |
|---|---|
| Distribution | An **npm package that runs on Node** (`npx @recruit-me/cli …`). Bun users can still use `bunx` |
| Who is submitting | The candidate signs in through the **browser with a device code** (Better Auth `deviceAuthorization`), which proves the actual person. The per-assessment HMAC push and repo tokens identify the assessment, not the person |
| What gets submitted | **No pull request.** Submitting records the default branch's HEAD and freezes the repository (read-only collaborator), which already happens in `workers/workflows/assessments/freeze-repository.ts` |

## Topology

```text
Candidate terminal                         Next.js :3000                    Hono :4000 (server/)
┌──────────────────────────────┐   device  ┌──────────────────────────┐    ┌──────────────────────────────┐
│ recruit-me login  ───────────┼─────────► │ /api/auth/device/*       │    │ /api/cli  (authMiddleware,   │
│   opens browser → /device    │   flow    │ /device approve page     │    │            Better Auth bearer)│
│   stores session token 0600  │ ◄──────── │ (deviceAuthorization)    │    │  GET  /me                    │
│                              │           └──────────────────────────┘    │  GET  /assessments           │
│ recruit-me submit ───────────┼──────────────────────────────────────────► │  POST /assessments/:id/submit│
│   git preflight, TTY confirm │                                           │    └ submitAssessment        │
│   final spool flush ─────────┼──► /api/harness/telemetry (push token)    │        ├ record head sha     │
│   disconnect local capture   │                                           │        └ freeze + reconcile  │
└──────────────────────────────┘                                           └──────────────────────────────┘
```

The CLI talks to two origins: the web origin for auth, since Better Auth is mounted at `src/app/api/auth/[...all]`, and the Hono origin for everything else. Both are baked in at build time and can be overridden with an env var for development.

## Product-defining constraints

### 1. Only the candidate submits

Submitting is irreversible. An AI agent working in the candidate's repo can run shell commands and can read the committed repo token in `.claude/settings.json`. So:

- `submit` authenticates as the **user**, never with an assessment token.
- `submit` refuses to run without an interactive TTY, and the candidate must type the repository name to confirm.
- There is no `--yes` flag.

### 2. The repository is the record

The server stores the default branch's HEAD SHA at submit, before the freeze removes write access. A push that lands between submit and freeze can't change what the recruiter reviews. Other branches stay visible in the frozen repository.

### 3. One lifecycle, two surfaces

The web submit button and `recruit-me submit` call the same `submitAssessment` service. Neither surface gets rules the other doesn't have.

## PR index

| # | Doc | Goal | Depends on |
|---|---|---|---|
| 01 | [01-submit-without-pull-request.md](01-submit-without-pull-request.md) | Submit becomes "I'm done": remove the PR number, record `submission_head_sha`, a single-button web submit, recruiter view shows the final commit | — |
| 02 | [02-publishable-node-cli.md](02-publishable-node-cli.md) | Rename to `@recruit-me/cli` / `recruit-me`, port to Node, bake in origins, README, tag-triggered npm publish | — |
| 03 | [03-device-login.md](03-device-login.md) | `recruit-me login` / `logout` / `whoami` via Better Auth device authorization; `/device` approve page; `/api/cli` Hono routes | 02 |
| 04 | [04-submit-command.md](04-submit-command.md) | `recruit-me submit`: repo → assessment resolution, git preflight, TTY confirm, final flush, submit, local teardown; server-aware `status` | 01, 03 |

01 and 02 can proceed in parallel. 03 needs 02's rename and Node port, and 04 needs all three.

## Schema overview

| PR | Tables | Enums |
|---|---|---|
| 01 | `assessment`: drop `submission_pull_request_number`, add `submission_head_sha text` | — |
| 02 | — | — |
| 03 | new `device_code` (Better Auth `deviceAuthorization` plugin schema) | — |
| 04 | — | — |

Migrations are generated by the user (`bun run db:generate`, `bun run db:migrate`) and never written by hand.

## Deployment runbook (what "shipping the CLI" means)

1. **Deploy the stack.**
   - The Hono server deploys from the existing `Dockerfile` (Fly, Railway or Render) at a stable public origin. That origin is `NEXT_PUBLIC_API_URL`, and also `WORKBENCH_API_PUBLIC_URL` for harness pushes.
   - The Next app deploys to Vercel at `NEXT_PUBLIC_APP_URL` / `BETTER_AUTH_URL`.
   - A tunnel origin is fine for development but not for a published CLI.
2. **Reserve the npm scope** `@recruit-me` (an npm org). If it's taken, choose the scope before 02 merges, because the name ends up in hook commands and the dashboard's copyable commands.
3. **Set up publishing.** Configure npm trusted publishing (GitHub OIDC) for `.github/workflows/publish-cli.yml`, or add an `NPM_TOKEN` repository secret as a fallback.
4. **Tag and publish.** Tag `cli-v0.1.0`. CI runs `harness:check`, builds with the production origins, and runs `npm publish --provenance --access public`.
5. **What candidates run.** Either `npx @recruit-me/cli login` then `npx @recruit-me/cli submit` inside the repo, or `npm i -g @recruit-me/cli` once and then `recruit-me submit`.
6. **Point the dashboard at it.** The assessment page shows the `npx @recruit-me/cli submit` line next to the web submit button (04).

## Beyond v1

These build on the same login and `/api/cli` surface, and each is its own future doc:

- `recruit-me start <id>`: accept the assessment, clone the repository, and connect capture in one step.
- `recruit-me brief`: render the brief in the terminal.
- `recruit-me time`: a deadline countdown.
- `recruit-me open`: open the assessment page in a browser.
- `recruit-me doctor`: check git, the remote, the session, API reachability, and spool health.
- An update-available notice, cached daily, with an npm registry check.
- A **read-only** MCP server so the candidate's agent can read the brief and deadline. It deliberately has no submit tool (constraint 1).
- The same submit from the VS Code-family extension's command palette (`vscode-extension/`). It would reuse `/api/cli`, still confirm in a modal, and use the extension's own auth.

## Glossary

| Term | Meaning |
|---|---|
| CLI | `@recruit-me/cli`, bin `recruit-me`; the renamed `harness-cli/` package |
| Session token | The Better Auth session token the device flow returns; sent as `Authorization: Bearer` (the `bearer()` plugin is already enabled) |
| Push token / repo token | Existing per-assessment HMAC tokens (own-harness 01, 08a). They authorize telemetry only, never a state change |
| Final commit | `assessment.submission_head_sha`, the default branch HEAD read at submit |
| Local capture | The CLI's `connect` artifacts: `.claude/settings.local.json` hooks, `.claude/recruit-me-harness.json` marker, `~/.config/recruit-me/<id>.json` connection |

## Open questions

- Should `submit` also accept work on a non-default branch by recording that branch's HEAD, or keep the default branch canonical and only warn (the choice in 04)?
- Should the device flow's session have a shorter lifetime than a browser session (for example 30 days, no refresh)?
- Once 04 ships, should the web submit button stay, or be replaced with "run `recruit-me submit`" to keep one path? This series keeps both (constraint 3).
