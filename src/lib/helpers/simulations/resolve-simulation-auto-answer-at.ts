import { subSeconds } from "date-fns";
import { SIMULATION_AUTO_ANSWER_BUFFER_SECONDS } from "@/lib/constants/simulations";
import type { ResolveSimulationAutoAnswerAtInput } from "@/lib/types/simulations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Late enough that the candidate reads first, early enough that the call still
// gets its whole cap before the clock runs out.
/** When an unanswered call connects on its own. */
export function resolveSimulationAutoAnswerAt({
  dueAt,
  maxCallMinutes,
}: ResolveSimulationAutoAnswerAtInput): Date {
  return subSeconds(
    dueAt,
    maxCallMinutes * 60 + SIMULATION_AUTO_ANSWER_BUFFER_SECONDS,
  );
}
