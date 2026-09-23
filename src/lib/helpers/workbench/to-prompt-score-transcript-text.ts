import {
  AgentSystemNoteKind,
  AgentTranscriptEntryKind,
  AgentTurnOutcome,
} from "@/lib/enums/workbench";
import type { AgentTranscriptEntry } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Tool output is left out on purpose: the judge scores what the candidate
// wrote, and a thousand lines of test output tells it nothing about that.
/** The one line a transcript row contributes to the judge's view, or null to drop it. */
export function toPromptScoreTranscriptText(
  entry: AgentTranscriptEntry,
): string | null {
  switch (entry.kind) {
    case AgentTranscriptEntryKind.UserPrompt:
      return entry.text;
    case AgentTranscriptEntryKind.AssistantText:
      return entry.isPartial ? null : entry.text;
    case AgentTranscriptEntryKind.ToolUse:
      return `[used tool ${entry.toolName}]`;
    case AgentTranscriptEntryKind.ToolResult:
      return `[tool ${entry.isError ? "failed" : "finished"}, ${entry.output.text.length} chars]`;
    case AgentTranscriptEntryKind.TurnResult:
      return entry.outcome === AgentTurnOutcome.Completed
        ? null
        : `[turn ${entry.outcome}]`;
    case AgentTranscriptEntryKind.SystemNote:
      switch (entry.note) {
        case AgentSystemNoteKind.SandboxRecreated:
          return "[sandbox recreated]";
        case AgentSystemNoteKind.RedactedOnDevice:
          return "[redacted on device]";
        case AgentSystemNoteKind.ContextCompacted:
          return "[context compacted]";
      }
  }
}
