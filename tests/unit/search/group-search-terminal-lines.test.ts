import { describe, expect, test } from "vitest";
import { TerminalLineKind, TerminalLineScope } from "@/lib/enums/search-terminal";
import { groupSearchTerminalLines } from "@/lib/helpers/search/group-search-terminal-lines";
import type { SearchTerminalLine } from "@/lib/types/search-terminal";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildPrompt(runIndex: number, rawQuery: string): SearchTerminalLine {
  return { id: `${runIndex}:prompt`, kind: TerminalLineKind.Prompt, rawQuery };
}

function buildNote(id: string, scope: TerminalLineScope): SearchTerminalLine {
  return { id, kind: TerminalLineKind.Note, text: id, scope };
}

function buildError(id: string, scope: TerminalLineScope): SearchTerminalLine {
  return { id, kind: TerminalLineKind.Error, text: id, stage: null, scope };
}

function buildWarn(id: string): SearchTerminalLine {
  return { id, kind: TerminalLineKind.Warn, text: id };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("groupSearchTerminalLines", () => {
  test("each prompt starts its own run, in buffer order", () => {
    const view = groupSearchTerminalLines([
      buildPrompt(1, "go engineers"),
      buildWarn("1:warn:1"),
      buildPrompt(2, "rust engineers"),
    ]);

    expect(view.runs.map((run) => run.rawQuery)).toEqual([
      "go engineers",
      "rust engineers",
    ]);
    expect(view.runs[0]?.warnings).toHaveLength(1);
    expect(view.runs[1]?.warnings).toHaveLength(0);
  });

  test("command output goes to the log, not to the run it was typed after", () => {
    const view = groupSearchTerminalLines([
      buildPrompt(1, "go engineers"),
      buildNote("1:help:1", TerminalLineScope.Command),
      buildError("1:error:2", TerminalLineScope.Command),
    ]);

    expect(view.commandLog.map((line) => line.id)).toEqual([
      "1:help:1",
      "1:error:2",
    ]);
    expect(view.runs[0]?.notes).toEqual([]);
    expect(view.runs[0]?.failure).toBeNull();
  });

  test("a run's failure and settled notes stay with that run", () => {
    const view = groupSearchTerminalLines([
      buildPrompt(1, "go engineers"),
      buildNote("1:summary", TerminalLineScope.Run),
      buildNote("1:unsupported-note", TerminalLineScope.Run),
      buildPrompt(2, "rust engineers"),
      buildError("2:error:5", TerminalLineScope.Run),
    ]);

    expect(view.runs[0]?.notes.map((note) => note.id)).toEqual([
      "1:summary",
      "1:unsupported-note",
    ]);
    expect(view.runs[0]?.failure).toBeNull();
    expect(view.runs[1]?.failure?.id).toBe("2:error:5");
    expect(view.commandLog).toEqual([]);
  });

  test("a rejected query keeps its prompt as a run with no output", () => {
    const view = groupSearchTerminalLines([
      buildPrompt(1, "x".repeat(600)),
      buildError("1:error", TerminalLineScope.Command),
    ]);

    expect(view.runs).toHaveLength(1);
    expect(view.runs[0]).toMatchObject({
      intent: null,
      results: [],
      empty: null,
      failure: null,
    });
    expect(view.commandLog).toHaveLength(1);
  });

  test("an empty buffer has no runs and no log", () => {
    expect(groupSearchTerminalLines([])).toEqual({ runs: [], commandLog: [] });
  });
});
