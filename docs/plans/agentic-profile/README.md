# Agentic profile: plan series (v1, collection only)

This series builds the **collection substrate** for [idea 06](../../ideas/06-agentic-profile.md). A candidate connects their machine once, their existing Claude Code transcripts are backfilled, and every later session uploads continuously, condensed on their device, into a store scoped to the candidate rather than to one assessment.

v1 only collects. Nobody except the candidate sees anything, and no model reads anything. The product is still an assessment tool for employers. This series exists because the data has a clock on it:

> Claude Code deletes transcripts after 30 days by default (`cleanupPeriodDays`). Every day a candidate is not connected is a month-old day of history lost for good. Digests, a profile view and recruiter search can all be built later over data we already hold. History cannot be built later.

These are design documents, and no application code ships with them. The docs are organised by **moving piece**. The [PR plan](#pr-plan) below maps them onto three PRs, and some docs are split across two PRs. Each doc names the existing files it reuses by path.

---

## Scope

| In v1 | Not in v1 |
|---|---|
| Connect a machine from the candidate dashboard (copy one command) | Device login (`candidate-cli/03-device-login.md`); it can replace the copied command later |
| Backfill `~/.claude/projects` and raise `cleanupPeriodDays` | LLM digests, rollups, a narrative |
| User-level Claude Code hooks for live capture | Anything a recruiter can see, and any search over this data |
| On-device condensing and redaction | Cursor, Codex, Gemini or Copilot transcripts |
| Candidate page: devices, projects, include/exclude, delete | Using transcripts as evidence for claims (idea 03 provenance rungs) |

---

## Decisions (made by the user on 2026-09-29)

| Decision | Chosen |
|---|---|
| How a machine connects | **Copy a command.** The dashboard mints a 10-minute, single-use setup token and shows `npx @kismet/cli profile connect <token>`. The CLI exchanges it for a revocable device token |
| What leaves the machine | **Condensed transcripts only.** Prompts, assistant text, tool names and redacted tool inputs, token usage. Tool outputs, file contents, edit bodies, images and thinking text never leave the device |
| Who decides what is captured | **The candidate, per project, opt-in.** Backfill uploads only projects they tick, and nothing is pre-ticked. A project first seen by live capture sends its name only and waits as `pending`; its transcripts stay on the machine until the candidate presses **Keep**, then the backlog uploads. Excluding a project deletes its data and stops future uploads (revised 2026-09-29: live capture previously uploaded new projects before review) |
| Where it lives | **A new domain**, not nullable `assessment_id` on the assessment tables (idea 06). The two share pure helpers, not tables |

---

## Topology

```text
Candidate machine                               Next.js :3000                     Hono :4000 (server/)
┌──────────────────────────────────────┐       ┌───────────────────────────┐     ┌────────────────────────────────────┐
│                                      │       │ /dashboard/agentic-profile│     │ /api/agentic-profile                │
│                                      │       │  consent + "Generate"     │     │  POST /devices/exchange  (setup tok)│
│ kismet profile connect <token> ──┼───────┼──► (setup token, 10 min)  │     │  GET  /me                (device)   │
│   exchange ──────────────────────────┼───────┼───────────────────────────┼───► │  DELETE /devices/current (device)   │
│   scan ~/.claude/projects            │       │  devices / projects /     │     │  POST /projects          (device)   │
│                                      │       │  keep /                   │     │  POST /sessions/ranges   (device)   │
│   pick projects, condense, upload ───┼───────┼───────────────────────────┼───► │     │                               │
│   raise cleanupPeriodDays            │       │  include / exclude /      │     │     ├─► Postgres: agentic_capture_* │
│   merge hooks into                   │       │  revoke / delete          │     │     └─► Storage: agentic-transcripts│
│   ~/.claude/settings.json            │       └───────────────────────────┘     └────────────────────────────────────┘
│                                      │
│ claude (any repo) ── Stop/SubagentStop/SessionEnd (async)
│   └─ kismet profile hook ── new or pending repo: announce name only
│                             ── included repo: read past offset, condense, POST range
└──────────────────────────────────────┘
```

The web app never calls Hono (CLAUDE.md topology). The dashboard page reads and writes the tables through server actions, and the CLI talks only to Hono.

---

## Product-defining constraints

1. **Employer code stays on the machine.** A candidate's heaviest Claude Code use is often at their day job, on code they do not own. Condensing drops every byte of tool output and file content before upload ([02](02-transcript-condensing.md)), so what we hold is how they worked, not what they worked on.
2. **The candidate controls everything, and capture is opt-in.** No transcript content leaves the machine for a project until the candidate includes it, by ticking it in the CLI or pressing **Keep** on the page ([03 → Opt-in rule](03-ingest-and-storage.md#opt-in-rule)). They can see every device and project, exclude any project (which deletes it), revoke any device, and delete all of it. There is no data the page does not show.
3. **Capture never slows a turn.** Hooks are `async`, the hook command always exits 0, and a failed upload is retried from the stored offset on the next hook.
4. **The transcript format is not ours.** It is internal to Claude Code and changes between versions. The parser keys on each line's `version`, skips what it does not know, and keeps fixtures per version.

---

## Doc index

| # | Doc | Moving piece | Ships in |
|---|---|---|---|
| 01 | [01-connection-and-devices.md](01-connection-and-devices.md) | Setup token, device token, `agentic_capture_device`, auth middleware, revoke | PR 1 |
| 02 | [02-transcript-condensing.md](02-transcript-condensing.md) | The pure transcript parser (the split 08e planned) and the condenser: condensed format v1 | PR 2 |
| 03 | [03-ingest-and-storage.md](03-ingest-and-storage.md) | Projects and sessions tables, the opt-in rule, project announcement and range upload, storage layout, exclusion and deletion | PR 1 (§1, §3, §4), PR 3a (§2) |
| 04 | [04-cli-profile-commands.md](04-cli-profile-commands.md) | `kismet profile connect / hook / sync / status / disconnect`, backfill, user-level settings merge | PR 3a (§1–3, §6), PR 3b (§4 hooks, §5) |
| 05 | [05-candidate-page.md](05-candidate-page.md) | `/dashboard/agentic-profile`: consent, connect command, devices, projects, delete, seed data | PR 1 (§5: PR 3a) |

---

## PR plan

The candidate page ships first, so the UI can be exercised long before any transcript is uploaded. It depends only on tables and services, not on the CLI or the ingest route. A seed script supplies the devices, projects and sessions the CLI would otherwise produce.

| PR | Contents | Depends on | Tested by |
|---|---|---|---|
| **1. Connection, data model and candidate page** | All of [01](01-connection-and-devices.md) (tokens, device table, Hono exchange / `me` / revoke routes, middleware, device services); [03](03-ingest-and-storage.md) §1 (project and session tables), §3 (storage layout) and §4 (candidate-control services); all of [05](05-candidate-page.md) (the page, its actions, and the `dev:seed-agentic-profile` script) | — | Vitest; the page against seeded data; a setup token exchanged with `curl` |
| **2. Condenser** | All of [02](02-transcript-condensing.md) | — (parallel with PR 1) | Vitest over fixtures |
| **3a. Backfill** | [03](03-ingest-and-storage.md) §2 (the project and range routes, `announceAgenticProject`, `ingestAgenticRange`, `normalizeGitRemote`), the pending-row follow-ups in [05](05-candidate-page.md) §5, and [04](04-cli-profile-commands.md) §1–3 and §6 (`connect`, `sync`, `status`, `disconnect`, and the `cleanupPeriodDays` raise) | PR 1, PR 2 | Vitest and Bun tests; manual: copy the command from the page, run it from source, and watch ticked projects and their sessions appear |
| **3b. Live capture** | [04](04-cli-profile-commands.md) §4 (the hook entries in the user-level settings merge) and §5 (`profile hook`) | PR 3a | Bun tests; manual: a Claude Code turn in an included repo advances its offset, and a new repo appears as `pending` |

- **One migration.** PR 1 adds all three tables and all three pgEnums, so the user runs `db:generate` and `db:migrate` once for the whole series.
- **The printed command is inert until PR 3a is published.** The page shows `npx @kismet/cli profile connect <token>` from PR 1, but `profile` only exists once PR 3a ships and the CLI is published to npm by hand. Until then the CLI runs from source (`bun run harness-cli/main.ts profile connect <token> --api <origin>`).
- **PR 3 is split in two (user's decision, 2026-09-29).** 3a is backfill: the routes, `connect`, `sync`, `status`, `disconnect`, and the `cleanupPeriodDays` raise. Backfill alone saves history from the 30-day cleanup. 3b is live capture: `profile hook` and the hook entries in `~/.claude/settings.json`. The user-level settings merge ships in 3a, because it raises `cleanupPeriodDays`, and is built as a recorded change set so that 3b only adds hook entries to it.

---

## Schema overview

All of it ships in PR 1, in one migration.

| Doc | Tables | Enums (pgEnum in `schema.ts` + TS enum in `src/lib/enums/agentic-profile.ts`) |
|---|---|---|
| 01 | new `agentic_capture_device` | `agentic_capture_consent_version` (`v1`) |
| 03 | new `agentic_capture_project`, new `agentic_capture_session` | `agentic_capture_project_status` (`pending`, `included`, `excluded`), `agentic_capture_session_source` (`backfill`, `live`) |

All three tables hang off `candidate_profile` with `ON DELETE CASCADE`, like `candidate_agent_credential` (`src/server/db/schema.ts:911`). Migrations are generated by the user (`bun run db:generate`, `bun run db:migrate`) and never written by hand.

---

## Glossary

| Term | Meaning |
|---|---|
| Setup token | A 10-minute, single-use HMAC token minted by the candidate page. It proves "this candidate asked to connect a machine" and nothing else |
| Device token | A random `rmp_…` bearer the CLI stores at mode 0600. Only its SHA-256 is stored server-side. It can be revoked |
| Source offset | A byte offset into a transcript file on the candidate's machine. The server acknowledges offsets; the CLI resumes from them |
| Condensed transcript | Format v1 JSONL records produced on the device by [02](02-transcript-condensing.md) |
| Project key | A normalised `host/owner/repo` from the git remote, or `local:<sha256(repo root)>` for a repository without one |
| Assessment repo | A repository that already carries assessment capture (committed settings marker or the CLI's install marker). Profile capture skips it |

---

## Beyond v1

Each is its own future doc:

- **Digests and rollup** (the rest of idea 06): a cheap model turns condensed sessions into structured digests, the candidate reviews them, and a rollup becomes `profile_chunk` types for search.
- **Recruiter visibility**: summaries and facets only, never prompts (an idea 06 decision). Needs an employer-blocking rule so a candidate is never shown to their current employer.
- **Provenance rungs**: label signals *imported*, *live-captured* or *corroborated* (a session whose remote and time window match commits read from GitHub).
- **Other harnesses**: Codex, Cursor and Gemini transcripts through the same condenser shape.
- **Device login**: swap the copied command for `kismet login` once `candidate-cli/03-device-login.md` ships; the device table stays.
- **Assessment sessions** promoted into the profile with consent.

---

## Open questions

- **Repositories without a remote.** v1 captures them under `local:<hash>`. Are they worth holding, or only noise from scratch folders?
- **Current-employer repositories.** Per-project exclusion puts the decision on the candidate. Should the CLI refuse, or pre-untick, repositories whose remote owner matches an employer the candidate lists?
- **`npx -y` on every Stop.** Resolution adds latency to an async hook. Is it worth recommending a global install and writing the absolute bin path into the hook instead?
- **How far to raise `cleanupPeriodDays`.** One year, or effectively never? Transcripts can be large on disk.
- **Retention after revoke.** Revoking a device keeps its data today. Should data from a revoked device expire after a period unless the candidate reconnects?
- **Consent bumps.** When `agentic_capture_consent_version` moves to `v2`, do existing devices stop uploading until the candidate re-consents on the page?
