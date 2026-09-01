import { eq } from "drizzle-orm";
import { NotFoundError } from "@/lib/errors/common";
import { db, type DbOrTransaction } from "@/server/db/client";
import { resume } from "@/server/db/schema";
import type { Resume } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindResumeForParseInput = {
  resumeId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// No ownership check: the parse workflow runs on an event this codebase emits
// only after confirmResumeUpload has already proved ownership.
/** Read a resume row for the parse pipeline. */
export async function findResumeForParse(
  input: FindResumeForParseInput,
): Promise<Resume> {
  const database = input.database ?? db;

  const [found] = await database
    .select()
    .from(resume)
    .where(eq(resume.id, input.resumeId))
    .limit(1);

  if (!found) throw new NotFoundError(`No resume ${input.resumeId}`);
  return found;
}
