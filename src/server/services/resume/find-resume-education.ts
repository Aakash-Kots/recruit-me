import { desc, eq } from "drizzle-orm";
import { db, type DbOrTransaction } from "@/server/db/client";
import { resumeEducation } from "@/server/db/schema";
import type { ResumeEducation } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindResumeEducationInput = {
  resumeId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Read a resume's education entries, most recently ended first. */
export async function findResumeEducation(
  input: FindResumeEducationInput,
): Promise<ResumeEducation[]> {
  const database = input.database ?? db;

  return database
    .select()
    .from(resumeEducation)
    .where(eq(resumeEducation.resumeId, input.resumeId))
    .orderBy(desc(resumeEducation.endedOn));
}
