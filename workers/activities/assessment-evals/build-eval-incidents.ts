import type {
  BuildEvalIncidentsInput,
  BuiltEvalIncidents,
} from "@/lib/types/eval-incidents";
import { buildEvalIncidents } from "@/server/services/eval-incidents/build-eval-incidents";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// Returns counts only: the incidents stay in Postgres, never in step history.
/** Find and store a Steering attempt's incidents from its pinned record. */
export async function executeBuildEvalIncidentsActivity(
  input: BuildEvalIncidentsInput,
): Promise<BuiltEvalIncidents> {
  try {
    return await buildEvalIncidents(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
