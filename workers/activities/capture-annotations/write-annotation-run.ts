import type { VerifiedPromptIntentLabel } from "@/lib/types/capture-annotations";
import { writeAnnotationRun } from "@/server/services/capture-annotations/write-annotation-run";
import { toInngestError } from "../session-record/to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WriteAnnotationRunActivityInput = {
  runId: string;
  labels: VerifiedPromptIntentLabel[];
  modelId: string | null;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Complete a labelling run and write its labels. */
export async function executeWriteAnnotationRunActivity(
  input: WriteAnnotationRunActivityInput,
): Promise<void> {
  try {
    await writeAnnotationRun(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
