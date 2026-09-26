# 01 — Tool-loop hardening and copilot storage

## Context

The first PR of the [recruiter-copilot series](README.md). It does two jobs.

**The tool loop.** The copilot's tools take ids chosen by the model, and every call checks those ids against the organization ([README §1](README.md#1-org-scoped-per-call-never-per-prompt)). Today's tool loop in `src/server/ai/tool-completion.ts` was written for a closure-bound registry whose tools could not be handed a wrong id, and it has four gaps that break once ids come from the model:

1. **A tool that throws fails the whole turn.** `await tool.execute(parsed.data)` had no catch. A foreign or mistyped `assessmentId` would throw `AssessmentNotFoundError` from the scope guard and turn the recruiter's whole answer into "The assistant could not answer."
2. **Invalid arguments are invisible.** The unparseable-JSON and schema-failure paths appended a tool error message for the model but yielded no `ToolCall`/`ToolResult` events. The recruiter saw a pause with no tool card, and nothing was persisted.
3. **Tool args are lost on persist.** `run-assessment-chat-turn.ts` rewrote the tool row's payload at `ToolResult` with `args: null`, dropping the args it stored at `ToolCall`. After a reload the tool card showed no arguments, and the model-message builder replayed `"{}"`. That is harmless when tools take no ids, and wrong once they do.
4. **Tool names are hard-typed to one feature.** `ToolDefinition.name` / `DefineToolInput.name` and the `ToolCall`/`ToolResult` events in `src/lib/types/ai.ts` were typed `RecruiterChatToolName`, and the loop cast `call.name as RecruiterChatToolName`.

**Storage fundamentals.** The message store is no longer an "assessment chat message": it is the copilot's generic, author-owned thread store. Every existing row is test data, so this PR also lands the **schema half of [02](02-copilot-core.md)**. `copilot_thread` and `copilot_message` replace `assessment_chat_*`, the payload becomes its final `user | text | tool` union, and the storage enums move to `src/lib/enums/copilot.ts`.

The existing assessment-page chat stays live on the new tables until 02 replaces it. The socket, reducer, store, hook, token and message builder keep their `recruiter-chat` / `assessment-chat` names; renaming them is 02's job. This PR ships no copilot surface. It changes a shared primitive, so it should merge and bake before 02 builds on it.

## Depends on

- Existing: `runToolCompletion` / `streamToolTurns` (`src/server/ai/tool-completion.ts`), `defineTool` (`src/lib/helpers/recruiter-chat/define-tool.ts`), `truncateToolResult` / `wrapToolResultForModel` (`src/lib/helpers/recruiter-chat/format-tool-result.ts`), `AppError` (`src/lib/errors/common.ts`), the recruiter-chat services (`src/server/services/recruiter-chat/`), `authenticate-chat-upgrade.ts`, the reducer and message builder (`src/lib/helpers/recruiter-chat/`), and the tool card (`assessment-chat-tool-card.tsx`).

## Reconciliation with what shipped

- `toToolErrorMessage(callId, message)` already existed and is the right model-facing shape. What was missing is the matching events.
- The `Failed` event covers *provider* failures and bugs, and stays separate: those still end the turn, but a recoverable tool failure no longer does.
- `APIUserAbortError` still propagates untouched. An abort is never an `AppError`, so `executeTool` rethrows it without needing the signal.
- The jsonb `payload` is typed with `$type<>` only and is never parsed on read, so a Zod `.default()` would not backfill old rows. The fresh table makes the question moot: every payload field is required.

## The changes

### 1. Storage fundamentals

**Enums** (`src/lib/enums/copilot.ts`, twinned with pgEnums in `schema.ts`):
- `CopilotToolName`, moved from `RecruiterChatToolName` with the same values. The tools are still closure-scoped until 02 swaps them for id-taking ones.
- `CopilotMessageRole { User, Assistant, Tool }`, the twin of `copilot_message_role`.
- `CopilotMessageStatus { Streaming, Completed, Failed }`, the twin of `copilot_message_status`.
- `CopilotMessagePayloadKind { User, Text, Tool }`.

