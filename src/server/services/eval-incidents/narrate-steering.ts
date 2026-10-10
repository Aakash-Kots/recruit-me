import { STEERING_TEXT_CALL_RESERVE_NANO_USD } from "@/lib/constants/assessment-evals";
import { MODEL_ASSESSMENT_EVAL } from "@/lib/constants/models";
import { LlmCallStage, ReasoningEffort } from "@/lib/enums/ai";
import { SessionRecordNotFoundError } from "@/lib/errors/session-record";
import {
  buildSteeringNarrativeMessages,
  toFallbackSteeringNarrative,
  verifySteeringNarrative,
} from "@/lib/helpers/eval-incidents/steering-narrative-call";
import { toEvalIncidentView } from "@/lib/helpers/eval-incidents/steering-scoring";
import { steeringNarrativeSchema } from "@/lib/schemas";
import type {
  NarratedSteering,
  NarrateSteeringInput,
} from "@/lib/types/eval-incidents";
import { createStructuredCompletion } from "@/server/ai/structured-completion";
import { db, type DbOrTransaction } from "@/server/db/client";
import { addEvalRunCost } from "@/server/services/assessment-evals/add-eval-run-cost";
import { readEvalRunBudget } from "@/server/services/assessment-evals/read-eval-run-budget";
import { loadSteeringAttemptTiming } from "@/server/services/eval-incidents/helpers";
import { listEvalIncidents } from "@/server/services/eval-incidents/list-eval-incidents";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type NarrateSteeringServiceInput = NarrateSteeringInput & {
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The levels are fixed before this runs, so a capped run still completes, on
// the fixed narrative with each rationale its rate in words.
/** Write the prose around a run's levels, every citation checked against its incidents. */
export async function narrateSteering({
  runId,
  attempt,
  sessionRecordId,
  levels,
  database = db,
}: NarrateSteeringServiceInput): Promise<NarratedSteering> {
  const { remainingNanoUsd } = await readEvalRunBudget({
    runId,
    attempt,
    database,
  });
  if (remainingNanoUsd < STEERING_TEXT_CALL_RESERVE_NANO_USD) {
    return {
      ...toFallbackSteeringNarrative(levels),
      modelId: null,
      providerSlug: null,
      isCostCapReached: true,
    };
  }

  const [incidents, timing] = await Promise.all([
    listEvalIncidents({ runId, attempt, database }),
    loadSteeringAttemptTiming({ sessionRecordId, database }),
  ]);
  if (timing === null) throw new SessionRecordNotFoundError();

  const completion = await createStructuredCompletion({
    model: MODEL_ASSESSMENT_EVAL,
    schema: steeringNarrativeSchema,
    schemaName: "steering_narrative",
    stage: LlmCallStage.AssessmentEval,
    reasoningEffort: ReasoningEffort.Medium,
    messages: buildSteeringNarrativeMessages({
      levels,
      incidents: incidents.map((incident) =>
        toEvalIncidentView(incident, timing),
      ),
    }),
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
  return {
    ...verifySteeringNarrative({
      narrative: completion.data,
      levels,
      incidents,
    }),
    modelId: completion.servingModel,
    providerSlug: completion.servingProvider,
    isCostCapReached: false,
  };
}
