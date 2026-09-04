import { describe, expect, test } from "vitest";
import { ResumeBlockKind } from "@/lib/enums/resume-revision";
import { readDraftBlockText } from "@/lib/helpers/resume-revision/read-draft-block-text";
import type { ResumeRevisionDraft } from "@/lib/schemas";
import type { ResumeRevisionHeader } from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function draft(overrides: Partial<ResumeRevisionDraft> = {}): ResumeRevisionDraft {
  return {
    summary: "Platform engineer with a decade of backend work.",
    experiences: [
      {
        sourceExperienceId: "exp-1",
        companyName: "Acme",
        title: "Engineer",
        startedOn: "2021-01",
        endedOn: null,
        isCurrent: true,
        description: "Built things",
      },
    ],
    skills: [{ name: "TypeScript" }, { name: "Postgres" }],
    education: [
      {
        institution: "MIT",
        credential: "BSc",
        fieldOfStudy: "Computer Science",
        startedOn: "2016",
        endedOn: "2020",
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

function header(
  overrides: Partial<ResumeRevisionHeader> = {},
): ResumeRevisionHeader {
  return {
    name: "Ada Lovelace",
    email: "ada@example.com",
    headline: "Staff Engineer",
    location: "London",
    ...overrides,
  };
}

function read(
  kind: ResumeBlockKind,
  entryIndex = 0,
  overrides: {
    draft?: Partial<ResumeRevisionDraft>;
    header?: Partial<ResumeRevisionHeader>;
  } = {},
): string | null {
  return readDraftBlockText({
    draft: draft(overrides.draft),
    header: header(overrides.header),
    anchor: { kind, entryIndex },
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readDraftBlockText", () => {
  test("the sections a revision regenerates each read their own field", () => {
    expect(read(ResumeBlockKind.SummaryText)).toBe(
      "Platform engineer with a decade of backend work.",
    );
    expect(read(ResumeBlockKind.ProjectName)).toBe("Analytical Engine");
    expect(read(ResumeBlockKind.ProjectUrl)).toBe("github.com/ada/engine");
    expect(read(ResumeBlockKind.CertificationIssuer)).toBe("Amazon");
    expect(read(ResumeBlockKind.LinkUrl)).toBe("github.com/ada");
  });

  test("header blocks read the profile, not the draft", () => {
    expect(read(ResumeBlockKind.HeaderName)).toBe("Ada Lovelace");
    expect(read(ResumeBlockKind.HeaderHeadline)).toBe("Staff Engineer");
  });

  test("contact joins the parts that exist and drops the ones that do not", () => {
    expect(read(ResumeBlockKind.HeaderContact)).toBe("ada@example.com  ·  London");
    expect(
      read(ResumeBlockKind.HeaderContact, 0, { header: { location: null } }),
    ).toBe("ada@example.com");
    expect(
      read(ResumeBlockKind.HeaderContact, 0, {
        header: { email: "", location: null },
      }),
    ).toBeNull();
  });

  test("each experience field is its own block", () => {
    expect(read(ResumeBlockKind.ExperienceRole)).toBe("Engineer");
    expect(read(ResumeBlockKind.ExperienceCompany)).toBe("Acme");
    expect(read(ResumeBlockKind.ExperienceDescription)).toBe("Built things");
  });

  test("a current role reads its end as Present", () => {
    expect(read(ResumeBlockKind.ExperienceDates)).toBe("2021-01 – Present");
  });

  test("the skills list is one block joined on the document separator", () => {
    expect(read(ResumeBlockKind.SkillsList)).toBe("TypeScript  ·  Postgres");
  });

  test("no skills reads as null rather than an empty line", () => {
    expect(read(ResumeBlockKind.SkillsList, 0, { draft: { skills: [] } })).toBeNull();
  });

  test("education fields read separately and the dates join", () => {
    expect(read(ResumeBlockKind.EducationCredential)).toBe("BSc");
    expect(read(ResumeBlockKind.EducationFieldOfStudy)).toBe("Computer Science");
    expect(read(ResumeBlockKind.EducationInstitution)).toBe("MIT");
    expect(read(ResumeBlockKind.EducationDates)).toBe("2016 – 2020");
  });

  // A card anchored at a deleted entry has to read null so it can be marked
  // stale rather than silently pointing at whichever row slid into its place.
  test("an entry index past the end of the draft reads null", () => {
    expect(read(ResumeBlockKind.ExperienceRole, 4)).toBeNull();
    expect(read(ResumeBlockKind.EducationInstitution, 4)).toBeNull();
  });
});
