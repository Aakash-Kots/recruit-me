import { describe, expect, test } from "vitest";
import {
  COMPANY_CHUNK_MAX_CHARACTERS,
  COMPANY_CHUNK_TARGET_CHARACTERS,
} from "@/lib/constants/company-context";
import { splitMarkdownIntoChunks } from "@/lib/helpers/company-context/split-markdown-into-chunks";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toJoinedContent(markdown: string): string {
  return splitMarkdownIntoChunks(markdown)
    .map((chunk) => chunk.content)
    .join("");
}

function buildParagraphs(count: number, length: number): string {
  return Array.from(
    { length: count },
    (_, index) =>
      `${String(index).padStart(3, "0")} ${"word ".repeat(length / 5)}`,
  ).join("\n\n");
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("splitMarkdownIntoChunks", () => {
  test("a blank document has no chunks", () => {
    expect(splitMarkdownIntoChunks("")).toEqual([]);
    expect(splitMarkdownIntoChunks("  \n\n\t\n")).toEqual([]);
  });

  test("the chunks rejoin to the exact source", () => {
    const markdown = [
      "\n\nIntro before any heading.\n",
      "# Handbook\n\nWelcome.\n",
      "## On-call\n\nRotations are weekly.\n",
      `# Engineering\n\n${buildParagraphs(12, 400)}\n`,
      "Setext\n======\n\nBody under a setext heading.\n",
    ].join("\n");
    expect(toJoinedContent(markdown)).toBe(markdown);
  });

  test("ordinals count up from zero", () => {
    const chunks = splitMarkdownIntoChunks("# A\n\nx\n\n# B\n\ny\n\n# C\n\nz");
    expect(chunks.map((chunk) => chunk.ordinal)).toEqual([0, 1, 2]);
  });

  test("each top-level heading starts its own chunk", () => {
    const chunks = splitMarkdownIntoChunks(
      "# Leave\n\nTwenty days.\n\n# Expenses\n\nKeep receipts.",
    );
    expect(chunks.map((chunk) => chunk.headingPath)).toEqual([
      ["Leave"],
      ["Expenses"],
    ]);
    expect(chunks[1]?.content).toBe("# Expenses\n\nKeep receipts.");
  });

  test("small sibling subsections merge under their shared parent", () => {
    const chunks = splitMarkdownIntoChunks(
      "# Policies\n\n## Leave\n\nTwenty days.\n\n## Expenses\n\nKeep receipts.",
    );
    expect(chunks).toHaveLength(1);
    expect(chunks[0]?.headingPath).toEqual(["Policies"]);
  });

  test("setext headings open sections like ATX ones", () => {
    const chunks = splitMarkdownIntoChunks(
      "Leave\n=====\n\nTwenty days.\n\nExpenses\n========\n\nReceipts.",
    );
    expect(chunks.map((chunk) => chunk.headingPath)).toEqual([
      ["Leave"],
      ["Expenses"],
    ]);
  });

  test("a hash inside a fenced block is not a heading", () => {
    const chunks = splitMarkdownIntoChunks(
      "# Setup\n\n```sh\n# install the tools\nbrew bundle\n```\n\n# Deploy\n\nShip it.",
    );
    expect(chunks.map((chunk) => chunk.headingPath)).toEqual([
      ["Setup"],
      ["Deploy"],
    ]);
    expect(chunks[0]?.content).toContain("# install the tools");
  });

  test("text before the first heading is its own headingless chunk", () => {
    const chunks = splitMarkdownIntoChunks(
      "Read this first.\n\n# Leave\n\nTwenty days.",
    );
    expect(chunks.map((chunk) => chunk.headingPath)).toEqual([[], ["Leave"]]);
    expect(chunks[0]?.content).toBe("Read this first.\n\n");
  });

  test("blank lines ahead of the first heading join its chunk", () => {
    const markdown = "\n\n# Leave\n\nTwenty days.";
    expect(splitMarkdownIntoChunks(markdown)).toEqual([
      { ordinal: 0, headingPath: ["Leave"], content: markdown },
    ]);
  });

  test("an oversized section splits between blocks, every piece within the cap", () => {
    const markdown = `# Engineering\n\n${buildParagraphs(20, 600)}`;
    const chunks = splitMarkdownIntoChunks(markdown);

    expect(chunks.length).toBeGreaterThan(1);
    expect(
      chunks.every(
        (chunk) => chunk.content.length <= COMPANY_CHUNK_MAX_CHARACTERS,
      ),
    ).toBe(true);
    expect(
      chunks.every((chunk) => chunk.headingPath[0] === "Engineering"),
    ).toBe(true);
    expect(toJoinedContent(markdown)).toBe(markdown);
  });

  test("a single line longer than the cap is cut hard and still rejoins", () => {
    const markdown = `# Log\n\n${"x".repeat(COMPANY_CHUNK_MAX_CHARACTERS * 2 + 17)}`;
    const chunks = splitMarkdownIntoChunks(markdown);

    expect(
      chunks.every(
        (chunk) => chunk.content.length <= COMPANY_CHUNK_MAX_CHARACTERS,
      ),
    ).toBe(true);
    expect(toJoinedContent(markdown)).toBe(markdown);
  });

  test("a hard cut never splits a surrogate pair", () => {
    const markdown = `${"a".repeat(COMPANY_CHUNK_MAX_CHARACTERS - 1)}${"😀".repeat(COMPANY_CHUNK_TARGET_CHARACTERS)}`;
    const chunks = splitMarkdownIntoChunks(markdown);

    expect(
      chunks.every(
        (chunk) => !/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/.test(chunk.content),
      ),
    ).toBe(true);
    expect(toJoinedContent(markdown)).toBe(markdown);
  });
});
