import { describe, expect, test } from "vitest";
import { serializeParsedResumeText } from "@/lib/helpers/resume/serialize-parsed-resume-text";
import type { ParsedResume } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function parsed(overrides: Partial<ParsedResume> = {}): ParsedResume {
  return {
    experiences: [
      {
        companyName: "Acme",
        title: "Engineer",
        startedOn: "2021-06",
        endedOn: "2022-06",
        isCurrent: false,
        description: "Built things",
      },
    ],
    skills: [{ name: "TypeScript" }, { name: "Go" }],
    education: [
      {
        institution: "State University",
        credential: "BSc",
        fieldOfStudy: "Computer Science",
        startedOn: "2017",
        endedOn: "2021",
      },
    ],
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("serializeParsedResumeText", () => {
  test("the same resume always serializes to the same text", () => {
    expect(serializeParsedResumeText(parsed())).toBe(
      serializeParsedResumeText(parsed()),
    );
  });

  test("each section's content is rendered", () => {
    const text = serializeParsedResumeText(parsed());
    expect(text).toContain("Engineer — Acme");
    expect(text).toContain("2021-06 - 2022-06");
    expect(text).toContain("Built things");
    expect(text).toContain("TypeScript, Go");
    expect(text).toContain("BSc, Computer Science — State University");
  });

  test("a current role reads as Present rather than a blank end", () => {
    const text = serializeParsedResumeText(
      parsed({
        experiences: [
          {
            companyName: "Acme",
            title: "Engineer",
            startedOn: "2023-01",
            endedOn: null,
            isCurrent: true,
            description: null,
          },
        ],
      }),
    );
    expect(text).toContain("2023-01 - Present");
  });

  test("an entry with no dates omits the range line instead of printing nulls", () => {
    const text = serializeParsedResumeText(
      parsed({
        experiences: [
          {
            companyName: "Acme",
            title: "Engineer",
            startedOn: null,
            endedOn: null,
            isCurrent: false,
            description: "Built things",
          },
        ],
      }),
    );
    expect(text).not.toContain("null");
    expect(text).toContain("Engineer — Acme\nBuilt things");
  });

  test("an empty resume serializes to an empty string", () => {
    expect(
      serializeParsedResumeText({
        experiences: [],
        skills: [],
        education: [],
      }),
    ).toBe("");
  });
});
