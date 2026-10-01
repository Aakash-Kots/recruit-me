import { and, eq } from "drizzle-orm";
import {
  type SimulationCallEndReason,
  SimulationConversationStatus,
} from "@/lib/enums/simulations";
import type { DbOrTransaction } from "@/server/db/client";
import { simulationConversation } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EndSimulationConversationsInput = {
  assessmentId: string;
  reason: SimulationCallEndReason;
  endedAt: Date;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The relay polls its own row, so ending it here is how a deadline or a cancel
// reaches a call in progress. A pending call never went live, so it is left as
// it is and never counts against the candidate.
/** Mark every live call of an assessment ended, inside the caller's transaction. */
export async function endSimulationConversations({
  assessmentId,
  reason,
  endedAt,
  database,
}: EndSimulationConversationsInput): Promise<void> {
  await database
    .update(simulationConversation)
    .set({
      status: SimulationConversationStatus.Ended,
      endReason: reason,
      endedAt,
    })
    .where(
      and(
        eq(simulationConversation.assessmentId, assessmentId),
        eq(simulationConversation.status, SimulationConversationStatus.Live),
      ),
    );
}
