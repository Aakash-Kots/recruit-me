import type {
  ScoreSteeringRunInput,
  ScoredSteeringRun,
} from "@/lib/types/eval-incidents";
import { scoreSteeringRun } from "@/server/services/eval-incidents/score-steering-run";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Level a run's incidents, or say why none could be levelled. */
export async function executeScoreSteeringRunActivity(
  input: ScoreSteeringRunInput,
): Promise<ScoredSteeringRun> {
  try {
    return await scoreSteeringRun(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
