import { describe, expect, test } from "vitest";
import { COPILOT_MENTION_QUERY_MAX_CHARS } from "@/lib/constants/copilot";
import {
  findCopilotMentionQuery,
  removeCopilotMentionQuery,
} from "@/lib/helpers/copilot/find-copilot-mention-query";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("findCopilotMentionQuery", () => {
  test("opens on an @ at the start of the draft", () => {
    expect(findCopilotMentionQuery({ text: "@pri", caret: 4 })).toEqual({
      start: 0,
      query: "pri",
    });
  });

  test("opens on a bare @ with an empty query", () => {
    expect(findCopilotMentionQuery({ text: "ask @", caret: 5 })).toEqual({
      start: 4,
      query: "",
    });
  });

  test("opens on an @ after a space or a line break", () => {
    expect(
      findCopilotMentionQuery({ text: "compare @pri", caret: 12 }),
    ).toEqual({ start: 8, query: "pri" });
    expect(findCopilotMentionQuery({ text: "hi\n@ro", caret: 6 })).toEqual({
      start: 3,
      query: "ro",
    });
  });

  test("ignores an @ inside a word, like an email address", () => {
    expect(
      findCopilotMentionQuery({ text: "me@acme.com", caret: 11 }),
    ).toBeNull();
  });

  test("closes when a space follows the @ directly", () => {
    expect(findCopilotMentionQuery({ text: "@ pri", caret: 5 })).toBeNull();
  });

  test("reads only up to the caret when it sits mid-word", () => {
    expect(findCopilotMentionQuery({ text: "@priya", caret: 4 })).toEqual({
      start: 0,
      query: "pri",
    });
  });

  test("keeps spaces inside the query", () => {
    expect(findCopilotMentionQuery({ text: "@Priya Sh", caret: 9 })).toEqual({
      start: 0,
      query: "Priya Sh",
    });
  });

  test("closes once a line break follows the @", () => {
    expect(findCopilotMentionQuery({ text: "@pri\nya", caret: 7 })).toBeNull();
  });

  test("closes once the query runs past the length cap", () => {
    const atCap = `@${"a".repeat(COPILOT_MENTION_QUERY_MAX_CHARS)}`;
    const pastCap = `${atCap}a`;
    expect(
      findCopilotMentionQuery({ text: atCap, caret: atCap.length }),
    ).not.toBeNull();
    expect(
      findCopilotMentionQuery({ text: pastCap, caret: pastCap.length }),
    ).toBeNull();
  });

  test("clamps a caret past the end of a replaced draft", () => {
    expect(findCopilotMentionQuery({ text: "@ro", caret: 50 })).toEqual({
      start: 0,
      query: "ro",
    });
  });

  test("finds nothing with the caret at the start", () => {
    expect(findCopilotMentionQuery({ text: "@pri", caret: 0 })).toBeNull();
  });
});

describe("removeCopilotMentionQuery", () => {
  test("closes up the space left on both sides of the cut", () => {
    expect(
      removeCopilotMentionQuery({
        text: "compare @pri with her peers",
        start: 8,
        caret: 12,
      }),
    ).toEqual({ text: "compare with her peers", caret: 8 });
  });

  test("leaves no space at the start of the draft", () => {
    expect(
      removeCopilotMentionQuery({ text: "@pri summarise", start: 0, caret: 4 }),
    ).toEqual({ text: "summarise", caret: 0 });
  });

  test("keeps the text after the caret when it abuts the cut", () => {
    expect(
      removeCopilotMentionQuery({ text: "see @pri, then", start: 4, caret: 8 }),
    ).toEqual({ text: "see , then", caret: 4 });
  });
});
