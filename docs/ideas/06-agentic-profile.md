# 06 — Agentic Profile

> **Plan:** v1, collection only (connect a machine, backfill, live capture, condensed on the device), is designed in [`../plans/agentic-profile/`](../plans/agentic-profile/README.md). Digests, the profile view and search remain as described here.

Let a candidate opt in once and have every Claude Code session on their machine feed a profile of how they work with AI agents, including the sessions they ran before they signed up. The profile is summarised, embedded, and searchable in natural language.

---

## The thesis

> **How someone works with an agent is now part of how they work. It is visible in their transcripts, and those transcripts already exist on their machine.**

The own-harness series in `docs/plans/own-harness/` can capture a Claude Code session in detail: prompts, tool calls, sub-agents, compaction, permission decisions. But only inside one assessment. Every token is an HMAC over the assessment id, every table has `assessment_id NOT NULL`, and hooks are only ever written at project level. The capture ends when the assessment does.

Most of a candidate's agentic work never happens inside an assessment. It happens in their side projects, their day job and their open-source work, over months. A profile built from that work would answer questions no resume or GitHub graph can:
- What do they build with agents?
- How do they prompt?
- Do they verify what the agent produced?
- Do they plan before they run?
- How often do they course-correct?

And a recruiter could ask those questions in plain English.

---

## Why now

Both halves are mostly built.

- **Capture.** `08e-transcript-sync.md` already designs an incremental, byte-offset transcript upload and a pure JSONL line parser moved into `src/lib/`. The redaction (`redactSecrets`, `redactToolUseDetail`, the sensitive-file patterns) and the metric definitions in `compute-workbench-metrics.ts` are pure functions that do not care whether an assessment exists.
- **Search.** `profile_chunk` already has a 1024-dimension embedding with an HNSW index and a full-text index beside it. `chunks-embed-profile` embeds any row whose embedding is null, and the hybrid retrieval in `src/server/services/search/` returns whatever chunks exist. Agentic data only needs to arrive as new chunk types for search to find it.

What is missing is a capture scope wider than one assessment, and a way to get history in.

---

## Backfill is the same path as live capture

Claude Code writes every session to `~/.claude/projects/<encoded-cwd>/<sessionId>.jsonl`, and sub-agents to `<sessionId>/subagents/`. Each line carries the `cwd`, git branch, timestamp, Claude Code version, token usage and model. The transcript is richer than the hook stream and is the only record of anything that happened before the candidate joined.

If the live hook's only job is to upload "transcript bytes since the last offset" when a turn stops, then backfill and live capture are the same ingest. A backfill is just a range that starts at zero. That gives us one parser, one route and one set of fixtures.

Two facts found on a real machine shape the product:
- **Volume.** One heavy user had 1,072 sessions across 279 projects, 3.1 GB in total, almost all of it tool output. Condensing on the device keeps prompts, assistant text, tool names, paths and commands, and drops tool outputs and file contents. That takes the upload from gigabytes to megabytes, and it keeps employer code off our servers.
- **Retention.** Claude Code deletes transcripts after 30 days by default (`cleanupPeriodDays`), and the oldest file on that machine was 27 days old. Backfill reaches back about a month, not a career. The installer should raise the setting the day the candidate connects; every day before that is history lost.

---

## The thinnest useful version

1. **Connect.** The candidate runs one command (`bunx @kismet/harness profile`) and approves the device in the browser. They get a candidate-scoped device token that they can revoke, not an assessment token.
2. **Backfill.** The command scans `~/.claude/projects` and groups sessions by git remote, read from each transcript's `cwd` because directory names are lossy. It pre-ticks real repositories and leaves `$HOME`, `/tmp` and non-repositories unticked. It shows a condensed preview, then uploads resumably and idempotently, redacted on the device. A browser drag-and-drop of `.jsonl` files or a zipped folder is the fallback, condensed in a Web Worker with the same pure code.
3. **Live capture.** The same command offers to merge async `Stop`/`SubagentStop`/`SessionEnd` hooks into the user-level `~/.claude/settings.json`, with a backup and a marker so uninstall removes exactly what it added. It skips assessment repositories, which already carry committed capture, and says so when enterprise `allowManagedHooksOnly` blocks user hooks.
4. **Digest.** A cheap model turns each session into a structured digest:
   - the kind of task;
   - the technologies;
   - the outcome;
   - working-style signals (verification, planning, sub-agent use, course corrections);
   - a short summary.

   The candidate reviews the digests and can hide or edit them before anything is visible.
