import { describe, expect, test } from "vitest";
import { toCurrentParsedResume } from "@/lib/helpers/resume/to-current-parsed-resume";
import type { ParsedResume } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A payload written before the summary, project, certification and link sections
// existed, back when a skill was a `{ name }` object. The cast is the point: this
// is exactly what `parsed_payload` hands back.
function legacyPayload(): ParsedResume {
  return {
    experiences: [
      {
        companyName: "Acme",
        title: "Engineer",
        startedOn: "2021-06",
        endedOn: null,
        isCurrent: true,
        description: "Built things",
      },
    ],
    skills: [{ name: "TypeScript" }],
    education: [],
  } as unknown as ParsedResume;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toCurrentParsedResume", () => {
  test("sections a stored payload predates come back empty rather than undefined", () => {
    const parsed = toCurrentParsedResume(legacyPayload());
    expect(parsed.summary).toBeNull();
    expect(parsed.projects).toEqual([]);
    expect(parsed.certifications).toEqual([]);
    expect(parsed.links).toEqual([]);
  });

  test("every section is an array a replayed persist can map over", () => {
    const parsed = toCurrentParsedResume(legacyPayload());
    expect(() =>
      [
        ...parsed.experiences,
        ...parsed.skills,
        ...parsed.education,
        ...parsed.projects,
        ...parsed.certifications,
        ...parsed.links,
      ].map((entry) => entry),
    ).not.toThrow();
  });

  test("content the payload does carry is left exactly as it was", () => {
    const parsed = toCurrentParsedResume(legacyPayload());
    expect(parsed.experiences).toEqual(legacyPayload().experiences);
  });

  test("skills stored as `{ name }` objects come back as bare names", () => {
    expect(toCurrentParsedResume(legacyPayload()).skills).toEqual(["TypeScript"]);
  });

  test("a current payload passes through unchanged", () => {
    const current: ParsedResume = {
      summary: "Platform engineer.",
      experiences: [],
      skills: ["TypeScript"],
      education: [],
      projects: [
        {
          name: "Analytical Engine",
          description: null,
          url: "github.com/ada/engine",
          startedOn: null,
          endedOn: null,
        },
      ],
      certifications: [],
      links: [{ label: "GitHub", url: "github.com/ada" }],
    };
    expect(toCurrentParsedResume(current)).toEqual(current);
  });
});
