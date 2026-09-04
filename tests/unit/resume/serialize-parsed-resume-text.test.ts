import { describe, expect, test } from "vitest";
import { serializeParsedResumeText } from "@/lib/helpers/resume/serialize-parsed-resume-text";
import type { ParsedResume } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function parsed(overrides: Partial<ParsedResume> = {}): ParsedResume {
  return {
    summary: "Platform engineer with a decade of backend work.",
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
    skills: ["TypeScript", "Go"],
    education: [
      {
        institution: "State University",
        credential: "BSc",
        fieldOfStudy: "Computer Science",
        startedOn: "2017",
        endedOn: "2021",
      },
    ],
    projects: [
      {
        name: "Analytical Engine",
        description: "A mechanical general-purpose computer.",
        url: "github.com/ada/engine",
        startedOn: "1837",
        endedOn: null,
      },
    ],
    certifications: [
      {
        name: "AWS Solutions Architect",
        issuer: "Amazon",
        issuedOn: "2022",
        credentialUrl: null,
      },
    ],
    links: [{ label: "GitHub", url: "github.com/ada" }],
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

  test("the sections a revised resume regenerates all reach the text layer", () => {
    const text = serializeParsedResumeText(parsed());
    expect(text).toContain("Summary\nPlatform engineer");
    expect(text).toContain("GitHub: github.com/ada");
    expect(text).toContain("Analytical Engine");
    expect(text).toContain("AWS Solutions Architect — Amazon");
  });

  test("an empty resume serializes to an empty string", () => {
    expect(
      serializeParsedResumeText({
        summary: null,
        experiences: [],
        skills: [],
        education: [],
        projects: [],
        certifications: [],
        links: [],
      }),
    ).toBe("");
  });
});
