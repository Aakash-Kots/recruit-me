import { and, eq } from "drizzle-orm";
import { WORKBENCH_PROMPT_SCORE_RATIONALE_MAX_CHARS } from "@/lib/constants/workbench";
import { LlmCallStage, ReasoningEffort } from "@/lib/enums/ai";
import { PromptScoreStatus } from "@/lib/enums/workbench";
import { buildPromptScoreMessages } from "@/lib/helpers/workbench/build-prompt-score-messages";
import {
  workbenchPromptScoreBatchSchema,
  type WorkbenchPromptScore,
} from "@/lib/schemas";
import type {
  ScorableWorkbenchPrompt,
  ScoredWorkbenchPrompt,
  WorkbenchPromptScoreBatchResult,
} from "@/lib/types/workbench";
import { resolveWorkbenchScoreRouting } from "@/server/ai/resolve-workbench-score-routing";
import { createStructuredCompletion } from "@/server/ai/structured-completion";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentPrompt } from "@/server/db/schema";
import { loadPromptScoreSessionContext } from "@/server/services/workbench/load-prompt-score-session-context";
import { sendWorkbenchMetricsRollup } from "@/server/services/workbench/send-metrics-rollup";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ScoreWorkbenchSessionPromptsInput = {
  assessmentId: string;
  agentSessionId: string;
  database?: DbOrTransaction;
};

type MatchScoresToPromptsInput = {
  prompts: readonly ScorableWorkbenchPrompt[];
  scores: readonly WorkbenchPromptScore[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NO_PENDING_RESULT: WorkbenchPromptScoreBatchResult = {
  scoredCount: 0,
  failedCount: 0,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The model is told never to invent or repeat a number, but its word is not a
// constraint: an out-of-range number is dropped and a duplicate keeps the first.
/** Pair each returned score with the prompt whose number it cites. */
function matchScoresToPrompts({
  prompts,
  scores,
}: MatchScoresToPromptsInput): ScoredWorkbenchPrompt[] {
  const seenNumbers = new Set<number>();
  return scores.flatMap((score) => {
    const prompt = prompts[score.promptNumber - 1];
    if (prompt === undefined || seenNumbers.has(score.promptNumber)) return [];
    seenNumbers.add(score.promptNumber);
    return [
      {
        promptId: prompt.promptId,
        qualityScore: score.overall,
        qualityDimensions: {
          specificity: score.specificity,
          context: score.context,
          decomposition: score.decomposition,
          verification: score.verification,
        },
        qualityRationale: score.rationale.slice(
          0,
          WORKBENCH_PROMPT_SCORE_RATIONALE_MAX_CHARS,
        ),
      },
    ];
  });
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One judge call for the whole session, then one transaction: every matched
// prompt is scored and whatever is still pending afterwards — unpaired to the
// transcript, or skipped by the model — is swept to failed, so a run never
// leaves a row the timeline would keep calling "not yet scored".
/** Score every pending prompt in one agent session with a single judge call. */
export async function scoreWorkbenchSessionPrompts({
  assessmentId,
  agentSessionId,
  database = db,
}: ScoreWorkbenchSessionPromptsInput): Promise<WorkbenchPromptScoreBatchResult> {
  const context = await loadPromptScoreSessionContext({
    assessmentId,
    agentSessionId,
    database,
  });
  if (context === null) return NO_PENDING_RESULT;

  const routing = resolveWorkbenchScoreRouting();
  const completion = await createStructuredCompletion({
    provider: routing.provider,
    model: routing.model,
    messages: buildPromptScoreMessages(context),
    schema: workbenchPromptScoreBatchSchema,
    schemaName: "workbench_prompt_score_batch",
    stage: LlmCallStage.WorkbenchPromptScore,
    reasoningEffort: ReasoningEffort.Low,
  });
  const scored = matchScoresToPrompts({
    prompts: context.prompts,
    scores: completion.data.scores,
  });
  const scoredAt = new Date();

  const result = await database.transaction(async (tx) => {
    const scoredRows = await Promise.all(
      scored.map((entry) =>
        tx
          .update(assessmentPrompt)
          .set({
            scoreStatus: PromptScoreStatus.Scored,
            qualityScore: entry.qualityScore,
            qualityDimensions: entry.qualityDimensions,
            qualityRationale: entry.qualityRationale,
            scoringModelId: completion.servingModel,
            scoredAt,
          })
          .where(
            and(
              eq(assessmentPrompt.id, entry.promptId),
              eq(assessmentPrompt.scoreStatus, PromptScoreStatus.Pending),
            ),
          )
          .returning({ id: assessmentPrompt.id }),
      ),
    );
    const failedRows = await tx
      .update(assessmentPrompt)
      .set({ scoreStatus: PromptScoreStatus.Failed })
      .where(
        and(
          eq(assessmentPrompt.agentSessionId, agentSessionId),
          eq(assessmentPrompt.scoreStatus, PromptScoreStatus.Pending),
        ),
      )
      .returning({ id: assessmentPrompt.id });

    return {
      scoredCount: scoredRows.flat().length,
      failedCount: failedRows.length,
    };
  });

  if (result.scoredCount > 0) {
    await sendWorkbenchMetricsRollup({ assessmentId, receivedAt: scoredAt });
  }
  return result;
}
