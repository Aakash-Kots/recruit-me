# 02 — Transcript condensing

> **Ships in PR 2**, alone and in parallel with PR 1 ([README → PR plan](README.md#pr-plan)).

## Goal

Turn raw Claude Code transcript lines into a small, redacted record of **how the candidate worked**, on their own machine, before anything is uploaded. After this piece:

- A pure, bundle-safe transcript line parser lives in `src/lib/`. This is the split that `docs/plans/own-harness/08e-transcript-sync.md` planned and never shipped, so 08e later reuses it instead of writing its own.
- A pure condenser turns a batch of raw lines into **condensed format v1** records, plus the number of bytes it consumed.
- The CLI ([04](04-cli-profile-commands.md)) runs it on the device; the server ([03](03-ingest-and-storage.md)) validates its output against a schema but never sees a raw line.

This piece touches no schema and no route. It can be built and tested alone.

> **As built.** PR 2 checked this design against a real `~/.claude/projects` (4.1 GB, 1,658 sessions plus 2.8k sub-agent files, Claude Code 2.1.207–2.1.284) and corrected it where real transcripts differ. The deviations are folded into the sections below and summarised in [What real transcripts showed](#what-real-transcripts-showed).

## Depends on

- **The existing reader**, `harness-cli/transcript/read-turn-enrichment.ts`. It is `async`, reads the file itself, and handles only the Stop turn. Its importers are `harness-cli/transcript/enrich-stop-mapping.ts`, `harness-cli/commands/hook.ts` and `harness-cli/__tests__/enrichment.test.ts`.
- **Redaction:**
  - `redactSecrets` (`src/lib/helpers/workbench/redact-secrets.ts`);
  - `isSensitiveFilePath` (`src/lib/helpers/harness/is-sensitive-file-path.ts`) over `HARNESS_SENSITIVE_FILE_PATTERNS` (`src/lib/constants/harness.ts:294`);
  - `redactToolUseDetail`, today **private** in `src/lib/helpers/harness/map-claude-hook-event.ts:98`.
- **Tool classification**, `classifyClaudeTool` (`src/lib/helpers/workbench/classify-claude-tool.ts:46`), which maps a `tool_use` block to the provider-neutral `ToolUseDetail`.
- The CLI's `tsconfig` maps `@/*` to `../src/*`, so the CLI imports everything here directly and the bundle inlines it.

---

## 1. The parser split

`src/lib/helpers/harness/read-claude-transcript-lines.ts` (the path 08e named) exports:

```ts
/** Parse complete JSONL transcript lines into typed entries; unknown shapes are skipped. */
export function readClaudeTranscriptLines(input: ReadClaudeTranscriptLinesInput): ClaudeTranscriptEntry[];
```

- Input is already-read lines. No `fs`, so it is bundle-safe and runs in the CLI, on the server and, later, in a browser Web Worker for a drag-and-drop fallback.
- Every field is read defensively (the `asRecord` / `toCount` helpers move with it). A line that fails `JSON.parse` or has an unknown `type` is skipped, never thrown.
- Each entry keeps the line's `version`, so a later format change can branch on it.
- Entries are a union on `lineType`, typed in `src/lib/types/harness.ts` (plain types, not zod: nothing validates them at a boundary). The line types it reads, as enums in `src/lib/enums/harness.ts`:

  | Line `type` | Entry | Kept from it |
  |---|---|---|
  | `user` | `ClaudeTranscriptUserEntry` | blocks (text, image, tool_result as a byte size), `isMeta`, `isCompactSummary`, whether `origin.kind` is human, `toolUseResult.interrupted` |
  | `assistant` | `ClaudeTranscriptAssistantEntry` | blocks (text, thinking as a length, tool_use), `message.id`, `requestId`, model, usage incl. cache tokens, `costUSD`, `isApiErrorMessage`, `error` |
  | `system` `compact_boundary` / `api_error` | compaction / API-error entries | `compactMetadata.{trigger, preTokens}`; `error.status`, `error.connection.code`, `retryAttempt`, `maxRetries` |
  | `attachment` `queued_command` | `ClaudeTranscriptQueuedCommandEntry` | `prompt` as blocks, `commandMode` |
  | `ai-title` | `ClaudeTranscriptAiTitleEntry` | the title |

  Everything else is skipped: the other 39 attachment types (`nested_memory` is `CLAUDE.md`, `file` and `edited_text_file` are file contents), other system subtypes, and the line types `last-prompt`, `queue-operation`, `atis-latch`, `mode`, `pr-link`, `cost-state`, `file-history-snapshot`, `permission-mode` and `bridge-session`. `last-prompt` and `queue-operation` repeat prompt text the condenser already has.
- A line without a known `type` falls back to `message.role`, as older transcripts carried only that.
- `readTurnEnrichment` keeps its file read and its signature, and delegates the parsing. Its three importers do not change. Its existing tests must pass unchanged, which is the proof the move is behaviour-preserving.
- **Usage fix.** Claude Code writes one line per content block, and every line of a message repeats its `message.id` and `usage`, so summing per line overcounted an assessment turn's tokens 2–3×. A separate commit makes `readTurnEnrichment` count each `message.id` once, taking its last line (in 20% of messages `output_tokens` grows across the lines, and the last line holds the final count). Rows written before it are not rewritten.

## 2. The condenser

`src/lib/helpers/agentic-profile/condense-claude-transcript.ts`:

```ts
type CondenseClaudeTranscriptInput = {
  /** Raw text read from the source offset; may end mid-line. */
  chunk: string;
  /** Absolute repo root on this machine, used to make paths project-relative. */
  projectRoot: string;
  /** The user's home directory, replaced with `~` in any path outside the project. */
  homeDir: string;
};

type CondensedTranscript = {
  records: CondensedRecord[];
  /** UTF-8 bytes of complete lines consumed; a trailing partial line is left for next time. */
  consumedBytes: number;
};
```

- **Partial lines.** Claude Code writes asynchronously, so a hook can fire before the last line is flushed. The condenser consumes complete lines only and reports their byte length. The caller advances the source offset by `consumedBytes`, never by what it read. This is 08e's rule.
- **Pure and deterministic.** The same chunk always yields the same records. That makes a redelivered range byte-identical, which the ingest protocol relies on.
- **Line-local.** Every record comes from exactly one line, and no state crosses lines. So for any split on a line boundary, `condense(A + B)` is `condense(A)` followed by `condense(B)`: a backfill read in 5 MB pieces and a live hook reading to EOF produce the same records. Two rules follow, and readers depend on both:
  - `session_meta` is emitted immediately before **every** prompt record, from that prompt's line, never "when it changes";
  - `usage` is emitted on **every** assistant line that carries it, with its `messageId`. Readers dedupe by `messageId`, and the last record wins.

## 3. Condensed format v1

`AGENTIC_CONDENSED_FORMAT_VERSION = 1` in `src/lib/constants/agentic-profile.ts`. Every record carries `v`, `kind`, `ts` (the line's timestamp) and `uuid` / `parentUuid` when the line has them, so ordering and branching survive.

| `kind` | From | Kept | Never kept |
|---|---|---|---|
| `session_meta` | each human prompt's line | Claude Code `version`, `gitBranch`, `cwd` (project-relative), `isSidechain`, `agentId`, `entrypoint` | absolute paths |
| `user_prompt` | a human `user` line, or a `queued_command` attachment with `commandMode: "prompt"` | text after redaction, capped at `AGENTIC_PROMPT_TEXT_MAX_CHARS` (20,000) with `truncated`; `chars`; `imageCount`; `slashCommand` (the text is then its arguments); `queued` | pasted images, injected context |
| `user_interrupt` | a `[Request interrupted by user…]` line | `duringToolUse` | — |
| `assistant_text` | each assistant text block | text after redaction, capped at `AGENTIC_ASSISTANT_TEXT_MAX_CHARS` (8,000) with `truncated`; `chars` | reminders the reply echoes |
| `tool_use` | each tool_use block | `toolUseId`, `toolName`, and a `detail` by tool kind (below) | see below |
| `tool_result` | each tool_result block | `toolUseId`, `isError`, `outputBytes`, `interrupted` | **the output itself** |
| `thinking` | each thinking block | `chars` | the thinking text |
| `usage` | every assistant line with usage, except model `<synthetic>` | `messageId`, `requestId`, model, input / output / cache-read / cache-creation tokens | — |
| `compaction` | `system` `compact_boundary` | `trigger` (auto / manual), `preTokens` | the summary text |
| `api_error` | `system` `api_error` (a retried attempt, `terminal: false`) or an assistant `isApiErrorMessage` line (the final failure, `terminal: true`) | `errorType`, `httpStatus`, `connectionCode`, `retryAttempt`, `maxRetries` | the error body |
| `session_title` | `ai-title` | Claude Code's own session title, redacted, capped at 200 | — |

A human prompt is a `user` line that is not `isMeta`, not `isCompactSummary`, has no non-human `origin.kind` (task notifications carry one), and does not open with a command-output tag (`<local-command-stdout>`, `<local-command-caveat>`, `<task-notification>`, `<bash-stdout>` and similar). **About 15% of real prompts are queued commands only:** a prompt typed while the agent is mid-turn is never written as a `user` line.

`tool_use` detail by tool kind. The kind and the capped strings come from `classifyClaudeTool`; line counts, `offset` / `limit` and input keys come from the raw input, because the classifier caps `old_string` / `new_string` at 16,000 characters before any count, drops `offset` / `limit`, and keeps an unknown tool's whole input as JSON. Every kept string runs through the same chain as prompts (below), so `redactToolUseDetail` is not needed here.

| Tool kind | Kept | Dropped |
|---|---|---|
| `FileEdit` | path, `sensitive`, `oldLines` / `newLines` | `old_string`, `new_string` |
| `FileWrite` | path, `sensitive`, `lineCount` | content |
| `FileRead` | path, `sensitive`, `offset` / `limit` | — |
| `Bash` | command capped at `AGENTIC_BASH_COMMAND_MAX_CHARS` (2,000) with `truncated`, description | the rest of an over-long command |
| `Search` | pattern, path, `sensitive` | — |
| `Other` | `inputShape`: each input key (at most 64) mapped to an `AgenticJsonValueType` | input values |

- **Kept text** (prompt, reply, command, description, pattern, title) runs `redactSecrets`, then replaces the home directory with `~` (so `cd /Users/alex/…` does not name the user), then caps, then `toWellFormed()` repairs a surrogate pair the cap split.
- **Injected context** is stripped from prompt and reply text: complete `<system_instruction>` (Conductor prepends one to about 1 in 5 prompts, often naming a local screenshot path), `<system-reminder>`, `<ide_opened_file>` and `<ide_selection>` elements.

- **Sensitive paths.** A path matching `isSensitiveFilePath` keeps its basename and gets `sensitive: true`, so "read `.env`" is visible as a behaviour without the path exposing anything else.
- **Bash commands are capped** because a heredoc can inline a whole file into one command. 2,000 characters keeps every ordinary command whole.
- **Bash commands are kept** because they are the core signal of how someone verifies ("ran the tests", "checked git diff"), after `redactSecrets`. Commands can still embed a hostname or an internal URL; that residual risk is why exclusion per project exists ([03](03-ingest-and-storage.md)) and is recorded in the consent copy ([05](05-candidate-page.md)).
- **Paths** under `projectRoot` become relative. Anything else under `homeDir` becomes `~/…`. Anything else is kept as is.

## 4. What is dropped entirely

- Every `tool_result` body: command output, file contents, search results, web fetches.
- `Edit` / `Write` bodies. `redactToolUseDetail` alone keeps `oldText` / `newText`, which is file content; the condenser reduces them to line counts. This is the difference between "what the candidate did" and "the employer's code".
- Images and documents pasted into prompts.
- Thinking text.
- System reminders, `isMeta` lines, and context injections: the user-level and project `CLAUDE.md`, hook output, `<local-command-stdout>` and similar. 08e's rule, and it matters more here because a user-level `CLAUDE.md` is personal.
- Summary / compaction text, which restates the conversation including tool output.
- Queued task notifications, `last-prompt` and `queue-operation` lines, and every attachment except a queued prompt.
- Any line type the parser does not know.

## 5. Moves and shared code

- `redactToolUseDetail` moves to `src/lib/helpers/harness/redact-tool-use-detail.ts` and is exported. `map-claude-hook-event.ts` imports it. No behaviour change for assessments.
- `CondensedRecord` is `z.infer<typeof condensedRecordSchema>` in `src/lib/schemas.ts`, per the repo rule that schema-derived types live with their schema. `CondenseClaudeTranscriptInput`, `CondensedTranscript` and the display-path types are in `src/lib/types/agentic-profile.ts`.
- The record kinds are a TS enum, `AgenticCondensedRecordKind`, and an unknown tool's input value types are `AgenticJsonValueType`, both in `src/lib/enums/agentic-profile.ts` with the file's `Agentic` prefix. Neither is DB-backed, since records live in Storage, not in a column.
- `condensedRecordSchema` is a `z.discriminatedUnion` of `z.strictObject` arms, with every string bounded by a constant (`AGENTIC_RECORD_LABEL_MAX_CHARS`, `AGENTIC_RECORD_PATH_MAX_CHARS` and the text caps). The server validates every uploaded record against it, so a modified CLI cannot smuggle a raw tool output through: an extra `output` or `oldText` field fails.
- `toAgenticDisplayPath` (`src/lib/helpers/agentic-profile/to-agentic-display-path.ts`) makes a path project-relative, `~/…`, or a sensitive file's basename.
- `AGENTIC_COLLECTED_ITEMS` gains "Claude Code's own title for each session". The consent version stays `v1`, since no one has connected through a published CLI yet.

## 6. Sub-agents

Claude Code writes sub-agent transcripts under `<sessionId>/subagents/agent-<id>.jsonl` (08b). They condense with the same function. The caller tags the upload with the parent session id and the agent id ([03](03-ingest-and-storage.md)); the condenser itself does not care.

## Files added / changed

| File | Change |
|---|---|
| `src/lib/helpers/harness/read-claude-transcript-lines.ts` | **new**: pure parser, moved from `read-turn-enrichment.ts` |
| `harness-cli/transcript/read-turn-enrichment.ts` | keeps the file read, delegates parsing |
| `src/lib/helpers/harness/redact-tool-use-detail.ts` | **new**: moved from `map-claude-hook-event.ts` |
| `src/lib/helpers/harness/map-claude-hook-event.ts` | imports the moved function |
| `src/lib/helpers/agentic-profile/condense-claude-transcript.ts` | **new** |
| `src/lib/helpers/agentic-profile/to-agentic-display-path.ts` | **new** |
| `src/lib/constants/agentic-profile.ts` | format version, text and field caps, session-title consent line |
| `src/lib/enums/agentic-profile.ts` | `AgenticCondensedRecordKind`, `AgenticJsonValueType` |
| `src/lib/enums/harness.ts`, `src/lib/types/harness.ts` | transcript line enums and entry types |
| `src/lib/types/agentic-profile.ts`, `src/lib/schemas.ts` | condenser types; `condensedRecordSchema` and `CondensedRecord` |
| `tests/unit/harness/read-claude-transcript-lines.test.ts` | **new** |
| `tests/unit/agentic-profile/condense-claude-transcript.test.ts`, `fixtures/` | **new** |

## Verification

1. **Fixtures.** Capture real transcripts from the current Claude Code version, scrubbed by hand, covering:
   - a plain multi-turn session;
   - a sub-agent session (parent and `subagents/agent-*.jsonl`);
   - a thinking turn;
   - an auto compaction;
   - an API error and retry;
   - an image paste;
   - an `Edit` of a `.env` file.

   Record every `version` value and every line type seen, and note any the parser skips.
2. **`bun run check`** passes, including the unchanged `harness-cli/__tests__/enrichment.test.ts`.
3. **Vitest:**
   - no tool output, edit body, thinking text, image data or `CLAUDE.md` content appears anywhere in the condensed output (assert by searching the output for known strings planted in the fixture);
   - a secret planted in a prompt and in a Bash command is redacted;
   - `.env` shows as `sensitive: true` with only the basename;
   - a chunk ending mid-line consumes only the complete lines, and condensing the remainder later yields the same records as condensing the whole file at once;
   - an unknown line type is skipped without throwing;
   - the output is identical across two runs (determinism).
4. **Size check on a real machine.** Condense a heavy user's `~/.claude/projects` (idea 06's reference was about 3.1 GB across 1,072 sessions) and record the condensed total. The target is single-digit megabytes per hundred sessions. If it is far off, find the record kind responsible before shipping.

### Results

- **Fixtures are synthesised, not scrubbed.** Each line copies a real 2.1.263 line's shape, with every value replaced by a planted canary. Real transcripts hold employer work, and hand-scrubbing risks missing something. The corpus adds `queued-and-slash-commands` and `multi-block-usage` to the list above.
- **Line-local**, tested at every newline of every fixture.
- **Versions seen:** Claude Code 2.1.207 to 2.1.284. Every line type seen is either read or listed as skipped in §1.
- **Size:** 4.1 GB raw → 357 MB condensed, **21.5 MB per 100 sessions, or 4.3 MB gzipped**. Every record passed the schema. Two things carry the size:
  - `usage` is 34%, repeated on each of a message's 2.2 block lines on average. Emitting it once would need state across lines: `stop_reason` is set on several lines of the same message, so no single line marks the last.
  - The per-record `v` / `ts` / `uuid` / `parentUuid` fields are another third.

  Over target uncompressed, under it gzipped, so PR 3 should gzip range bodies rather than reshape records.
- **Privacy spot-check.** The condensed output was grepped for `/Users/`, `sk-` and `<system-reminder>`. The home directory never appears. The remaining hits are placeholders (`/Users/.../`), key prefixes quoted in discussion, and reminder tags quoted inside commands. Reminders the model echoed into its replies turned up and are now stripped.

## Open questions

- Is 8,000 characters the right cap for `assistant_text`? On real data it cuts 2.9% of replies (1,482 of 51,181).
- Is 2,000 characters the right Bash cap? It cuts 3.7% of real commands (4,885 of 130,802), mostly heredocs.
- Should `session_title` be kept only once per session? Claude Code rewrites it about 25 times a session (4.8 MB of the total); line-locality keeps every version, and readers take the last.

## What real transcripts showed

The corrections PR 2 made to this doc's first draft:

1. Usage repeats on every block line of a message (§1 usage fix, §2 line-local rule).
2. About 15% of human prompts exist only as `queued_command` attachments.
3. Some human-looking `user` lines are not prompts: compaction summaries, meta lines, task notifications, command output. Slash commands arrive as `<command-name>` lines and are kept as prompts.
4. Forty attachment types exist, most of them injected file or `CLAUDE.md` content.
5. Claude Code writes its own session title (`ai-title`), kept as `session_title`.
6. Errors and compaction are `system` lines, plus a `<synthetic>` assistant line for the final failure.
7. `classifyClaudeTool` cannot supply line counts, `offset` / `limit`, or input keys, so the condenser reads those from the raw input.
8. Conductor prepends `<system_instruction>` blocks to prompts, and replies occasionally echo `<system-reminder>`.