**Tables** (`src/server/db/schema.ts`):
- **`copilot_thread`:**
  - `id`, `organization_id` (→ organization, cascade);
  - `created_by_user_id` (**not null**, → user, cascade), the author;
  - `title`, `last_message_at` (**nullable**, null until the first send);
  - `created_at`, `updated_at`;
  - indexes `(organization_id, created_by_user_id, last_message_at)` and `(organization_id, last_message_at)`.
- **`copilot_message`:**
  - `id`, `thread_id` (→ copilot_thread, cascade), `ordinal`, `role`, `status`;
  - `payload` jsonb, `model_id`, `prompt_tokens`, `completion_tokens`;
  - `created_at`, **`completed_at`** (nullable);
  - unique `(thread_id, ordinal)`.
- `assessment_chat_thread`, `assessment_chat_message` and their two enums are dropped. There is no assessment column: the assessment a thread is about is 02's `focus`.

**Payload** (`copilotMessagePayloadSchema` in `src/lib/schemas.ts`):
```ts
z.discriminatedUnion("kind", [
  z.object({ kind: z.literal(User), text: z.string() }),
  z.object({ kind: z.literal(Text), text: z.string(), reasoning: z.string() }),
  z.object({
    kind: z.literal(Tool),
    callId: z.string(), name: z.enum(CopilotToolName), args: z.unknown(),
    result: z.string().nullable(),   // null until the tool returns
    truncated: z.boolean(), isError: z.boolean(),
  }),
])
```
User prompts get their own kind, so 02 can add `focus` to them without touching assistant rows. 05 adds `citations` to `text`.

**Tool-row lifecycle.** A tool row is inserted `Streaming` with `result: null`. At its result it becomes `Completed` with `completedAt` set. `isError` is the outcome; `status` is the lifecycle. When a turn fails or is canceled, every row of that turn still `Streaming` is marked `Failed`, so a reload never shows a tool "running…" forever. The reducer applies the same rule live on `failed`, `canceled` and the client-side turn timeout.

**Threads are author-owned.** Mint, load and the socket upgrade all check `(thread id, organization, created_by_user_id = caller)`. The list shows the caller's own threads in the organization that have at least one message. 02 adds Owner/Admin read access.

**Interim quirk (until 02):** the dialog's thread switcher lists all of the author's threads, not just the ones about the current assessment. Tools stay closed over the page's assessment.

### 2. Generic tool types

```ts
// src/lib/types/ai.ts
export type ToolDefinition<TName extends string = string> = { name: TName; … };
export type DefineToolInput<TName extends string, TInput> = { name: TName; … };
export type ToolCompletionInput<TName extends string = string> = { …; tools: ToolDefinition<TName>[] };
export type ToolCompletionEvent<TName extends string = string> =
  | …
  | { kind: ToolCall; callId: string; name: TName; args: unknown }
  | { kind: ToolResult; callId: string; name: TName; result: string; truncated: boolean; isError: boolean };
```

`runToolCompletion<TName>` builds `toolsByName: Map<string, ToolDefinition<TName>>`, so the lookup needs no cast. `defineTool<TName, TInput>` changes the same way. The assessment chat instantiates everything with `CopilotToolName`.

### 3. Expected errors become tool results

`executeTool({ tool, args, maxChars })` is a file-local helper in `tool-completion.ts`:
- **Success:** it returns the serialized, truncated result.
- **An `AppError`:** it returns `JSON.stringify({ error: { code, message } })` with `isError: true`. The model can read it, apologize, or try another id.
- **Anything else:** it rethrows, so a programming error still fails the turn loudly through the existing `Failed` path, and its `console.error` still fires. An abort is never an `AppError`, so it propagates.

The model sees a successful result through `wrapToolResultForModel` (the untrusted-data fence). An error result goes through `toToolErrorMessage` unfenced, because the server wrote it. Tool errors still count against `maxToolTurns`, so a model that keeps guessing ids hits the final round (which has no tools) and must answer.

### 4. Invalid arguments emit events

The unparseable-JSON and schema-failure branches now yield:
- a `ToolCall` whose `args` is the raw string, or the parsed value if the JSON parsed;
- a `ToolResult` with `isError: true` and the failure text (`Invalid arguments: …` with the prettified Zod message).

They also append the same `toToolErrorMessage` as before. The recruiter sees a red tool card, and the history replays the mistake so the model does not repeat it.

