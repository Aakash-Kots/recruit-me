import { describe, expect, test } from "vitest";
import { BriefSection } from "@/lib/enums/assessments";
import { insertBriefSection } from "@/lib/helpers/assessments/insert-brief-section";
import { joinBriefSections } from "@/lib/helpers/assessments/join-brief-sections";
import { splitBriefSections } from "@/lib/helpers/assessments/split-brief-sections";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const CANONICAL_BODY = [
  "## What to build",
  "",
  "A rate-limited job queue.",
  "",
  "### Details",
  "",
  "Postgres only.",
  "",
  "## What to submit",
  "",
  "A pull request.",
  "",
].join("\n");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("splitBriefSections and joinBriefSections", () => {
  test.each<[string, string]>([
    ["an empty body", ""],
    ["a body without headings", "Build a queue.\nIt should be fast."],
    ["a canonical body", CANONICAL_BODY],
    ["CRLF line endings", "## What to build\r\n\r\nA queue.\r\n\r\n## Notes\r\nx"],
    ["a heading at the very end", "Intro text\n## Out of scope"],
    ["duplicate headings", "## What to build\na\n## What to build\nb\n"],
    ["a heading inside a code fence", "## What to build\n```\n## not a heading\n```\n"],
    ["whitespace only", "\n\n   \n"],
    ["intro then sections", "Intro.\n\n## What we'll look at\nTests.\n"],
  ])("joins %s back exactly", (_, body) => {
    expect(joinBriefSections(splitBriefSections(body))).toBe(body);
  });

  test("keeps a level-three heading inside its section", () => {
    const blocks = splitBriefSections(CANONICAL_BODY);
    expect(blocks.map((block) => block.section)).toEqual([
      null,
      BriefSection.WhatToBuild,
      BriefSection.WhatToSubmit,
    ]);
    expect(blocks[1]?.text).toBe(
      "A rate-limited job queue.\n\n### Details\n\nPostgres only.",
    );
  });

  test("matches canonical headings regardless of case and apostrophe style", () => {
    const blocks = splitBriefSections("## WHAT WE’LL LOOK AT\nTests\n");
    expect(blocks[1]?.section).toBe(BriefSection.WhatWeLookAt);
  });

  test("treats a repeated canonical heading as custom", () => {
    const blocks = splitBriefSections("## What to build\na\n## What to build\nb\n");
    expect(blocks.map((block) => block.section)).toEqual([
      null,
      BriefSection.WhatToBuild,
      null,
    ]);
  });

  test("ignores a heading inside a code fence", () => {
    const blocks = splitBriefSections("## What to build\n```\n## not a heading\n```\n");
    expect(blocks).toHaveLength(2);
  });

  test("keeps the next heading on its own line after an edit drops the line ending", () => {
    const blocks = splitBriefSections(CANONICAL_BODY);
    const edited = blocks.map((block) =>
      block.section === BriefSection.WhatToBuild
        ? { ...block, text: "Shorter.", trailing: "" }
        : block,
    );
    expect(joinBriefSections(edited)).toBe(
      "## What to build\n\nShorter.\n\n## What to submit\n\nA pull request.\n",
    );
  });

  test("puts text typed under a heading at the end of the body on its own line", () => {
    const blocks = splitBriefSections("Intro\n## Out of scope");
    const edited = blocks.map((block) =>
      block.section === BriefSection.OutOfScope ? { ...block, text: "Auth." } : block,
    );
    expect(joinBriefSections(edited)).toBe("Intro\n## Out of scope\nAuth.");
  });
});

describe("insertBriefSection", () => {
  test("places a missing section in canonical order", () => {
    const blocks = insertBriefSection({
      blocks: splitBriefSections(CANONICAL_BODY),
      section: BriefSection.OutOfScope,
    });
    expect(blocks.map((block) => block.section)).toEqual([
      null,
      BriefSection.WhatToBuild,
      BriefSection.OutOfScope,
      BriefSection.WhatToSubmit,
    ]);
    expect(joinBriefSections(blocks)).toContain(
      "Postgres only.\n\n## Out of scope\n\n## What to submit",
    );
  });

  test("appends a section that comes last with a blank line above it", () => {
    const blocks = insertBriefSection({
      blocks: splitBriefSections("## What to build\nA queue."),
      section: BriefSection.WhatWeLookAt,
    });
    expect(joinBriefSections(blocks)).toBe(
      "## What to build\nA queue.\n\n## What we'll look at\n\n",
    );
  });
});
