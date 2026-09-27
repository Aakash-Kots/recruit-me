import { AgentTranscriptEntryKind } from "@/lib/enums/workbench";
import { clipActivitySnippet } from "@/lib/helpers/workbench/clip-activity-snippet";
import type { AgentTranscriptEntry } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Edit bodies and non-error tool output are dropped: the recruiter reads what
// happened and why, and can resolve the row's key for the full record if needed.
/** Collapse one transcript entry to a single descriptive line. */
export function renderTranscriptEntry(entry: AgentTranscriptEntry): string {
  switch (entry.kind) {
    case AgentTranscriptEntryKind.UserPrompt:
      return `user: ${clipActivitySnippet(entry.text)}`;
    case AgentTranscriptEntryKind.AssistantText:
      return `assistant: ${clipActivitySnippet(entry.text)}`;
    case AgentTranscriptEntryKind.ToolUse:
      return `tool call: ${entry.toolName}`;
    case AgentTranscriptEntryKind.ToolResult:
      return entry.isError
        ? `tool error: ${clipActivitySnippet(entry.output.text)}`
        : "tool result: ok";
    case AgentTranscriptEntryKind.TurnResult:
      return `turn ${entry.outcome}`;
    case AgentTranscriptEntryKind.SystemNote:
      return `note: ${entry.note}`;
  }
}
