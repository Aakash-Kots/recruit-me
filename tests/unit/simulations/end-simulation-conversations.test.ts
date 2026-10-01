import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, test, vi } from "vitest";
import {
  SimulationCallEndReason,
  SimulationConversationStatus,
} from "@/lib/enums/simulations";
import { endSimulationConversations } from "@/server/services/simulations/end-simulation-conversations";
import {
  createRecordingDatabase,
  RecordedOperation,
  toWhereParams,
} from "../_recording-database";

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_simulation";
const ENDED_AT = new Date("2026-10-01T09:20:00.000Z");
const dialect = new PgDialect();

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

async function endWith(reason: SimulationCallEndReason) {
  const recording = createRecordingDatabase(() => []);
  await endSimulationConversations({
    assessmentId: ASSESSMENT_ID,
    reason,
    endedAt: ENDED_AT,
    database: recording.database,
  });
  return recording.queries();
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("endSimulationConversations", () => {
  test.each([
    SimulationCallEndReason.TimeExpired,
    SimulationCallEndReason.ConnectionLost,
    SimulationCallEndReason.Cancelled,
  ])(
    "marks the assessment's live calls ended with reason %s",
    async (reason) => {
      const queries = await endWith(reason);

      expect(queries).toHaveLength(1);
      const [update] = queries;
      expect(update?.operation).toBe(RecordedOperation.Update);
      expect(update?.table).toBe("simulation_conversation");
      expect(update?.set).toEqual({
        status: SimulationConversationStatus.Ended,
        endReason: reason,
        endedAt: ENDED_AT,
      });
    },
  );

  test("touches only live calls of this assessment, so a pending call is left alone", async () => {
    const [update] = await endWith(SimulationCallEndReason.TimeExpired);
    if (!update?.where) throw new Error("Expected a scoped update");

    expect(toWhereParams(update)).toEqual([
      ASSESSMENT_ID,
      SimulationConversationStatus.Live,
    ]);
    expect(toWhereParams(update)).not.toContain(
      SimulationConversationStatus.Pending,
    );
    expect(dialect.sqlToQuery(update.where).sql).toBe(
      '("simulation_conversation"."assessment_id" = $1 and "simulation_conversation"."status" = $2)',
    );
  });
});
