import { STEERING_TEXT_CALL_RESERVE_NANO_USD } from "@/lib/constants/assessment-evals";
import { MODEL_ASSESSMENT_EVAL } from "@/lib/constants/models";
import { LlmCallStage, ReasoningEffort } from "@/lib/enums/ai";
import {
  buildIncidentAnswerMessages,
  hasAskedIncidents,
  verifyIncidentAnswers,
} from "@/lib/helpers/eval-incidents/incident-answer-call";
import { incidentTextAnswersSchema } from "@/lib/schemas";
import type {
  AnswerEvalIncidentsInput,
  AnsweredEvalIncidents,
} from "@/lib/types/eval-incidents";
import { createStructuredCompletion } from "@/server/ai/structured-completion";
import { db, type DbOrTransaction } from "@/server/db/client";
import { addEvalRunCost } from "@/server/services/assessment-evals/add-eval-run-cost";
import { loadAssessmentBrief } from "@/server/services/assessment-evals/helpers";
import { readEvalRunBudget } from "@/server/services/assessment-evals/read-eval-run-budget";
import { listEvalIncidents } from "@/server/services/eval-incidents/list-eval-incidents";
import { setIncidentAnswers } from "@/server/services/eval-incidents/set-incident-answers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AnswerEvalIncidentsServiceInput = AnswerEvalIncidentsInput & {
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Verified here, while the brief and evidence are loaded, so only counts cross
// into step history. A capped run still writes every question unclear.
/** Answer the text questions on a run's incidents in one call, billing every attempt to the run. */
export async function answerEvalIncidents({
  runId,
  attempt,
  assessmentId,
  database = db,
}: AnswerEvalIncidentsServiceInput): Promise<AnsweredEvalIncidents> {
  const incidents = await listEvalIncidents({ runId, attempt, database });
  if (!hasAskedIncidents(incidents)) {
    return {
      failedQuoteCount: 0,
      isCostCapReached: false,
      modelId: null,
      providerSlug: null,
    };
  }

  const [brief, { remainingNanoUsd }] = await Promise.all([
    loadAssessmentBrief({ assessmentId, database }),
    readEvalRunBudget({ runId, attempt, database }),
  ]);
  if (remainingNanoUsd < STEERING_TEXT_CALL_RESERVE_NANO_USD) {
    const { writes } = verifyIncidentAnswers({
      answers: null,
      incidents,
      brief,
    });
    await setIncidentAnswers({ runId, attempt, writes, database });
    return {
      failedQuoteCount: 0,
      isCostCapReached: true,
      modelId: null,
      providerSlug: null,
    };
  }

  const completion = await createStructuredCompletion({
    model: MODEL_ASSESSMENT_EVAL,
    schema: incidentTextAnswersSchema,
    schemaName: "incident_text_answers",
    stage: LlmCallStage.AssessmentEval,
    reasoningEffort: ReasoningEffort.Medium,
    messages: buildIncidentAnswerMessages({ brief, incidents }),
    onAttemptUsage: ({ usage, servingModel, servingProvider }) =>
      addEvalRunCost({
        runId,
        attempt,
        costNanoUsd: usage.costNanoUsd,
        modelId: servingModel,
        providerSlug: servingProvider,
        database,
      }),
  });
  const { writes, failedQuoteCount } = verifyIncidentAnswers({
    answers: completion.data,
    incidents,
    brief,
  });
  await setIncidentAnswers({ runId, attempt, writes, database });
  return {
    failedQuoteCount,
    isCostCapReached: false,
    modelId: completion.servingModel,
    providerSlug: completion.servingProvider,
  };
}
