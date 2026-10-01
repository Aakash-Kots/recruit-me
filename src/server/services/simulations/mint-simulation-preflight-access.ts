import { SIMULATION_PREFLIGHT_TOKEN_TTL_SECONDS } from "@/lib/constants/simulations";
import { AssessmentKind } from "@/lib/enums/assessments";
import { SimulationCallTokenPurpose } from "@/lib/enums/simulations";
import {
  AssessmentKindMismatchError,
  AssessmentNotFoundError,
} from "@/lib/errors/assessments";
import { toAssessmentKindFields } from "@/lib/helpers/assessments/to-assessment-kind-fields";
import type { SimulationCallAccess } from "@/lib/types/simulations";
import { db, type DbOrTransaction } from "@/server/db/client";
import { findAssessmentForCandidate } from "@/server/services/assessments/helpers";
import { signSimulationCallAccess } from "@/server/services/simulations/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MintSimulationPreflightAccessInput = {
  userId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A probe names no conversation: the relay answers it and closes, so passing it
// proves only that the candidate's network lets the call's socket through.
/** Mint a probe token for a candidate's pre-flight check of the call relay. */
export async function mintSimulationPreflightAccess({
  userId,
  assessmentId,
  database = db,
}: MintSimulationPreflightAccessInput): Promise<SimulationCallAccess> {
  const found = await findAssessmentForCandidate({
    userId,
    assessmentId,
    database,
  });
  if (!found) throw new AssessmentNotFoundError();
  if (toAssessmentKindFields(found).kind !== AssessmentKind.Simulation) {
    throw new AssessmentKindMismatchError("This assessment has no call");
  }

  return signSimulationCallAccess({
    purpose: SimulationCallTokenPurpose.Probe,
    conversationId: null,
    userId,
    ttlSeconds: SIMULATION_PREFLIGHT_TOKEN_TTL_SECONDS,
  });
}
