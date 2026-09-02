import { describe, expect, test } from "vitest";
import {
  SearchIntentFacet,
  SearchTerminalCommand,
  TerminalInputKind,
} from "@/lib/enums/search-terminal";
import { parseSearchTerminalCommand } from "@/lib/helpers/search/parse-search-terminal-command";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("parseSearchTerminalCommand", () => {
  test("open and close resolve to their ordinal", () => {
    expect(parseSearchTerminalCommand("open 3")).toEqual({
      kind: TerminalInputKind.Command,
      action: { command: SearchTerminalCommand.Open, ordinal: 3 },
    });
    expect(parseSearchTerminalCommand("close 12")).toEqual({
      kind: TerminalInputKind.Command,
      action: { command: SearchTerminalCommand.Close, ordinal: 12 },
    });
  });

  // The trap the whole "verb plus argument shape" rule exists for: a recruiter
  // searching for open-source work must not hit a broken `open` command.
  test("a verb with the wrong argument shape stays a search", () => {
    expect(parseSearchTerminalCommand("open source rust developer")).toEqual({
      kind: TerminalInputKind.Query,
      query: "open source rust developer",
    });
    expect(parseSearchTerminalCommand("help me find a staff engineer")).toEqual({
      kind: TerminalInputKind.Query,
      query: "help me find a staff engineer",
    });
    expect(parseSearchTerminalCommand("drop table users")).toEqual({
      kind: TerminalInputKind.Query,
      query: "drop table users",
    });
  });

  test("clear and help take no arguments", () => {
    expect(parseSearchTerminalCommand("clear")).toEqual({
      kind: TerminalInputKind.Command,
      action: { command: SearchTerminalCommand.Clear },
    });
    expect(parseSearchTerminalCommand("help")).toEqual({
      kind: TerminalInputKind.Command,
      action: { command: SearchTerminalCommand.Help },
    });
  });

  test("drop reads a facet flag with or without dashes", () => {
    const bare = parseSearchTerminalCommand("drop lang=go");
    const dashed = parseSearchTerminalCommand("drop --lang=go");

    expect(bare).toEqual({
      kind: TerminalInputKind.Command,
      action: {
        command: SearchTerminalCommand.Drop,
        drop: { facet: SearchIntentFacet.Language, value: "go" },
      },
    });
    expect(dashed).toEqual(bare);
  });

  test("drop keeps spaces and parentheses inside a location value", () => {
    expect(parseSearchTerminalCommand("drop loc=remote (eu)")).toEqual({
      kind: TerminalInputKind.Command,
      action: {
        command: SearchTerminalCommand.Drop,
        drop: { facet: SearchIntentFacet.Location, value: "remote (eu)" },
      },
    });
  });

  test("an unknown facet falls back to a search rather than failing", () => {
    expect(parseSearchTerminalCommand("drop colour=blue")).toEqual({
      kind: TerminalInputKind.Query,
      query: "drop colour=blue",
    });
  });

  test("a zero or negative ordinal is not a command", () => {
    expect(parseSearchTerminalCommand("open 0").kind).toBe(
      TerminalInputKind.Query,
    );
    expect(parseSearchTerminalCommand("open -1").kind).toBe(
      TerminalInputKind.Query,
    );
  });

  test("verbs are matched case-insensitively", () => {
    expect(parseSearchTerminalCommand("OPEN 2")).toEqual({
      kind: TerminalInputKind.Command,
      action: { command: SearchTerminalCommand.Open, ordinal: 2 },
    });
  });

  test("ordinary prose runs as a search", () => {
    expect(parseSearchTerminalCommand("  senior go engineer  ")).toEqual({
      kind: TerminalInputKind.Query,
      query: "senior go engineer",
    });
  });
});
