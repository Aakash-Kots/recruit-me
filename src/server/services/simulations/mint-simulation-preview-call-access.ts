import { subDays } from "date-fns";
import { and, count, eq, gte } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import {
  SIMULATION_CALL_TOKEN_TTL_SECONDS,
  SIMULATION_PREVIEW_CALLS_PER_ORG_PER_DAY,
  SIMULATION_PREVIEW_EXERCISE_ID,
} from "@/lib/constants/simulations";
import { AssessmentKind } from "@/lib/enums/assessments";
import {
  SimulationCallTokenPurpose,
  SimulationConversationPurpose,
} from "@/lib/enums/simulations";
import { AssessmentKindMismatchError } from "@/lib/errors/assessments";
import { RoleAssessmentNotFoundError } from "@/lib/errors/roles";
import {
  SimulationPreviewCapReachedError,
  SimulationProviderUnavailableError,
} from "@/lib/errors/simulations";
import { hashSimulationExercise } from "@/lib/helpers/simulations/hash-simulation-exercise";
import type { VoiceCallExercise } from "@/lib/schemas";
import type { SimulationCallAccess } from "@/lib/types/simulations";
import { db, type DbOrTransaction } from "@/server/db/client";
import { roleAssessment, simulationConversation } from "@/server/db/schema";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import { lockRoleAssessmentForOrganization } from "@/server/services/roles/helpers";
import {
  signSimulationCallAccess,
  toSimulationConversationRuntimeColumns,
} from "@/server/services/simulations/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MintSimulationPreviewCallAccessInput = {
  organizationId: string;
  userId: string;
  roleAssessmentId: string;
  /** The scenario as it stands in the editor, saved or not. */
  exercise: VoiceCallExercise;
  now: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The daily cap is counted from the conversation rows themselves under the role
// assessment's lock, so it needs no limiter; a race between two role assessments
// can overshoot it by one, which a soft spend guard tolerates. Stamping the hash
// here, not when the call ends, marks the readiness item as soon as one is dialled.
/** Open a manager's Test call against a draft scenario and mint its socket token. */
export async function mintSimulationPreviewCallAccess({
  organizationId,
  userId,
  roleAssessmentId,
  exercise,
  now,
  database = db,
}: MintSimulationPreviewCallAccessInput): Promise<SimulationCallAccess> {
  await assertOrganizationRole({
    organizationId,
    userId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });
  const exercisesHash = await hashSimulationExercise(exercise);

  const conversationId = await database.transaction(async (transaction) => {
    const locked = await lockRoleAssessmentForOrganization({
      organizationId,
      roleAssessmentId,
      database: transaction,
    });
    if (!locked) throw new RoleAssessmentNotFoundError();
    if (locked.kind !== AssessmentKind.Simulation) {
      throw new AssessmentKindMismatchError(
        "Only a job simulation has a Test call",
      );
    }

    const [usage] = await transaction
      .select({ calls: count() })
      .from(simulationConversation)
      .where(
        and(
          eq(simulationConversation.organizationId, organizationId),
          eq(
            simulationConversation.purpose,
            SimulationConversationPurpose.Preview,
          ),
          gte(simulationConversation.createdAt, subDays(now, 1)),
        ),
      );
    if ((usage?.calls ?? 0) >= SIMULATION_PREVIEW_CALLS_PER_ORG_PER_DAY) {
      throw new SimulationPreviewCapReachedError(
        `Your workspace has used its ${SIMULATION_PREVIEW_CALLS_PER_ORG_PER_DAY} Test calls for today. Try again tomorrow.`,
      );
    }

    const [created] = await transaction
      .insert(simulationConversation)
      .values({
        organizationId,
        assessmentId: null,
        roleAssessmentId,
        exerciseId: SIMULATION_PREVIEW_EXERCISE_ID,
        purpose: SimulationConversationPurpose.Preview,
        createdByUserId: userId,
        ...toSimulationConversationRuntimeColumns(exercise),
      })
      .returning({ id: simulationConversation.id });
    if (!created) throw new SimulationProviderUnavailableError();

    await transaction
      .update(roleAssessment)
      // A Test call is not an edit, so the row keeps its last-edited time.
      .set({
        exercisesLastTestedHash: exercisesHash,
        updatedAt: locked.updatedAt,
      })
      .where(eq(roleAssessment.id, roleAssessmentId));
    return created.id;
  });

  return signSimulationCallAccess({
    purpose: SimulationCallTokenPurpose.Preview,
    conversationId,
    userId,
    ttlSeconds: SIMULATION_CALL_TOKEN_TTL_SECONDS,
  });
}
