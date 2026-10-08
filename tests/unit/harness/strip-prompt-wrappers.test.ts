import { describe, expect, test } from "vitest";
import { stripPromptWrappers } from "@/lib/helpers/harness/strip-prompt-wrappers";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CONDUCTOR_WRAPPER = [
  "<system_instruction>",
  "You are working inside Conductor, a Mac app that lets the user run many coding agents in parallel.",
  "Do not rename the current branch unless the user explicitly tells you to do so.",
  "</system_instruction>",
].join("\n");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("stripPromptWrappers", () => {
  test("a Conductor wrapper is stripped down to the candidate's text", () => {
    expect(
      stripPromptWrappers(`${CONDUCTOR_WRAPPER}\n\nwrite the limiter`),
    ).toBe("write the limiter");
  });

  test("several leading wrappers are all stripped", () => {
    const prompt = `${CONDUCTOR_WRAPPER}\n<system-reminder>\nnote\n</system-reminder>\nfix it`;

    expect(stripPromptWrappers(prompt)).toBe("fix it");
  });

  test("a prompt without a wrapper is unchanged", () => {
    expect(stripPromptWrappers("  you can merge the PR into main\n")).toBe(
      "  you can merge the PR into main\n",
    );
  });

  test("an unlisted leading tag is the candidate's own text", () => {
    const prompt = "<div>Hello</div>\nwhy does this render twice?";

    expect(stripPromptWrappers(prompt)).toBe(prompt);
  });

  test("a wrapper tag after the candidate's text is kept", () => {
    const prompt = `fix it\n${CONDUCTOR_WRAPPER}`;

    expect(stripPromptWrappers(prompt)).toBe(prompt);
  });

  test("a prompt that is only wrappers is kept whole", () => {
    expect(stripPromptWrappers(CONDUCTOR_WRAPPER)).toBe(CONDUCTOR_WRAPPER);
  });

  test("a wrapper cut off before its closing tag is kept", () => {
    const prompt = "<system_instruction>\nYou are working inside Conductor";

    expect(stripPromptWrappers(prompt)).toBe(prompt);
  });
});
