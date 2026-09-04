import { describe, expect, test } from "vitest";
import { ResumeBlockKind } from "@/lib/enums/resume-revision";
import { readDraftBlockText } from "@/lib/helpers/resume-revision/read-draft-block-text";
import { writeDraftBlockText } from "@/lib/helpers/resume-revision/write-draft-block-text";
import type { ResumeRevisionDraft } from "@/lib/schemas";
import type { ResumeRevisionHeader } from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function draft(): ResumeRevisionDraft {
  return {
    summary: "Platform engineer.",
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
      {
        sourceExperienceId: "exp-2",
        companyName: "Globex",
        title: "Intern",
        startedOn: "2019-06",
        endedOn: "2019-09",
        isCurrent: false,
        description: null,
      },
    ],
    skills: [{ name: "TypeScript" }],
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
  };
}

function header(): ResumeRevisionHeader {
  return {
    name: "Ada Lovelace",
    email: "ada@example.com",
    headline: "Staff Engineer",
    location: "London",
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("writeDraftBlockText", () => {
  test("a summary rewrite lands on the draft's own summary field", () => {
    const next = writeDraftBlockText({
      draft: draft(),
      anchor: { kind: ResumeBlockKind.SummaryText, entryIndex: 0 },
      text: "Backend engineer who ships.",
    });
    expect(next.summary).toBe("Backend engineer who ships.");
  });

  test("a project rewrite leaves the rest of that entry alone", () => {
    const next = writeDraftBlockText({
      draft: draft(),
      anchor: { kind: ResumeBlockKind.ProjectDescription, entryIndex: 0 },
      text: "The first general-purpose computer.",
    });
    expect(next.projects[0]?.description).toBe(
      "The first general-purpose computer.",
    );
    expect(next.projects[0]?.url).toBe("github.com/ada/engine");
  });

  // A URL is an address rather than prose, so the document never writes one and
  // a suggestion aimed at it must not silently rewrite the link.
  test("a link URL is not writable from the document", () => {
    const next = writeDraftBlockText({
      draft: draft(),
      anchor: { kind: ResumeBlockKind.LinkUrl, entryIndex: 0 },
      text: "example.com",
    });
    expect(next.links[0]?.url).toBe("github.com/ada");
  });

  test("what a block reads is what writing it back produces", () => {
    const anchor = {
      kind: ResumeBlockKind.ExperienceDescription,
      entryIndex: 0,
    };
    const next = writeDraftBlockText({
      draft: draft(),
      anchor,
      text: "Cut p99 latency by 40%",
    });
    expect(readDraftBlockText({ draft: next, header: header(), anchor })).toBe(
      "Cut p99 latency by 40%",
    );
  });

  test("only the anchored entry changes", () => {
    const next = writeDraftBlockText({
      draft: draft(),
      anchor: { kind: ResumeBlockKind.ExperienceRole, entryIndex: 1 },
      text: "Software Engineer Intern",
    });
    expect(next.experiences[0]?.title).toBe("Engineer");
    expect(next.experiences[1]?.title).toBe("Software Engineer Intern");
  });

  test("surrounding whitespace is trimmed off the written value", () => {
    const next = writeDraftBlockText({
      draft: draft(),
      anchor: { kind: ResumeBlockKind.ExperienceCompany, entryIndex: 0 },
      text: "  Initech\n",
    });
    expect(next.experiences[0]?.companyName).toBe("Initech");
  });

  // The reader sees one line of skills, so a rewrite of that line has to become
  // a list again rather than a single skill named after the whole line.
  test("the skills line is re-split on the separator it was joined with", () => {
    const next = writeDraftBlockText({
      draft: draft(),
      anchor: { kind: ResumeBlockKind.SkillsList, entryIndex: 0 },
      text: "TypeScript  ·  Postgres  ·  Rust",
    });
    expect(next.skills).toEqual([
      { name: "TypeScript" },
      { name: "Postgres" },
      { name: "Rust" },
    ]);
  });

  test("empty fragments in the skills line are dropped", () => {
    const next = writeDraftBlockText({
      draft: draft(),
      anchor: { kind: ResumeBlockKind.SkillsList, entryIndex: 0 },
      text: "TypeScript · · Postgres ·",
    });
    expect(next.skills).toEqual([{ name: "TypeScript" }, { name: "Postgres" }]);
  });

  test("clearing an optional field writes null, not an empty string", () => {
    const next = writeDraftBlockText({
      draft: draft(),
      anchor: { kind: ResumeBlockKind.ExperienceDescription, entryIndex: 0 },
      text: "   ",
    });
    expect(next.experiences[0]?.description).toBeNull();
  });

  test("clearing a required field is refused rather than blanking the entry", () => {
    const current = draft();
    expect(
      writeDraftBlockText({
        draft: current,
        anchor: { kind: ResumeBlockKind.ExperienceRole, entryIndex: 0 },
        text: "",
      }),
    ).toBe(current);
    expect(
      writeDraftBlockText({
        draft: current,
        anchor: { kind: ResumeBlockKind.EducationInstitution, entryIndex: 0 },
        text: "",
      }),
    ).toBe(current);
  });

  test("header and date blocks are no-ops because they are owned elsewhere", () => {
    const current = draft();
    expect(
      writeDraftBlockText({
        draft: current,
        anchor: { kind: ResumeBlockKind.HeaderName, entryIndex: 0 },
        text: "Someone Else",
      }),
    ).toBe(current);
    expect(
      writeDraftBlockText({
        draft: current,
        anchor: { kind: ResumeBlockKind.ExperienceDates, entryIndex: 0 },
        text: "2020 – 2024",
      }),
    ).toBe(current);
  });

  test("an entry index past the end leaves the draft untouched", () => {
    const current = draft();
    expect(
      writeDraftBlockText({
        draft: current,
        anchor: { kind: ResumeBlockKind.ExperienceRole, entryIndex: 9 },
        text: "Ghost",
      }),
    ).toBe(current);
  });
});
