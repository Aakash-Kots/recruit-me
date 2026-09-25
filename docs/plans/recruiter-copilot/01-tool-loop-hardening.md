# 01 — Tool-loop hardening

## Context

The first PR of the [recruiter-copilot series](README.md). The copilot's tools take ids chosen by the model, and every call checks those ids against the organization ([README §1](README.md#1-org-scoped-per-call-never-per-prompt)). Today's tool loop in `src/server/ai/tool-completion.ts` was written for a closure-bound registry whose tools could not be handed a wrong id, and it has four gaps that break once ids come from the model:

1. **A tool that throws fails the whole turn.** `await tool.execute(parsed.data)` (~L232) has no catch. A foreign or mistyped `assessmentId` would throw `AssessmentNotFoundError` from the scope guard and turn the recruiter's whole answer into "The assistant could not answer."
2. **Invalid arguments are invisible.** The unparseable-JSON and schema-failure paths (~L205–221) append a tool error message for the model but yield no `ToolCall`/`ToolResult` events. The recruiter sees a pause with no tool card, and nothing is persisted.
3. **Tool args are lost on persist.** `run-assessment-chat-turn.ts` (~L296) rewrites the tool row's payload at `ToolResult` with `args: null`, dropping the args it stored at `ToolCall`. After a reload the tool card shows no arguments, and `build-assessment-chat-messages.ts` (L106) replays `JSON.stringify(payload.args ?? {})` = `"{}"` to the model. That is harmless when tools take no ids, and wrong once they do.
4. **Tool names are hard-typed to one feature.** `ToolDefinition.name` / `DefineToolInput.name` and the `ToolCall`/`ToolResult` events in `src/lib/types/ai.ts` are typed `RecruiterChatToolName`, and the loop casts `call.name as RecruiterChatToolName`. The copilot has its own `CopilotToolName`.

This PR fixes all four on the existing assessment chat, which stays live until [02](02-copilot-core.md) replaces it. It ships no copilot surface. It is small on purpose: it changes the shared primitive, so it should merge and bake before 02 builds on it.

## Depends on

- Existing: `runToolCompletion` / `streamToolTurns` (`src/server/ai/tool-completion.ts`), `defineTool` (`src/lib/helpers/recruiter-chat/define-tool.ts`), `truncateToolResult` / `wrapToolResultForModel` (`src/lib/helpers/recruiter-chat/format-tool-result.ts`), `AppError` (`src/lib/errors/common.ts`), `run-assessment-chat-turn.ts`, `assessmentChatMessagePayloadSchema` and the server frame schema (`src/lib/schemas.ts` ~L4132–4260), the reducer (`src/lib/helpers/recruiter-chat/reduce-assessment-chat.ts`), and the tool card (`assessment-chat-tool-card.tsx`).

## Reconciliation with what shipped

- `toToolErrorMessage(callId, message)` (~L83) already exists and is the right model-facing shape. What's missing is the matching events.
- The `Failed` event and `describeProviderFailure` cover *provider* failures and must stay separate: a provider failure still ends the turn, but a tool failure no longer does.
- `APIUserAbortError` must still propagate untouched. A tool that throws because the signal aborted is a cancel, not a tool error.

## The changes

### 1. Generic tool types

```ts
// src/lib/types/ai.ts
export type ToolDefinition<TName extends string = string> = {
  name: TName;
  description: string;
  inputSchema: z.ZodType;
  execute: (input: unknown) => Promise<unknown>;
};
export type DefineToolInput<TName extends string, TInput> = { name: TName; … };
export type ToolCompletionInput<TName extends string = string> = { …; tools: ToolDefinition<TName>[] };
export type ToolCompletionEvent<TName extends string = string> =
  | …
  | { kind: ToolCall; callId: string; name: TName; args: unknown }
  | { kind: ToolResult; callId: string; name: TName; result: string; truncated: boolean; isError: boolean };
```

`runToolCompletion<TName>` builds `toolsByName: Map<string, ToolDefinition<TName>>`, so the lookup needs no cast. `defineTool<TName, TInput>` is changed the same way. The assessment chat instantiates everything with `RecruiterChatToolName`.

### 2. Expected errors become tool results

In the per-call loop:

```ts
yield { kind: ToolCall, callId, name: tool.name, args: parsed.data };
const outcome = await executeTool(tool, parsed.data, input.signal);
yield { kind: ToolResult, callId, name: tool.name, result: outcome.text, truncated: outcome.truncated, isError: outcome.isError };
messages = [...messages, { role: "tool", tool_call_id: callId, content: wrapToolResultForModel(…) }];
```

