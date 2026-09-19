import { describe, expect, test } from "vitest";
import { WORKBENCH_TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS } from "@/lib/constants/workbench";
import { WorkbenchToolKind } from "@/lib/enums/workbench";
import { classifyClaudeTool } from "@/lib/helpers/workbench/classify-claude-tool";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("classifyClaudeTool", () => {
  test("maps Edit to a file-edit diff", () => {
    expect(
      classifyClaudeTool({
        toolName: "Edit",
        input: {
          file_path: "/repo/src/app.ts",
          old_string: "const a = 1;",
          new_string: "const a = 2;",
        },
      }),
    ).toEqual({
      toolKind: WorkbenchToolKind.FileEdit,
      path: "/repo/src/app.ts",
      oldText: "const a = 1;",
      newText: "const a = 2;",
    });
  });

  test("maps Write to a path and line count", () => {
    expect(
      classifyClaudeTool({
        toolName: "Write",
        input: { file_path: "/repo/a.txt", content: "one\ntwo\nthree" },
      }),
    ).toEqual({
      toolKind: WorkbenchToolKind.FileWrite,
      path: "/repo/a.txt",
      lineCount: 3,
    });
  });

  test("counts an empty Write as zero lines", () => {
    expect(
      classifyClaudeTool({
        toolName: "Write",
        input: { file_path: "/repo/a.txt", content: "" },
      }),
    ).toEqual({
      toolKind: WorkbenchToolKind.FileWrite,
      path: "/repo/a.txt",
      lineCount: 0,
    });
  });

  test("maps Read to a bare path", () => {
    expect(
      classifyClaudeTool({
        toolName: "Read",
        input: { file_path: "/repo/README.md" },
      }),
    ).toEqual({
      toolKind: WorkbenchToolKind.FileRead,
      path: "/repo/README.md",
    });
  });

  test("carries a Bash description when present, null when absent", () => {
    expect(
      classifyClaudeTool({
        toolName: "Bash",
        input: { command: "ls -la", description: "List files" },
      }),
    ).toEqual({
      toolKind: WorkbenchToolKind.Bash,
      command: "ls -la",
      description: "List files",
    });
    expect(
      classifyClaudeTool({ toolName: "Bash", input: { command: "ls -la" } }),
    ).toEqual({
      toolKind: WorkbenchToolKind.Bash,
      command: "ls -la",
      description: null,
    });
  });

  test("maps Grep and Glob to a search with an optional path", () => {
    expect(
      classifyClaudeTool({
        toolName: "Grep",
        input: { pattern: "TODO", path: "src" },
      }),
    ).toEqual({
      toolKind: WorkbenchToolKind.Search,
      pattern: "TODO",
      path: "src",
    });
    expect(
      classifyClaudeTool({ toolName: "Glob", input: { pattern: "**/*.ts" } }),
    ).toEqual({
      toolKind: WorkbenchToolKind.Search,
      pattern: "**/*.ts",
      path: null,
    });
  });

  test("falls back to capped input JSON for an unknown tool", () => {
    expect(
      classifyClaudeTool({
        toolName: "WebFetch",
        input: { url: "https://example.com", prompt: "summarize" },
      }),
    ).toEqual({
      toolKind: WorkbenchToolKind.Other,
      inputJson: JSON.stringify({
        url: "https://example.com",
        prompt: "summarize",
      }),
    });
  });

  test("tolerates a non-object input on a known tool", () => {
    expect(classifyClaudeTool({ toolName: "Read", input: null })).toEqual({
      toolKind: WorkbenchToolKind.FileRead,
      path: "",
    });
  });

  test("caps an oversized string field to the transcript budget", () => {
    const huge = "x".repeat(WORKBENCH_TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS + 500);
    const result = classifyClaudeTool({
      toolName: "Bash",
      input: { command: huge },
    });
    if (result.toolKind !== WorkbenchToolKind.Bash) throw new Error("kind");
    expect(result.command.length).toBeLessThan(huge.length);
    expect(result.command).toContain("characters omitted");
  });
});
