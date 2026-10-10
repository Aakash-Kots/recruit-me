import type {
  AnswerEvalIncidentsInput,
  AnsweredEvalIncidents,
} from "@/lib/types/eval-incidents";
import { answerEvalIncidents } from "@/server/services/eval-incidents/answer-eval-incidents";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Answer the text questions on a run's incidents and store the verified answers. */
export async function executeAnswerEvalIncidentsActivity(
  input: AnswerEvalIncidentsInput,
): Promise<AnsweredEvalIncidents> {
  try {
    return await answerEvalIncidents(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
