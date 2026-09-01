import { eq } from "drizzle-orm";
import { db, type DbOrTransaction } from "@/server/db/client";
import { resumeSkill } from "@/server/db/schema";
import type { ResumeSkill } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindResumeSkillsInput = {
  resumeId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Read the skills a resume listed, already collapsed to distinct spellings. */
export async function findResumeSkills(
  input: FindResumeSkillsInput,
): Promise<ResumeSkill[]> {
  const database = input.database ?? db;

  return database
    .select()
    .from(resumeSkill)
    .where(eq(resumeSkill.resumeId, input.resumeId));
}
