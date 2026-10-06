import type { CaptureAnnotationRunAnswers } from "@/lib/types/capture-annotations";
import { writeAnnotationRun } from "@/server/services/capture-annotations/write-annotation-run";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WriteAnnotationRunActivityInput = CaptureAnnotationRunAnswers & {
  runId: string;
  modelId: string | null;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Complete a labelling run and write its rows. */
export async function executeWriteAnnotationRunActivity(
  input: WriteAnnotationRunActivityInput,
): Promise<void> {
  try {
    await writeAnnotationRun(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
