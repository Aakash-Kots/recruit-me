import { and, eq, gt, ne } from "drizzle-orm";
import { ResumeParseStatus } from "@/lib/enums/resume";
import { NotFoundError } from "@/lib/errors/common";
import { ResumeSupersededError } from "@/lib/errors/resume";
import { normalizeSkillName } from "@/lib/helpers/resume/normalize-skill-name";
import { toResumeDate } from "@/lib/helpers/resume/to-resume-date";
import type { ParsedResume } from "@/lib/schemas";
import type { NormalizedSkill, StoredResumeCounts } from "@/lib/types/resume";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  resume,
  resumeEducation,
  resumeExperience,
  resumeSkill,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StoreParsedResumeInput = {
  resumeId: string;
  candidateProfileId: string;
  parsed: ParsedResume;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Collapse spellings that normalize alike, keeping the candidate's wording. */
function toDistinctSkills(skills: ParsedResume["skills"]): NormalizedSkill[] {
  const seen = new Map<string, string>();
  for (const skill of skills) {
    const normalizedName = normalizeSkillName(skill.name);
    if (normalizedName && !seen.has(normalizedName)) {
      seen.set(normalizedName, skill.name.trim());
    }
  }
  return [...seen].map(([normalizedName, name]) => ({ name, normalizedName }));
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Replace a resume's parsed rows and make it the candidate's live resume. The
 * whole thing is one transaction so a retry cannot leave duplicate experiences.
 */
export async function storeParsedResume(
  input: StoreParsedResumeInput,
): Promise<StoredResumeCounts> {
  const database = input.database ?? db;

  const experiences = input.parsed.experiences.map((experience, index) => ({
    resumeId: input.resumeId,
    companyName: experience.companyName,
    title: experience.title,
    startedOn: toResumeDate(experience.startedOn),
    endedOn: toResumeDate(experience.endedOn),
    isCurrent: experience.isCurrent,
    description: experience.description,
    displayOrder: index,
  }));
  const skills = toDistinctSkills(input.parsed.skills).map((skill) => ({
    ...skill,
    resumeId: input.resumeId,
  }));
  const education = input.parsed.education.map((entry) => ({
    resumeId: input.resumeId,
    institution: entry.institution,
    credential: entry.credential,
    fieldOfStudy: entry.fieldOfStudy,
    startedOn: toResumeDate(entry.startedOn),
    endedOn: toResumeDate(entry.endedOn),
  }));

  return database.transaction(async (transaction) => {
    const [current] = await transaction
      .select({ createdAt: resume.createdAt })
      .from(resume)
      .where(eq(resume.id, input.resumeId))
      .limit(1);
    if (!current) throw new NotFoundError(`No resume ${input.resumeId}`);

    // Checked inside the transaction that activates: a slow run for an older
    // upload must not take the active slot back from a newer one.
    const [newer] = await transaction
      .select({ id: resume.id })
      .from(resume)
      .where(
        and(
          eq(resume.candidateProfileId, input.candidateProfileId),
          ne(resume.id, input.resumeId),
          eq(resume.parseStatus, ResumeParseStatus.Parsed),
          gt(resume.createdAt, current.createdAt),
        ),
      )
      .limit(1);
    if (newer) {
      throw new ResumeSupersededError(
        `Resume ${newer.id} parsed after ${input.resumeId}`,
      );
    }

    // Deleting this resume's own rows first is what makes the step replay-safe:
    // ids are freshly generated, so a retried insert would otherwise double them.
    await transaction
      .delete(resumeExperience)
      .where(eq(resumeExperience.resumeId, input.resumeId));
    await transaction
      .delete(resumeSkill)
      .where(eq(resumeSkill.resumeId, input.resumeId));
    await transaction
      .delete(resumeEducation)
      .where(eq(resumeEducation.resumeId, input.resumeId));

    if (experiences.length > 0) {
      await transaction.insert(resumeExperience).values(experiences);
    }
    if (skills.length > 0) {
      await transaction.insert(resumeSkill).values(skills);
    }
    if (education.length > 0) {
      await transaction.insert(resumeEducation).values(education);
    }

    // Deactivate before activating: a partial unique index allows only one
    // active resume per candidate, so the reverse order would conflict.
    await transaction
      .update(resume)
      .set({ isActive: false })
      .where(
        and(
          eq(resume.candidateProfileId, input.candidateProfileId),
          ne(resume.id, input.resumeId),
        ),
      );

    await transaction
      .update(resume)
      .set({
        isActive: true,
        parseStatus: ResumeParseStatus.Parsed,
        parseError: null,
        parsedAt: new Date(),
      })
      .where(eq(resume.id, input.resumeId));

    return {
      experienceCount: experiences.length,
      skillCount: skills.length,
      educationCount: education.length,
    };
  });
}
