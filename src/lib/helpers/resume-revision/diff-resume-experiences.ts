import { normalizeSkillName } from "@/lib/helpers/resume/normalize-skill-name";
import { toResumeDate } from "@/lib/helpers/resume/to-resume-date";
import type { ResumeRevisionDraftExperience } from "@/lib/types/resume-revision";
import type {
  RevisedResumeDiff,
  RevisionSourceExperience,
} from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DiffResumeExperiencesInput = {
  sourceExperiences: RevisionSourceExperience[];
  draftExperiences: ResumeRevisionDraftExperience[];
  sourceSkillNames: string[];
  draftSkillNames: string[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Compare two optional strings after trimming, treating blank as absent. */
function isSameText(a: string | null, b: string | null): boolean {
  const left = a?.trim() ? a.trim() : null;
  const right = b?.trim() ? b.trim() : null;
  return left === right;
}

// Partial dates are compared by the instant they resolve to, so "2021" and
// "2021-01-01" read as the same date rather than as an edit.
/** Compare two partial-date strings by the UTC instant each resolves to. */
function isSameDate(a: string | null, b: string | null): boolean {
  const left = toResumeDate(a)?.getTime() ?? null;
  const right = toResumeDate(b)?.getTime() ?? null;
  return left === right;
}

/** True when a draft entry is content-identical to the row it started from. */
function isExperienceUnchanged(
  source: RevisionSourceExperience,
  draft: ResumeRevisionDraftExperience,
): boolean {
  return (
    isSameText(source.companyName, draft.companyName) &&
    isSameText(source.title, draft.title) &&
    isSameDate(source.startedOn, draft.startedOn) &&
    isSameDate(source.endedOn, draft.endedOn) &&
    source.isCurrent === draft.isCurrent &&
    isSameText(source.description, draft.description)
  );
}

/** Reduce a list of skill spellings to the set of keys they normalize to. */
function toNormalizedSkillSet(names: string[]): Set<string> {
  return new Set(
    names.map(normalizeSkillName).filter((normalized) => normalized !== ""),
  );
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Split draft experiences into rows kept verbatim (their claims and verdicts
 * survive the apply) and rows that must be re-extracted, and report whether the
 * skill set changed. An unchanged entry that only moved keeps its row.
 */
export function diffResumeExperiences(
  input: DiffResumeExperiencesInput,
): RevisedResumeDiff {
  const sourceById = new Map(
    input.sourceExperiences.map((experience) => [experience.id, experience]),
  );
  const preservedIds = new Set<string>();

  const preservedExperiences: RevisedResumeDiff["preservedExperiences"] = [];
  const replacedExperiences: RevisedResumeDiff["replacedExperiences"] = [];

  input.draftExperiences.forEach((draft, displayOrder) => {
    const source =
      draft.sourceExperienceId === null
        ? undefined
        : sourceById.get(draft.sourceExperienceId);

    // A source id reused across two entries can preserve only the first: one row
    // cannot occupy two positions, so the duplicate becomes a fresh row.
    const isPreservable =
      source !== undefined &&
      !preservedIds.has(source.id) &&
      isExperienceUnchanged(source, draft);

    if (isPreservable) {
      preservedIds.add(source.id);
      preservedExperiences.push({ experienceId: source.id, displayOrder });
    } else {
      replacedExperiences.push({ draft, displayOrder });
    }
  });

  const sourceSkillSet = toNormalizedSkillSet(input.sourceSkillNames);
  const draftSkillSet = toNormalizedSkillSet(input.draftSkillNames);
  const isSkillSetChanged =
    sourceSkillSet.size !== draftSkillSet.size ||
    [...draftSkillSet].some((skill) => !sourceSkillSet.has(skill));

  return { preservedExperiences, replacedExperiences, isSkillSetChanged };
}
