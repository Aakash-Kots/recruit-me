import { asc, eq, inArray } from "drizzle-orm";
import { db, type DbOrTransaction } from "@/server/db/client";
import { resumeExperience } from "@/server/db/schema";
import type { ResumeExperience } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindResumeExperiencesInput = {
  resumeId: string;
  /** Omit to read every experience; pass ids to read one extraction batch. */
  experienceIds?: string[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Read a resume's experiences in display order, optionally narrowed to a batch. */
export async function findResumeExperiences(
  input: FindResumeExperiencesInput,
): Promise<ResumeExperience[]> {
  const database = input.database ?? db;

  if (input.experienceIds?.length === 0) return [];

  return database
    .select()
    .from(resumeExperience)
    .where(
      input.experienceIds
        ? inArray(resumeExperience.id, input.experienceIds)
        : eq(resumeExperience.resumeId, input.resumeId),
    )
    .orderBy(asc(resumeExperience.displayOrder));
}