5. **Profile and search.** A per-candidate rollup covers facets and a narrative, "how they work with agents". It appears on the candidate's profile and the recruiter's lead view, and it becomes new `profile_chunk` types that the existing search embeds and retrieves.

Later:
- agent sessions as evidence for resume claims;
- adapters for Codex, Cursor and Gemini transcripts through the same condenser;
- assessment sessions promoted into the profile with consent.

---

## Provenance

Against the ladder in [`03-candidate-supplied-evidence.md`](./03-candidate-supplied-evidence.md), a transcript is **Stated**. The candidate controls the machine that wrote it, and JSONL is editable. Live capture is harder to fake than an import but is still Stated.

The one way up is corroboration. When a session's git remote and time window line up with commits the platform already read from GitHub, the session is **Checked** against something the candidate did not produce. The profile should label every signal with its rung: *imported*, *live-captured* or *corroborated*. It should never let an uncorroborated digest move a claim verdict.

---

## Questions it had to answer

- **What do we keep from a transcript?** **The condensed transcript, in storage, plus the digests.** Keeping it lets digests be regenerated as models improve. Tool outputs, file contents and thinking text are never uploaded.
- **What can a recruiter see?** **Summaries, facets and the narrative only.** Prompts are never shown to a recruiter verbatim.
- **What happens to a project the candidate has not decided on?** ~~Live capture ingests and digests it but keeps it private.~~ **Revised in the v1 plan (2026-09-29): live capture announces it by name only, and nothing uploads until the candidate includes it** ([03 → Opt-in rule](../plans/agentic-profile/03-ingest-and-storage.md#opt-in-rule)). The transcripts wait on disk, so nothing is lost if they decide later.
- **A new domain, or nullable `assessment_id` on the assessment tables?** **A new domain.** Assessments stay observed, time-boxed and gated by a disclosure version; the profile is candidate-owned, long-lived and self-reported. The two share pure helpers, not tables.

---

## What it depends on

- **The transcript parser move in `08e-transcript-sync.md`.** Both paths need the same parser, so it lands first or together.
- **A privacy posture for work done for an employer**, the same blocker [`03-candidate-supplied-evidence.md`](./03-candidate-supplied-evidence.md) records for private repositories. Per-project opt-in, dropped tool outputs and pre-publication review are mitigations, not a posture.
- **A candidate settings surface.** There is none today; the only candidate-level control is the `isSearchable` toggle in the account menu.

---

## Open questions

**Is a candidate allowed to upload transcripts of their employer's work at all?** The candidate owns the machine but may not own the code or the prompts. Per-project opt-in puts the decision on them. Whether the platform needs terms that say so, or should refuse repositories whose remote belongs to an organisation the candidate lists as a current employer, is undecided.

**How much is a digest per session worth paying for?** A heavy user brings about a thousand sessions on first import. Skipping trivial sessions (a handful of prompts), batching, and digesting only projects the candidate has not hidden all cut the bill. The threshold is a guess until there is a real corpus.

**Should imported and live-captured sessions be weighted differently in search?** Both are Stated. Live capture is harder to fabricate at scale, but ranking on it rewards candidates who happened to connect earlier.

**Does the working-style narrative help recruiters or flatten candidates?** "Verifies agent output before committing" is useful. "Uses plan mode 40% of the time" may be noise that reads as signal. The facets worth surfacing should be chosen from what recruiters actually query, not from what is easy to count.

**What stops the transcript format from breaking the pipeline?** The format is internal to Claude Code and changes between versions. The parser must key on each line's `version`, skip what it does not know silently, and keep fixtures per version, the same discipline `08e-transcript-sync.md` sets. A format change that drops a field we rely on has no fix but a new parser.
