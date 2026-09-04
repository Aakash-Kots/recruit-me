import { asc, eq } from "drizzle-orm";
import { db, type DbOrTransaction } from "@/server/db/client";
import { resumeProject } from "@/server/db/schema";
import type { ResumeProject } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindResumeProjectsInput = {
  resumeId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Read a resume's projects in the order the document listed them. */
export async function findResumeProjects(
  input: FindResumeProjectsInput,
): Promise<ResumeProject[]> {
  const database = input.database ?? db;

  return database
    .select()
    .from(resumeProject)
    .where(eq(resumeProject.resumeId, input.resumeId))
    .orderBy(asc(resumeProject.displayOrder));
}
