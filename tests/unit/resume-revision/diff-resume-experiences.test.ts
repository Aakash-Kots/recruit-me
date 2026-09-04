import { describe, expect, test } from "vitest";
import { diffResumeExperiences } from "@/lib/helpers/resume-revision/diff-resume-experiences";
import type { ResumeRevisionDraftExperience } from "@/lib/types/resume-revision";
import type { RevisionSourceExperience } from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function source(
  overrides: Partial<RevisionSourceExperience> = {},
): RevisionSourceExperience {
  return {
    id: "e1",
    companyName: "Acme",
    title: "Engineer",
    startedOn: "2021-06-01",
    endedOn: "2022-06-01",
    isCurrent: false,
    description: "Built things",
    ...overrides,
  };
}

function draftExperience(
  overrides: Partial<ResumeRevisionDraftExperience> = {},
): ResumeRevisionDraftExperience {
  return {
    sourceExperienceId: "e1",
    companyName: "Acme",
    title: "Engineer",
    startedOn: "2021-06",
    endedOn: "2022-06",
    isCurrent: false,
    description: "Built things",
    ...overrides,
  };
}

function diff(input: {
  sourceExperiences?: RevisionSourceExperience[];
  draftExperiences?: ResumeRevisionDraftExperience[];
  sourceSkillNames?: string[];
  draftSkillNames?: string[];
}) {
  return diffResumeExperiences({
    sourceExperiences: input.sourceExperiences ?? [source()],
    draftExperiences: input.draftExperiences ?? [draftExperience()],
    sourceSkillNames: input.sourceSkillNames ?? [],
    draftSkillNames: input.draftSkillNames ?? [],
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("diffResumeExperiences", () => {
  test("an untouched entry is preserved so its claims survive the apply", () => {
    const result = diff({});
    expect(result.preservedExperiences).toEqual([
      { experienceId: "e1", displayOrder: 0 },
    ]);
    expect(result.replacedExperiences).toHaveLength(0);
  });

  // Partial and full dates that resolve to the same instant are the same date;
  // otherwise every re-save would re-extract every experience over formatting.
  test("a date written more precisely but to the same instant is unchanged", () => {
    const result = diff({
      sourceExperiences: [source({ startedOn: "2021-06-01" })],
      draftExperiences: [draftExperience({ startedOn: "2021-06" })],
    });
    expect(result.preservedExperiences).toHaveLength(1);
  });

  test("an entry that only moved keeps its row at the new position", () => {
    const result = diff({
      sourceExperiences: [source({ id: "a" }), source({ id: "b" })],
      draftExperiences: [
        draftExperience({ sourceExperienceId: "b" }),
        draftExperience({ sourceExperienceId: "a" }),
      ],
    });
    expect(result.preservedExperiences).toEqual([
      { experienceId: "b", displayOrder: 0 },
      { experienceId: "a", displayOrder: 1 },
    ]);
    expect(result.replacedExperiences).toHaveLength(0);
  });

  test("an edited field forces a fresh row and re-extraction", () => {
    const result = diff({
      draftExperiences: [draftExperience({ title: "Senior Engineer" })],
    });
    expect(result.preservedExperiences).toHaveLength(0);
    expect(result.replacedExperiences).toHaveLength(1);
    expect(result.replacedExperiences[0]?.displayOrder).toBe(0);
  });

  test("an entry with no source row is a new row", () => {
    const result = diff({
      draftExperiences: [draftExperience({ sourceExperienceId: null })],
    });
    expect(result.replacedExperiences).toHaveLength(1);
    expect(result.preservedExperiences).toHaveLength(0);
  });

  test("a removed entry leaves nothing preserved for its row", () => {
    const result = diff({
      sourceExperiences: [source({ id: "a" }), source({ id: "b" })],
      draftExperiences: [draftExperience({ sourceExperienceId: "a" })],
    });
    expect(result.preservedExperiences).toEqual([
      { experienceId: "a", displayOrder: 0 },
    ]);
  });

  // One row cannot occupy two positions, so a duplicated source id preserves the
  // first entry and re-creates the second rather than re-pointing the row twice.
  test("a source id reused across two entries preserves only the first", () => {
    const result = diff({
      sourceExperiences: [source({ id: "a" })],
      draftExperiences: [
        draftExperience({ sourceExperienceId: "a" }),
        draftExperience({ sourceExperienceId: "a" }),
      ],
    });
    expect(result.preservedExperiences).toEqual([
      { experienceId: "a", displayOrder: 0 },
    ]);
    expect(result.replacedExperiences).toHaveLength(1);
    expect(result.replacedExperiences[0]?.displayOrder).toBe(1);
  });

  test("reordering and re-casing the same skills is not a skill change", () => {
    const result = diff({
      sourceSkillNames: ["TypeScript", "Python"],
      draftSkillNames: ["python", "TypeScript"],
    });
    expect(result.isSkillSetChanged).toBe(false);
  });

  test("adding a skill is a change so skill claims re-extract", () => {
    const result = diff({
      sourceSkillNames: ["TypeScript"],
      draftSkillNames: ["TypeScript", "Rust"],
    });
    expect(result.isSkillSetChanged).toBe(true);
  });

  test("removing a skill is a change", () => {
    const result = diff({
      sourceSkillNames: ["TypeScript", "Rust"],
      draftSkillNames: ["TypeScript"],
    });
    expect(result.isSkillSetChanged).toBe(true);
  });
});
