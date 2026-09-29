# 02 — Transcript condensing

> **Ships in PR 2**, alone and in parallel with PR 1 ([README → PR plan](README.md#pr-plan)).

## Goal

Turn raw Claude Code transcript lines into a small, redacted record of **how the candidate worked**, on their own machine, before anything is uploaded. After this piece:

- A pure, bundle-safe transcript line parser lives in `src/lib/`. This is the split that `docs/plans/own-harness/08e-transcript-sync.md` planned and never shipped, so 08e later reuses it instead of writing its own.
- A pure condenser turns a batch of raw lines into **condensed format v1** records, plus the number of bytes it consumed.
- The CLI ([04](04-cli-profile-commands.md)) runs it on the device; the server ([03](03-ingest-and-storage.md)) validates its output against a schema but never sees a raw line.

This piece touches no schema and no route. It can be built and tested alone.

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
- `readTurnEnrichment` keeps its file read and its signature, and delegates the parsing. Its three importers do not change. Its existing tests must pass unchanged, which is the proof the move is behaviour-preserving.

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

## 3. Condensed format v1

`AGENTIC_CONDENSED_FORMAT_VERSION = 1` in `src/lib/constants/agentic-profile.ts`. Every record carries `v`, `kind`, `ts` (the line's timestamp) and `uuid` / `parentUuid` when the line has them, so ordering and branching survive.

| `kind` | Kept | Never kept |
|---|---|---|
| `session_meta` | Claude Code `version`, `gitBranch`, `cwd` (project-relative), `isSidechain`, `agentId` | absolute paths |
| `user_prompt` | the prompt text after `redactSecrets`, its character count | pasted images (count only), attachments |
| `assistant_text` | text after `redactSecrets`, capped at `AGENTIC_ASSISTANT_TEXT_MAX_CHARS` (8,000) with a `truncated` flag | — |
| `tool_use` | tool name, `toolKind`, the fields below, `toolUseId` | see below |
| `tool_result` | `toolUseId`, `isError`, output byte size, interrupted flag | **the output itself** |
| `thinking` | character count | the thinking text |
| `usage` | model, input / output / cache-read / cache-creation tokens, `requestId` | — |
| `compaction` | that a compaction happened, trigger (auto / manual), pre-compaction token count if present | the summary text |
| `api_error` | status or error type, retry flag | the error body |

`tool_use` fields by `ToolUseDetail.toolKind`, after `redactToolUseDetail`:

| Tool kind | Kept | Dropped |
|---|---|---|
| `FileEdit` | path (project-relative), `oldText` / `newText` **line counts** | `oldText`, `newText` |
| `FileWrite` | path, content line count | content |
| `FileRead` | path, offset / limit | — |
| `Bash` | command capped at `AGENTIC_BASH_COMMAND_MAX_CHARS` (2,000) with a `truncated` flag, description | the rest of an over-long command |
| `Search` | pattern, path | — |
| `Other` | tool name, input **keys** and value types | input values |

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
- Any line type the parser does not know.

## 5. Moves and shared code

- `redactToolUseDetail` moves to `src/lib/helpers/harness/redact-tool-use-detail.ts` and is exported. `map-claude-hook-event.ts` imports it. No behaviour change for assessments.
- Record types go in `src/lib/types/agentic-profile.ts` (`CondensedRecord` as a discriminated union on `kind`). The record kinds are a TS enum, `CondensedRecordKind`, in `src/lib/enums/agentic-profile.ts`. It is not DB-backed, since records live in Storage, not in a column.
- The zod schema `condensedRecordSchema` goes in `src/lib/schemas.ts`. The server validates every uploaded record against it, so a modified CLI cannot smuggle a raw tool output through.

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
| `src/lib/constants/agentic-profile.ts` | format version, text caps |
| `src/lib/enums/agentic-profile.ts` | `CondensedRecordKind` |
| `src/lib/types/agentic-profile.ts`, `src/lib/schemas.ts` | record types and schema |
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

## Open questions

- Is 8,000 characters the right cap for `assistant_text`? Final replies are sometimes long plans, which are signal.
- Is 2,000 characters the right Bash cap? Check the fixture corpus for how many real commands it cuts.
