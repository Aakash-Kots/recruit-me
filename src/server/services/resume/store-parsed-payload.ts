import { eq } from "drizzle-orm";
import type { ResumeExtractionMethod } from "@/lib/enums/resume";
import type { ParsedResume } from "@/lib/schemas";
import { db, type DbOrTransaction } from "@/server/db/client";
import { resume } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StoreParsedPayloadInput = {
  resumeId: string;
  parsed: ParsedResume;
  extractionMethod: ResumeExtractionMethod;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Held on the row so persisting is a separate retryable step: a connection reset
// while writing experiences then costs a transaction, not another paid call.
/** Persist the validated model output and which reader produced it. */
export async function storeParsedPayload(
  input: StoreParsedPayloadInput,
): Promise<void> {
  const database = input.database ?? db;

  await database
    .update(resume)
    .set({
      parsedPayload: input.parsed,
      extractionMethod: input.extractionMethod,
    })
    .where(eq(resume.id, input.resumeId));
}
