import { describe, expect, test } from "vitest";
import { WORKBENCH_TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS } from "@/lib/constants/workbench";
import { truncateToolOutput } from "@/lib/helpers/workbench/truncate-tool-output";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("truncateToolOutput", () => {
  test("passes text under the budget through untouched", () => {
    expect(truncateToolOutput("all good")).toEqual({
      text: "all good",
      omittedChars: 0,
    });
  });

  test("passes text exactly at the budget through untouched", () => {
    const text = "x".repeat(WORKBENCH_TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS);
    expect(truncateToolOutput(text)).toEqual({ text, omittedChars: 0 });
  });

  test("keeps the head and tail and reports the omitted count", () => {
    const head = "H".repeat(WORKBENCH_TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS);
    const middle = "M".repeat(5_000);
    const tail = "T".repeat(WORKBENCH_TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS);
    const result = truncateToolOutput(`${head}${middle}${tail}`);

    expect(result.omittedChars).toBe(
      head.length + middle.length + tail.length -
        WORKBENCH_TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS,
    );
    expect(result.text.startsWith("H")).toBe(true);
    expect(result.text.endsWith("T")).toBe(true);
    expect(result.text).toContain("characters omitted");
    expect(result.text).not.toContain("M");
  });

  test("splits the kept budget across head and tail", () => {
    const text = "a".repeat(WORKBENCH_TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS * 2);
    const result = truncateToolOutput(text);
    const keptChars = result.text.replace(/\n…\[[^\]]*\]…\n/, "").length;
    expect(keptChars).toBe(WORKBENCH_TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS);
  });
});