`executeTool` is a file-local helper:
- **Success:** it returns the serialized, truncated result.
- **An `AppError` that is not an abort:** it returns `JSON.stringify({ error: { code, message } })` with `isError: true`. The model can read it, apologize, or try another id.
- **Anything else:** it rethrows, so a programming error still fails the turn loudly through the existing `Failed` path, and its `console.error` still fires.

Tool errors still count against `maxToolTurns`, so a model that keeps guessing ids hits the final round (which has no tools) and must answer.

### 3. Invalid arguments emit events

The unparseable-JSON and schema-failure branches now yield:
- a `ToolCall` whose `args` is the raw string, or the parsed value if it parsed;
- a `ToolResult` with `isError: true` and the prettified Zod message.

They also append the same `toToolErrorMessage` as today. The recruiter sees a red tool card ("Invalid arguments: assessmentId: expected uuid"), and the history replays the mistake so the model does not repeat it.

### 4. Persist args and the error flag

- `assessmentChatMessagePayloadSchema`'s tool variant gains `isError: z.boolean().default(false)`. It is jsonb, so no migration is needed, and old rows parse with `false`.
- The `tool_result` server frame gains `isError: z.boolean()`.
- `run-assessment-chat-turn.ts` keeps `argsByCallId: Map<string, unknown>`, filled at `ToolCall`. The `ToolResult` update writes `args: argsByCallId.get(event.callId) ?? null` and `isError`.
- `reduce-assessment-chat.ts` carries `isError` onto the tool row view.
- `assessment-chat-tool-card.tsx` renders an error row with the `text-destructive` token and a `WarningCircle` icon (Phosphor).

## Files added / changed

| Path | Change |
|---|---|
| `src/lib/types/ai.ts` | `ToolDefinition`, `DefineToolInput`, `ToolCompletionInput`, `ToolCompletionEvent` generic over `TName`; `isError` on `ToolResult` |
| `src/server/ai/tool-completion.ts` | generic `runToolCompletion`; drop the name cast; `executeTool` helper; events on the invalid-args paths |
| `src/lib/helpers/recruiter-chat/define-tool.ts` | generic `defineTool<TName, TInput>` |
| `src/server/services/recruiter-chat/build-assessment-tools.ts` | `ToolDefinition<RecruiterChatToolName>[]` |
| `src/server/services/recruiter-chat/run-assessment-chat-turn.ts` | `argsByCallId`; persist `args` and `isError` |
| `src/lib/schemas.ts` | `isError` on the tool payload variant and the `tool_result` frame |
| `src/lib/types/recruiter-chat.ts` | `isError` on the tool message view |
| `src/lib/helpers/recruiter-chat/reduce-assessment-chat.ts` | fold `isError` |
| `src/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-chat-tool-card.tsx` | error styling |
| `tests/unit/ai/tool-completion-execute-tool.test.ts` | **new**, testing the exported pure part (see below) |
| `tests/unit/recruiter-chat/build-assessment-chat-messages.test.ts`, `reduce-assessment-chat.test.ts` | new cases |

For testability, move the pure classification `(error) → { text, isError } | rethrow` into `src/lib/helpers/ai/to-tool-error-result.ts` and unit-test it. Keep `executeTool` itself file-local in `tool-completion.ts`.

## Key decisions

- **Only `AppError` is recoverable.** The typed-error rule means every expected domain failure is an `AppError`. A `TypeError` inside a tool is a bug, and turning it into a model-visible tool error would hide it.
- **`isError` is its own field**, not a sentinel inside `result`, so the UI can style it and the model-message builder can label it without parsing JSON.

## Verification

- `bun run check` passes.
- Unit tests:
  - `to-tool-error-result` maps an `AssessmentNotFoundError` to `{ isError: true }`, rethrows a `TypeError`, and rethrows an abort.
  - The reducer folds `tool_result.isError`.
  - A message rebuild from stored rows replays the stored args, not `"{}"`.
- By hand (the user starts the stack): open an assessment's chat, ask a tool question, reload, and check the tool card shows its args. A forced tool failure is not reachable from the UI in this PR because assessment tools take no ids yet. The unit test covers it, and 02 exercises it for real.

## Open questions

- None specific to this PR.
