import { WorkbenchToolKind } from "@/lib/enums/workbench";
import { truncateToolOutput } from "@/lib/helpers/workbench/truncate-tool-output";
import type { ToolUseDetail } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One Claude `tool_use` block, named and with its raw provider-shaped input. */
export type ClassifyClaudeToolInput = {
  toolName: string;
  input: unknown;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The Claude Code tool names this maps to a first-class shape; every other name
// (WebFetch, Task, TodoWrite, MCP tools, …) falls through to `Other`.
const CLAUDE_TOOL_EDIT = "Edit";
const CLAUDE_TOOL_WRITE = "Write";
const CLAUDE_TOOL_READ = "Read";
const CLAUDE_TOOL_BASH = "Bash";
const CLAUDE_TOOL_GREP = "Grep";
const CLAUDE_TOOL_GLOB = "Glob";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function readString(input: unknown, key: string): string | null {
  if (typeof input !== "object" || input === null) return null;
  const value = (input as Record<string, unknown>)[key];
  return typeof value === "string" ? value : null;
}

// Every string a detail carries is capped to the transcript budget before it can
// reach the wire, so one huge edit or read path cannot blow the frame size.
function cap(value: string): string {
  return truncateToolOutput(value).text;
}

// /////////////////////////////////////////////
/* Classifier */
// /////////////////////////////////////////////

// The browser renders from `WorkbenchToolKind` + this detail and never sees a
// provider tool name, so a second agent backend reuses the same transcript UI.
/** Map a Claude `tool_use` block to the provider-neutral `ToolUseDetail`. */
export function classifyClaudeTool({
  toolName,
  input,
}: ClassifyClaudeToolInput): ToolUseDetail {
  switch (toolName) {
    case CLAUDE_TOOL_EDIT:
      return {
        toolKind: WorkbenchToolKind.FileEdit,
        path: cap(readString(input, "file_path") ?? ""),
        oldText: cap(readString(input, "old_string") ?? ""),
        newText: cap(readString(input, "new_string") ?? ""),
      };

    case CLAUDE_TOOL_WRITE: {
      const content = readString(input, "content") ?? "";
      return {
        toolKind: WorkbenchToolKind.FileWrite,
        path: cap(readString(input, "file_path") ?? ""),
        lineCount: content === "" ? 0 : content.split("\n").length,
      };
    }

    case CLAUDE_TOOL_READ:
      return {
        toolKind: WorkbenchToolKind.FileRead,
        path: cap(readString(input, "file_path") ?? ""),
      };

    case CLAUDE_TOOL_BASH: {
      const description = readString(input, "description");
      return {
        toolKind: WorkbenchToolKind.Bash,
        command: cap(readString(input, "command") ?? ""),
        description: description === null ? null : cap(description),
      };
    }

    case CLAUDE_TOOL_GREP:
    case CLAUDE_TOOL_GLOB: {
      const path = readString(input, "path");
      return {
        toolKind: WorkbenchToolKind.Search,
        pattern: cap(readString(input, "pattern") ?? ""),
        path: path === null ? null : cap(path),
      };
    }

    // Unknown tools keep their whole input as capped JSON, so the transcript
    // still shows what ran even before this map learns the tool's shape.
    default:
      return {
        toolKind: WorkbenchToolKind.Other,
        inputJson: cap(JSON.stringify(input ?? null)),
      };
  }
}
