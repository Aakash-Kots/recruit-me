# 08e — Committed capture: transcript sync (optional)

## Context

This is the fifth PR of [08](08-committed-claude-capture.md), and optional depth. Hooks never carry token usage or the assistant's intermediate text. Claude Code writes both to the session transcript on the candidate's machine.

This PR adds a `transcript` mode to [08d](08d-working-tree-snapshots.md)'s committed script. It uploads the transcript incrementally to a new route, which parses and stores:
- per-turn tokens and the model per message;
- intermediate replies;
- thinking-block counts;
- API errors.

It covers most of what the capture CLI's (03) transcript enrichment added, with nothing installed.

What it does **not** ship:
- Cost and edit-decision metrics → [08f](08f-opentelemetry-export.md).
- Any change to the CLI beyond importing the moved parser.

## Depends on

- **[08d](08d-working-tree-snapshots.md):** the committed script, its `$gitdir/recruit-me/` state directory, the Git Data API commit, and the multipart upload pattern.
- **[08b](08b-full-hook-set-and-subagents.md):** the sub-agent sessions that `agent_transcript_path` uploads land on, and the nullable `cache_read_tokens`/`cache_creation_tokens`/`model` columns. Without 08b, sub-agent transcripts are skipped.
- **03:** the transcript enrichment parser in `harness-cli/transcript/read-turn-enrichment.ts`.

## Reconciliation with what shipped (read before coding)

- **`readTurnEnrichment` is `async` and reads the file itself.** It returns `TurnEnrichment { inputTokens, outputTokens, reportedCostNanoUsd, intermediateTexts }` for one turn. The move to `src/lib/helpers/harness/read-claude-transcript-lines.ts` must split it in two:
  - a **pure** line parser over already-read JSONL lines, which moves to `src/lib/` (bundle-safe, no `fs`);
  - the file read, which stays in the CLI.

  Its importers are `harness-cli/transcript/enrich-stop-mapping.ts`, `harness-cli/commands/hook.ts` and `harness-cli/__tests__/enrichment.test.ts`. The CLI's `tsconfig` already maps `@/*` to `../src/*`, so it can import the moved parser.
- **The parser does not yet read** cache-read or cache-creation tokens, the model per message, thinking blocks or API error lines. This PR extends it, and the CLI gets the extensions for free.
- **`agent_turn_completed.inputTokens`/`outputTokens` are 0** for http-hook sessions today. `assessment_agent_session.input_tokens`/`output_tokens` are `NOT NULL DEFAULT 0` (see 08b). This PR is the first writer of top-level harness totals.

---

## Transcript sync

The committed script gains a `transcript` mode, run by async command hooks on `Stop`, `SubagentStop` and `SessionEnd`:
- It extracts `transcript_path` (or `agent_transcript_path`) from the hook JSON with a fixed `sed` expression. Paths with an escaped quote simply fail the match and skip.
- It uploads the byte range past the offset stored in `$gitdir/recruit-me/transcripts/<session>.offset`, capped at 5 MB per call.
- It advances the offset only after a 2xx.

The transcript is written asynchronously and can lag the hook, so the next call picks up the remainder, and `SessionEnd` flushes.

**Server side.** `POST /api/harness/hooks/claude-code/transcript` parses JSONL lines with the moved parser, in `src/server/services/harness/ingest-claude-transcript-range.ts`. It stores:
- per-turn input, output, cache-read and cache-creation tokens and the model per message. These fill `agent_turn_completed.inputTokens`/`outputTokens` and the session's token and `model` columns;
- intermediate `assistant_text` rows (`isPartial: false`), with ordinals placed after the tool rows of the same `prompt_id`;
- a thinking-block **count and character total** only. Thinking text is never stored;
- API error rows.

**Discarded:**
- the raw JSONL;
- system reminders;
- any line whose type the parser does not know.

The format is internal and unstable. The parser is best-effort and versioned by the `version` field on each line, and a failure is a silent skip.

**A range split mid-line.** The server parses only complete lines. It answers with the byte count it consumed, and the script advances the offset by that count, not by the bytes it sent.

**Privacy.** A transcript can include the candidate's user-level `CLAUDE.md` content injected into context. The parser never stores system or context-injection lines.

The committed settings gain the three transcript command hooks. `HARNESS_COMMITTED_SETTINGS_VERSION` is bumped.

## Disclosure

V8 is the previous version plus:
- **seen:** "token usage per turn, and the agent's intermediate replies between tool calls".

The notSeen line "the model's private reasoning text" is already in V4 and now becomes load-bearing. Transcript ranges are accepted only for V8+ assessments.

## Schema changes

None. This PR writes existing columns (08b's nullable token and model columns, and `agent_turn_completed`'s payload) and existing transcript rows.

## Files added / changed

| File | Change |
|---|---|
| `src/lib/helpers/harness/read-claude-transcript-lines.ts` | **new**: pure line parser moved from `harness-cli/transcript/read-turn-enrichment.ts`, extended with cache tokens, model, thinking counts and API errors |
| `harness-cli/transcript/read-turn-enrichment.ts`, `enrich-stop-mapping.ts`, `harness-cli/commands/hook.ts`, `harness-cli/__tests__/enrichment.test.ts` | read the file, delegate to the moved parser |
| `server/lib/helpers/harness/render-snapshot-script.ts` | `transcript` mode |
| `server/lib/helpers/harness/render-committed-claude-settings.ts` | transcript command hooks |
| `src/lib/constants/harness.ts` | settings version bump; transcript range cap |
| `src/lib/schemas.ts` | transcript upload meta |
| `src/server/services/harness/ingest-claude-transcript-range.ts` | **new** |
| `server/routes/harness.ts` | `POST /hooks/claude-code/transcript` |
| `src/lib/enums/assessments.ts`, `src/lib/constants/assessments.ts`, `src/lib/helpers/assessments/resolve-environment-disclosure-version.ts`, `is-own-harness-disclosure-version.ts` | V8 |
| `tests/unit/harness/*` | see Verification |

## Verification

1. **Fixtures.**
   - Capture transcripts from the current Claude Code version with a sub-agent turn, a thinking turn, an API error and a compaction.
   - Record the `version` values seen and any line types the parser doesn't know.
   - Check that the CLI's existing enrichment tests still pass against the moved parser.
2. **`bun run check`** passes, including `harness-cli` tests.
3. **Vitest:**
   - token and model extraction per message;
   - intermediate-text ordinals after the same prompt's tool rows;
   - thinking stored as count and characters only;
   - system and context-injection lines never stored;
   - a range ending mid-line advancing only by the consumed bytes;
   - a redelivered range being idempotent.
4. **Manual:** run two turns, then kill the Hono server during the second and restart it. Confirm the next `Stop` or `SessionEnd` fills the gap and that token totals match the transcript.

## Open questions carried to 08f

- Should a brief be able to require 08e, or is it always the default the business sets and the candidate sees?
