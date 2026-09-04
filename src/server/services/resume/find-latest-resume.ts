import { desc, eq, sql } from "drizzle-orm";
import { ResumeExtractionMethod, ResumeParseStatus } from "@/lib/enums/resume";
import type { ResumeSummary } from "@/lib/types/resume";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  candidateProfile,
  resume,
  resumeEducation,
  resumeExperience,
  resumeSkill,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindLatestResumeInput = {
  userId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The newest upload rather than the active one: a parse still running or just
// failed is what the candidate needs told about, and is active in neither case.
/** Read the candidate's most recent resume and what parsing it produced. */
export async function findLatestResume(
  input: FindLatestResumeInput,
): Promise<ResumeSummary | null> {
  const database = input.database ?? db;

  const [latest] = await database
    .select({
      id: resume.id,
      originalFilename: resume.originalFilename,
      parseStatus: resume.parseStatus,
      parseError: resume.parseError,
      extractionMethod: resume.extractionMethod,
      isActive: resume.isActive,
      createdAt: resume.createdAt,
      claimsExtractedAt: resume.claimsExtractedAt,
      experienceCount: sql<number>`(
        select count(*)::int from ${resumeExperience}
        where ${resumeExperience.resumeId} = ${resume.id}
      )`,
      skillCount: sql<number>`(
        select count(*)::int from ${resumeSkill}
        where ${resumeSkill.resumeId} = ${resume.id}
      )`,
      educationCount: sql<number>`(
        select count(*)::int from ${resumeEducation}
        where ${resumeEducation.resumeId} = ${resume.id}
      )`,
    })
    .from(resume)
    .innerJoin(
      candidateProfile,
      eq(candidateProfile.id, resume.candidateProfileId),
    )
    .where(eq(candidateProfile.userId, input.userId))
    .orderBy(desc(resume.createdAt))
    .limit(1);

  if (!latest) return null;

  return {
    ...latest,
    // Narrowed by lookup rather than cast, so a pgEnum that gains a value here
    // surfaces as a miss instead of a string masquerading as the TS enum.
    parseStatus:
      Object.values(ResumeParseStatus).find(
        (status) => status === latest.parseStatus,
      ) ?? ResumeParseStatus.Pending,
    extractionMethod:
      Object.values(ResumeExtractionMethod).find(
        (method) => method === latest.extractionMethod,
      ) ?? null,
  };
}
