import { eq } from "drizzle-orm";
import { NotFoundError } from "@/lib/errors/common";
import { ResumeSupersededError } from "@/lib/errors/resume";
import type { ClaimExtractionGeneration } from "@/lib/types/claims";
import { db, type DbOrTransaction } from "@/server/db/client";
import { resume } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BeginClaimExtractionInput = {
  resumeId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Open an extraction pass, refusing one whose resume is already superseded.
 * The check is here rather than at the sweep so a dead resume costs no completions.
 */
export async function beginClaimExtraction(
  input: BeginClaimExtractionInput,
): Promise<ClaimExtractionGeneration> {
  const database = input.database ?? db;

  const [current] = await database
    .select({ isActive: resume.isActive })
    .from(resume)
    .where(eq(resume.id, input.resumeId))
    .limit(1);
  if (!current) throw new NotFoundError(`No resume ${input.resumeId}`);
  if (!current.isActive) {
    throw new ResumeSupersededError(
      `Resume ${input.resumeId} is no longer the candidate's active resume`,
    );
  }

  return { extractionRunId: crypto.randomUUID() };
}
