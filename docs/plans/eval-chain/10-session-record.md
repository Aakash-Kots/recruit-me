# 10 — Session record

Part of [README](README.md). Read by [05](05-incidents.md)–[07](07-ai-collaboration-judge.md) and [11](11-approach.md). Built by [agentic-data PR 4](../agentic-data/pr4-session-record.md), on L1; PR 3a is folded into it ([pr-plan](pr-plan.md#pr-3a--session-record)).

**Superseded design.** The record is now a frozen copy of the L1 capture rows, not a fresh normalisation of today's tables. This doc keeps the why and who reads it; [agentic-data 04](../agentic-data/04-session-record.md) and [05](../agentic-data/05-annotations.md) hold the design. Where they differ, they win.

The **session record** is one normalised, frozen timeline of everything captured during an attempt. It's built **once per submitted head**, with **no LLM**. Every analysis of how the candidate worked reads it, instead of loading telemetry its own way.

## Why

Today each analysis has its own loader and its own idea of a "turn":

- `load-ai-collaboration-inputs.ts` and its window loaders;
- `summarize-ai-collaboration-turns.ts`;
- `summarize-agent-edit-retention.ts`;
- the observed-workflow loaders.

They read the same tables at different moments, so two analyses of one submission can see different data. Telemetry keeps arriving after submit.

The session record fixes three things:

- **One input.** Every consumer reads the same frozen snapshot, so a re-run reproduces and two analyses can't disagree about what happened.
- **One vocabulary.** A turn, a verify command, a landed edit and a permission decision are each defined once. A finder in [05](05-incidents.md) and a phase in [11](11-approach.md) mean the same thing by them.
- **Shared keys.** Every item carries an evidence key, so analyses can cite and link to each other. "This decision in Approach" and "incident X3" can point at the same `D:` edit.

## What it isn't

- **Not an LLM summary.** No model reads the session to build it. A summary primed for every consumer is lossy in ways nobody can predict, and it would bring back the digest problem [07](07-ai-collaboration-judge.md) deletes. Consumers get raw material and decide for themselves what matters.
- **Not a replacement for the code review.** Code reads the repository at the submitted head, not telemetry, so it doesn't wait for the record. Engineering process reads commits, pull requests and checks from GitHub, and doesn't either.

## Contents

See [agentic-data 04, Contents](../agentic-data/04-session-record.md#contents). The record is `meta`, `sources`, `recording` and the scope's L1 rows (`sessions`, `turns`, `spans`, `codeChanges`, `commits`, `mediaCoverage`, `humanActions`), each part ordered by its start, then id. Derived facts (retention, recording coverage, unrecorded counts) are frozen rule metrics beside it, not a `derived` part.

**Normalisation** (turn boundaries, permission pairing, verify checks, retention) happens once, in the projector: [agentic-data 03, Normalisation rules](../agentic-data/03-canonical-model.md#normalisation-rules). The record copies its output and runs no rule of its own.

## Evidence keys

See [agentic-data 03, Deterministic ids](../agentic-data/03-canonical-model.md#deterministic-ids):

- `M:` is gone. Tool calls are `E:` spans; the plan and the final reply are columns on the turn.
- `D:` names a `code_change` row by its deterministic id, not a ledger row.
- `S:` (agent sessions) and `R:` (recording spans) are new.
- A check is cited by its span's `E:` key.

## Storage

See [agentic-data 04, Storage](../agentic-data/04-session-record.md#storage). The table is `session_record`, keyed by `(scope_id, head_sha, version, projector_version)`, not `assessment_session_record` keyed by assessment.

## Building it

See [agentic-data 04, Building it](../agentic-data/04-session-record.md#building-it) and [PR 4's build doc](../agentic-data/pr4-session-record.md). `session-record-build` runs on `assessment/evals.requested`, sleeps until ingest closes (`ended_at + CAPTURE_LATE_GRACE_MS`), waits for the recording stamp, projects once more and freezes.

## Annotations

See [agentic-data 05](../agentic-data/05-annotations.md). `assessment_session_annotation` is replaced by `capture_annotation`, which holds rule metrics (live and frozen) and model labels, with `capture_annotation_run` per model run. `prompt_intent` is the first model kind, labelled eagerly once a record is ready. The rules above it (narrow, unprimed, quote-checked, versioned, not graded until validated) carry over unchanged.

## Consumers

| Consumer | Reads |
|---|---|
| Incidents ([05](05-incidents.md)) | `turns`, `spans` (checks by `verification_category`), `codeChanges`, the frozen retention metrics |
| Recording check ([06](06-targeted-recording-check.md)) | `mediaCoverage`, the turn times that bound incident windows |
| AI-collaboration judge ([07](07-ai-collaboration-judge.md)) | `meta`, `sources` capabilities and the frozen recording metrics, for coverage and missing-input lines |
| Approach ([11](11-approach.md)) | everything, plus `prompt_intent` |
| Code, Engineering process | nothing; they read the repository |
| Copilot | later, not in this series: a read tool over the record would replace ad hoc telemetry reads |

## Removed

Each one's removal is confirmed by grep in the PR.

- The **turn summariser** (`summarize-ai-collaboration-turns.ts`) is deleted by [07](07-ai-collaboration-judge.md) anyway.
- **`load-ai-collaboration-inputs.ts`:** what's left of it after 07 (coverage and retention) reads the record instead.
- **`read-ai-collaboration-settle-state.ts`:** replaced by the build's `await-ingest-close`.

## Open questions

1. **Shorter settle.** The grace is `CAPTURE_LATE_GRACE_MS` (15 min), so nothing reading the record starts before then. An early settle would end the wait once every agent session has a `SessionEnd` and nothing has arrived for `SESSION_RECORD_QUIET_MS` (say 2 min), with the full grace as the fallback. It's worth it if recruiters open submissions quickly, but the capture CLI's flush timing needs checking first.

## Done when

[agentic-data 04, Done when](../agentic-data/04-session-record.md#done-when) and [05, Done when](../agentic-data/05-annotations.md#done-when).
