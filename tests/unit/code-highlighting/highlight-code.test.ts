import { describe, expect, test } from "vitest";
import { PLAIN_TEXT_LANGUAGE } from "@/lib/constants/code-highlighting";
import { highlightCode } from "@/lib/helpers/code-highlighting/highlight-code";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("highlightCode", () => {
  test("colours code with the app's syntax palette", async () => {
    const [line] = await highlightCode({
      code: "export function press(state: State) {}",
      language: "ts",
    });

    expect(line).toContainEqual({
      content: "export",
      color: "var(--cm-keyword)",
    });
    expect(line).toContainEqual({
      content: "press",
      color: "var(--cm-function)",
    });
  });

  test("tokenises TSX past the first few tokens of a line", async () => {
    const [line] = await highlightCode({
      code: "const [state, dispatch] = useReducer(press, initialState);",
      language: "tsx",
    });

    expect(line).toContainEqual({
      content: "useReducer",
      color: "var(--cm-function)",
    });
  });

  test("keeps one entry per source line", async () => {
    const lines = await highlightCode({
      code: "const a = 1;\n\nconst b = 2;",
      language: "ts",
    });

    expect(lines).toHaveLength(3);
    expect(
      lines.map((line) => line.map((token) => token.content).join("")),
    ).toEqual(["const a = 1;", "", "const b = 2;"]);
  });

  test("reads a quote cut from inside a JSDoc block as a comment", async () => {
    const lines = await highlightCode({
      code: ' * Evaluates an expression like "12+3×4".\n * A leading "-" makes it negative.',
      language: "ts",
    });

    const colors = new Set(lines.flat().map((token) => token.color));
    expect(colors).toEqual(new Set(["var(--cm-comment)"]));
  });

  test("resumes colouring code after the quoted comment closes", async () => {
    const lines = await highlightCode({
      code: " * Applies one key press.\n */\nexport function press() {}",
      language: "ts",
    });

    expect(lines[2]).toContainEqual({
      content: "export",
      color: "var(--cm-keyword)",
    });
  });

  test("leaves plain text and unknown languages uncoloured", async () => {
    for (const language of [PLAIN_TEXT_LANGUAGE, "not-a-language"]) {
      const lines = await highlightCode({ code: "hi\nthere", language });
      expect(lines).toEqual([
        [{ content: "hi", color: undefined }],
        [{ content: "there", color: undefined }],
      ]);
    }
  });
});
