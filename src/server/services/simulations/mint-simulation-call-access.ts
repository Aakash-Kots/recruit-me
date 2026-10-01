import { and, eq, sql } from "drizzle-orm";
import { SIMULATION_CALL_TOKEN_TTL_SECONDS } from "@/lib/constants/simulations";
import { AssessmentKind, AssessmentStatus } from "@/lib/enums/assessments";
import {
  type SimulationAudioOutput,
  SimulationCallTokenPurpose,
  SimulationConversationEventKind,
  SimulationConversationPurpose,
  SimulationConversationStatus,
} from "@/lib/enums/simulations";
import {
  AssessmentKindMismatchError,
  AssessmentNotFoundError,
} from "@/lib/errors/assessments";
import {
  SimulationCallEndedError,
  SimulationCallNotLiveError,
  SimulationExerciseNotFoundError,
} from "@/lib/errors/simulations";
import { toAssessmentKindFields } from "@/lib/helpers/assessments/to-assessment-kind-fields";
import type { SimulationCallAccess } from "@/lib/types/simulations";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  simulationConversation,
  simulationConversationEvent,
} from "@/server/db/schema";
import { findAssessmentForCandidate } from "@/server/services/assessments/helpers";
import {
  signSimulationCallAccess,
  toSimulationConversationRuntimeColumns,
} from "@/server/services/simulations/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MintSimulationCallAccessInput = {
  userId: string;
  assessmentId: string;
  exerciseId: string;
  /** The pre-flight's headphones answer; null when the candidate skipped it. */
  audioOutput: SimulationAudioOutput | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Find-or-create under the per-exercise unique index, so a reload or a second
// tab redials the same conversation and the relay resumes it rather than
// starting over. The headphones answer is recorded once, by whoever creates it.
/** Open, or rejoin, the candidate's call for one exercise and mint its socket token. */
export async function mintSimulationCallAccess({
  userId,
  assessmentId,
  exerciseId,
  audioOutput,
  database = db,
}: MintSimulationCallAccessInput): Promise<SimulationCallAccess> {
  const found = await findAssessmentForCandidate({
    userId,
    assessmentId,
    database,
  });
  if (!found) throw new AssessmentNotFoundError();
  if (toAssessmentKindFields(found).kind !== AssessmentKind.Simulation) {
    throw new AssessmentKindMismatchError("This assessment has no call");
  }
  if (found.status !== AssessmentStatus.InProgress) {
    throw new SimulationCallNotLiveError();
  }
  const exercise = found.exercises?.find((entry) => entry.id === exerciseId);
  if (!exercise) throw new SimulationExerciseNotFoundError();

  const conversation = await database.transaction(async (transaction) => {
    const [created] = await transaction
      .insert(simulationConversation)
      .values({
        organizationId: found.organizationId,
        assessmentId,
        roleAssessmentId: found.roleAssessmentId,
        exerciseId,
        purpose: SimulationConversationPurpose.Assessment,
        audioOutput,
        createdByUserId: userId,
        ...toSimulationConversationRuntimeColumns(exercise),
      })
      .onConflictDoNothing({
        target: [
          simulationConversation.assessmentId,
          simulationConversation.exerciseId,
        ],
        where: sql`purpose = 'assessment'`,
      })
      .returning();
    if (created) {
      if (audioOutput !== null) {
        await transaction.insert(simulationConversationEvent).values({
          conversationId: created.id,
          kind: SimulationConversationEventKind.AudioOutputDeclared,
          atMs: 0,
          payload: { audioOutput },
        });
      }
      return created;
    }

    const [existing] = await transaction
      .select()
      .from(simulationConversation)
      .where(
        and(
          eq(simulationConversation.assessmentId, assessmentId),
          eq(simulationConversation.exerciseId, exerciseId),
          eq(
            simulationConversation.purpose,
            SimulationConversationPurpose.Assessment,
          ),
        ),
      )
      .limit(1);
    if (!existing) throw new SimulationExerciseNotFoundError();
    return existing;
  });
  if (conversation.status === SimulationConversationStatus.Ended) {
    throw new SimulationCallEndedError();
  }

  return signSimulationCallAccess({
    purpose: SimulationCallTokenPurpose.Assessment,
    conversationId: conversation.id,
    userId,
    ttlSeconds: SIMULATION_CALL_TOKEN_TTL_SECONDS,
  });
}
