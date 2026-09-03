import { and, eq } from "drizzle-orm";
import { db, type DbOrTransaction } from "@/server/db/client";
import { candidateProfile, resume } from "@/server/db/schema";
import type {
  ResumeEducation,
  ResumeExperience,
  ResumeSkill,
} from "@/server/db/types";
import { findResumeEducation } from "@/server/services/resume/find-resume-education";
import { findResumeExperiences } from "@/server/services/resume/find-resume-experiences";
import { findResumeSkills } from "@/server/services/resume/find-resume-skills";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindProfileResumeSectionsInput = {
  userId: string;
  database?: DbOrTransaction;
};

/** The structured content of a candidate's active resume, grouped for the profile. */
export type ProfileResumeSections = {
  experiences: ResumeExperience[];
  skills: ResumeSkill[];
  education: ResumeEducation[];
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The active resume, not the newest: a fresh upload mid-parse is not active yet,
// so the profile keeps rendering the last good resume rather than blanking.
/** Read the experiences, skills, and education of a candidate's active resume. */
export async function findProfileResumeSections(
  input: FindProfileResumeSectionsInput,
): Promise<ProfileResumeSections> {
  const database = input.database ?? db;

  const [active] = await database
    .select({ id: resume.id })
    .from(resume)
    .innerJoin(
      candidateProfile,
      eq(candidateProfile.id, resume.candidateProfileId),
    )
    .where(
      and(
        eq(candidateProfile.userId, input.userId),
        eq(resume.isActive, true),
      ),
    )
    .limit(1);

  if (!active) return { experiences: [], skills: [], education: [] };

  const [experiences, skills, education] = await Promise.all([
    findResumeExperiences({ resumeId: active.id, database }),
    findResumeSkills({ resumeId: active.id, database }),
    findResumeEducation({ resumeId: active.id, database }),
  ]);

  return { experiences, skills, education };
}
