import { eq } from "drizzle-orm";
import type { ResumeTextDiagnostics } from "@/lib/types/resume";
import { db, type DbOrTransaction } from "@/server/db/client";
import { resume } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StoreExtractedTextInput = {
  resumeId: string;
  extractedText: string;
  diagnostics: ResumeTextDiagnostics;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// On the row rather than passed between steps: Inngest caps the sum of a run's
// step outputs, and re-reading a column beats checkpointing text on every replay.
/** Persist a resume's text layer and the scores that judged it. */
export async function storeExtractedText(
  input: StoreExtractedTextInput,
): Promise<void> {
  const database = input.database ?? db;

  await database
    .update(resume)
    .set({
      extractedText: input.extractedText,
      extractionDiagnostics: input.diagnostics,
    })
    .where(eq(resume.id, input.resumeId));
}
