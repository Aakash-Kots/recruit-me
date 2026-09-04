import { describe, expect, test } from "vitest";
import { ResumeBlockKind, ResumeRevisionSection } from "@/lib/enums/resume-revision";
import { toResumeDocumentBlocks } from "@/lib/helpers/resume-revision/to-resume-document-blocks";
import type { ResumeRevisionDraft } from "@/lib/schemas";
import type {
  ResumeDocumentBlock,
  ResumeRevisionHeader,
} from "@/lib/types/resume-revision";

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
    skills: [{ name: "TypeScript" }],
    education: [
      {
        institution: "MIT",
        credential: "BSc",
        fieldOfStudy: null,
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

function build(
  overrides: {
    draft?: Partial<ResumeRevisionDraft>;
    header?: Partial<ResumeRevisionHeader>;
  } = {},
): ResumeDocumentBlock[] {
  return toResumeDocumentBlocks({
    draft: draft(overrides.draft),
    header: header(overrides.header),
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toResumeDocumentBlocks", () => {
  test("ids are 1-based for indexed kinds and bare for singletons", () => {
    const ids = build().map((block) => block.id);
    expect(ids).toContain("header-name");
    expect(ids).toContain("skills-list");
    expect(ids).toContain("experience-role#1");
    expect(ids).toContain("education-institution#1");
  });

  test("blocks come out in reading order: header, experience, skills, education", () => {
    const ids = build().map((block) => block.id);
    expect(ids.indexOf("header-name")).toBeLessThan(
      ids.indexOf("experience-role#1"),
    );
    expect(ids.indexOf("experience-role#1")).toBeLessThan(ids.indexOf("skills-list"));
    expect(ids.indexOf("skills-list")).toBeLessThan(
      ids.indexOf("education-institution#1"),
    );
  });

  test("each block carries the section its card is grouped under", () => {
    const sections = new Map(build().map((block) => [block.id, block.section]));
    expect(sections.get("header-name")).toBe(ResumeRevisionSection.General);
    expect(sections.get("experience-role#1")).toBe(ResumeRevisionSection.Experience);
    expect(sections.get("skills-list")).toBe(ResumeRevisionSection.Skills);
    expect(sections.get("education-institution#1")).toBe(
      ResumeRevisionSection.Education,
    );
  });

  test("one block holds exactly one draft field", () => {
    const texts = new Map(build().map((block) => [block.id, block.text]));
    expect(texts.get("experience-role#1")).toBe("Engineer");
    expect(texts.get("experience-company#1")).toBe("Acme");
    expect(texts.get("experience-description#1")).toBe("Built things");
  });

  // Inviting the model to comment on a field the reader cannot see would produce
  // a card pointing at nothing.
  test("an empty field produces no block at all", () => {
    const ids = build().map((block) => block.id);
    expect(ids).not.toContain("education-field-of-study#1");
  });

  test("every entry gets its own numbered blocks", () => {
    const ids = build({
      draft: {
        experiences: [
          {
            sourceExperienceId: "exp-1",
            companyName: "Acme",
            title: "Engineer",
            startedOn: null,
            endedOn: null,
            isCurrent: false,
            description: null,
          },
          {
            sourceExperienceId: "exp-2",
            companyName: "Globex",
            title: "Intern",
            startedOn: null,
            endedOn: null,
            isCurrent: false,
            description: null,
          },
        ],
      },
    }).map((block) => block.id);
    expect(ids).toContain("experience-role#1");
    expect(ids).toContain("experience-role#2");
  });

  test("an empty draft still yields the header the profile provides", () => {
    const blocks = build({
      draft: {
        summary: null,
        experiences: [],
        skills: [],
        education: [],
        projects: [],
        certifications: [],
        links: [],
      },
    });
    expect(blocks.map((block) => block.anchor.kind)).toEqual([
      ResumeBlockKind.HeaderName,
      ResumeBlockKind.HeaderHeadline,
      ResumeBlockKind.HeaderContact,
    ]);
  });
});
