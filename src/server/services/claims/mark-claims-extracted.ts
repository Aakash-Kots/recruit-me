import { and, eq, isNull } from "drizzle-orm";
import { db, type DbOrTransaction } from "@/server/db/client";
import { resume } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MarkClaimsExtractedInput = {
  resumeId: string;
  /** Present when recording a failure rather than a completed extraction. */
  extractError?: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Record whether a resume's claims are complete. Reports false when a failure
 * arrived too late to apply, which is the only signal the caller gets that a
 * completed extraction was left alone.
 */
export async function markClaimsExtracted(
  input: MarkClaimsExtractedInput,
): Promise<boolean> {
  const database = input.database ?? db;

  if (input.extractError === undefined) {
    await database
      .update(resume)
      .set({ claimsExtractedAt: new Date(), claimsExtractError: null })
      .where(eq(resume.id, input.resumeId));
    return true;
  }

  // The failure handler is a separate function with its own retries, so a late
  // failure could otherwise mark a resume whose claims did finish as broken.
  const updated = await database
    .update(resume)
    .set({ claimsExtractError: input.extractError })
    .where(
      and(eq(resume.id, input.resumeId), isNull(resume.claimsExtractedAt)),
    )
    .returning({ id: resume.id });

  return updated.length > 0;
}
