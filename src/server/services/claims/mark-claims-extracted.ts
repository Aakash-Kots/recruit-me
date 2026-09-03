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
 * Record whether a resume's claims are complete. Reports false when the write
 * arrived too late to apply, which is the only signal the caller gets that a
 * superseded or already-finished resume was left alone.
 */
export async function markClaimsExtracted(
  input: MarkClaimsExtractedInput,
): Promise<boolean> {
  const database = input.database ?? db;

  if (input.extractError === undefined) {
    // Scoped like the failure path below: a re-parse may have superseded this
    // run, and marking a replaced resume complete speaks for its successor.
    const completed = await database
      .update(resume)
      .set({ claimsExtractedAt: new Date(), claimsExtractError: null })
      .where(and(eq(resume.id, input.resumeId), eq(resume.isActive, true)))
      .returning({ id: resume.id });

    return completed.length > 0;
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
