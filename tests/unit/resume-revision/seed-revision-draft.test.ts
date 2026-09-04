import { describe, expect, test } from "vitest";
import { seedRevisionDraft } from "@/lib/helpers/resume-revision/seed-revision-draft";
import type { SeedRevisionDraftInput } from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function input(
  overrides: Partial<SeedRevisionDraftInput> = {},
): SeedRevisionDraftInput {
  return {
    summary: "Platform engineer with a decade of backend work.",
    experiences: [
      {
        id: "exp-1",
        companyName: "Acme",
        title: "Engineer",
        startedOn: new Date("2021-03-01T00:00:00.000Z"),
        endedOn: null,
        isCurrent: true,
        description: "Built things",
      },
    ],
    skills: [{ name: "TypeScript" }],
    education: [
      {
        institution: "MIT",
        credential: "BSc",
        fieldOfStudy: null,
        startedOn: new Date("2016-09-01T00:00:00.000Z"),
        endedOn: new Date("2020-06-01T00:00:00.000Z"),
      },
    ],
    projects: [
      {
        name: "Analytical Engine",
        description: "A mechanical general-purpose computer.",
        url: "github.com/ada/engine",
        startedOn: new Date("1837-01-01T00:00:00.000Z"),
        endedOn: null,
      },
    ],
    certifications: [
      {
        name: "AWS Solutions Architect",
        issuer: "Amazon",
        issuedOn: new Date("2022-04-01T00:00:00.000Z"),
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

describe("seedRevisionDraft", () => {
  // The id is what lets an applied revision preserve the claims and verdicts
  // already paid for on an experience whose text never changed.
  test("each experience keeps the id of the row it came from", () => {
    expect(seedRevisionDraft(input()).experiences[0]?.sourceExperienceId).toBe(
      "exp-1",
    );
  });

  test("stored timestamps become the date strings the form edits", () => {
    const draft = seedRevisionDraft(input());
    expect(draft.experiences[0]?.startedOn).toBe("2021-03-01");
    expect(draft.education[0]?.endedOn).toBe("2020-06-01");
  });

  test("a missing date stays null rather than becoming an empty string", () => {
    const draft = seedRevisionDraft(input());
    expect(draft.experiences[0]?.endedOn).toBeNull();
    expect(draft.education[0]?.fieldOfStudy).toBeNull();
  });

  test("the current-role flag and prose carry through unchanged", () => {
    const draft = seedRevisionDraft(input());
    expect(draft.experiences[0]?.isCurrent).toBe(true);
    expect(draft.experiences[0]?.description).toBe("Built things");
  });

  test("skills are reduced to the names the draft carries", () => {
    expect(seedRevisionDraft(input()).skills).toEqual([{ name: "TypeScript" }]);
  });

  test("a resume with no rows seeds an empty but valid draft", () => {
    expect(
      seedRevisionDraft({
        summary: null,
        experiences: [],
        skills: [],
        education: [],
        projects: [],
        certifications: [],
        links: [],
      }),
    ).toEqual({
      summary: null,
      experiences: [],
      skills: [],
      education: [],
      projects: [],
      certifications: [],
      links: [],
    });
  });
});