An **unknown tool name** stays model-only. Events carry only registered names, so an unknown one has no card to render.

### 5. Persist args and the error flag

- `run-assessment-chat-turn.ts` keeps `toolCalls: Map<callId, { ordinal, args }>`, filled at `ToolCall`. The `ToolResult` update writes the stored args, `isError`, status `Completed` and `completedAt`.
- The `tool_result` server frame gains `isError`.
- The loader and reducer carry `isError` and `status` onto the tool row view.
- The message builder replays raw-string args verbatim, otherwise `JSON.stringify(args)`. It replays `isError` results unfenced, matching the live loop.
- `assessment-chat-tool-card.tsx`:
  - An error row shows `WarningCircle` in `text-destructive`, a "failed" tag, and a destructive result block.
  - "running…" shows only while the row is `Streaming`.
  - A `Failed` row with no result reads "interrupted".

## Files added / changed

| Path | Change |
|---|---|
| `src/lib/enums/copilot.ts` | **new**: tool name, role, status and payload-kind enums |
| `src/lib/enums/recruiter-chat.ts` | drops the four enums that moved |
| `src/server/db/schema.ts`, `src/server/db/types.ts` | `copilot_thread` / `copilot_message` and their enums replace `assessment_chat_*` |
| `src/lib/schemas.ts` | `copilotMessagePayloadSchema`; `isError` on the `tool_result` frame |
| `src/lib/types/ai.ts` | tool types generic over `TName`; `isError` on `ToolResult` |
| `src/server/ai/tool-completion.ts` | generic loop, `executeTool`, events on the invalid-args paths |
| `src/lib/helpers/recruiter-chat/define-tool.ts` | generic `defineTool<TName, TInput>` |
| `src/server/services/recruiter-chat/*` | new tables; author checks; tool-row lifecycle; args persisted |
| `server/lib/helpers/recruiter-chat/authenticate-chat-upgrade.ts` | author check on the thread |
| `src/lib/types/recruiter-chat.ts` | `isError` and `status` on the tool view; copilot enums |
| `src/lib/helpers/recruiter-chat/{build-assessment-chat-messages,reduce-assessment-chat}.ts` | new payload kinds; error replay; tool lifecycle |
| `assessment-chat-{tool-card,message,overlay}.tsx` | error and interrupted styling; copilot enums |
| `tests/unit/ai/tool-completion.test.ts` | **new**: drives the loop against a mocked OpenRouter stream |
| `tests/unit/recruiter-chat/*.test.ts` | new payload fixtures and cases |

`executeTool` stays file-local. The loop test mocks `@/server/ai/openrouter` and imports the module dynamically, the same way `decision-completion.test.ts` does, so nothing is exported just for testing.

## Key decisions

- **Only `AppError` is recoverable.** The typed-error rule means every expected domain failure is an `AppError`. A `TypeError` inside a tool is a bug, and turning it into a model-visible tool error would hide it.
- **`isError` is its own field**, not a sentinel inside `result`, so the UI can style it and the model-message builder can replay it without parsing JSON.
- **Storage moves in 01, names move in 02.** The tables are the part that is expensive to change later. The socket and UI names go away with the dialog in 02 anyway.

## Verification

- `bun run check` passes.
- Unit tests:
  - The loop: an `AppError` becomes an `isError` result and the turn finishes; a `TypeError` fails the turn; an abort propagates; invalid JSON and schema failures emit a call and an error result without running the tool.
  - The reducer folds `isError`, completes a tool row on its result, and fails a pending tool row on `failed`, `canceled` or timeout.
  - The builder replays `isError` results unfenced and raw-string args verbatim.
- The user runs `bun run db:generate` (choose **create**, not rename, if drizzle-kit asks about the `copilot_*` tables), then `bun run db:migrate`.
- By hand (the user starts the stack):
  1. Ask a tool question and reload: the tool card still shows its args and result.
  2. Press Stop during a tool call and reload: the card reads "interrupted".
  3. A second member of the same org does not see the first member's threads.
- A forced tool failure is not reachable from the UI in this PR, because assessment tools take no ids yet. The loop test covers it, and 02 exercises it for real.

## Open questions

- None specific to this PR.
