import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  AssessmentCollectionReason,
  AssessmentFormat,
  AssessmentKind,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import {
  SimulationCallEndReason,
  SimulationConversationStatus,
} from "@/lib/enums/simulations";
import { collectAssessment } from "@/server/services/assessments/collect-assessment";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
  toWhereParams,
} from "../_recording-database";

const { findAssessmentByIdMock, inngestSendMock } = vi.hoisted(() => ({
  findAssessmentByIdMock: vi.fn(),
  inngestSendMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/assessments/helpers", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/server/services/assessments/helpers")
  >()),
  findAssessmentById: findAssessmentByIdMock,
}));
vi.mock("@/server/github/app-auth", () => ({
  createInstallationOctokit: vi.fn(),
}));
vi.mock("@/server/services/assessment-follow-ups/open-follow-up", () => ({
  openFollowUp: vi.fn(),
}));
vi.mock("@/server/services/assessment-follow-ups/helpers", () => ({
  findFollowUpByAssessmentId: vi.fn(),
}));
vi.mock("@/server/inngest", () => ({ inngest: { send: inngestSendMock } }));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CollectInput = {
  status: AssessmentStatus;
  reason: AssessmentCollectionReason;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_simulation";
const NOW = new Date("2026-10-01T09:20:00.000Z");
const EARLIER_SUBMITTED_AT = new Date("2026-10-01T09:15:00.000Z");

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The guarded move lands only on an in-progress row; a lost race re-reads the winner.
function collect({ status, reason }: CollectInput) {
  findAssessmentByIdMock.mockResolvedValue({
    status,
    kind: AssessmentKind.Simulation,
    environment: null,
    format: AssessmentFormat.Timed,
    screenRecordingRequired: true,
    submittedAt:
      status === AssessmentStatus.InProgress ? null : EARLIER_SUBMITTED_AT,
    submissionHeadSha: null,
    collectionReason:
      status === AssessmentStatus.InProgress
        ? null
        : AssessmentCollectionReason.Submitted,
  });
  const recording = createRecordingDatabase((query: RecordedQuery) => {
    if (query.operation === RecordedOperation.Update) {
      return status === AssessmentStatus.InProgress
        ? [{ id: ASSESSMENT_ID }]
        : [];
    }
    if (query.operation === RecordedOperation.Select)
      return [{ id: ASSESSMENT_ID }];
    return [];
  });
  const result = collectAssessment({
    assessmentId: ASSESSMENT_ID,
    reason,
    database: recording.database,
  });
  return { result, queries: recording.queries };
}

function conversationUpdates(queries: readonly RecordedQuery[]) {
  return queries.filter(
    (query) =>
      query.operation === RecordedOperation.Update &&
      query.table === "simulation_conversation",
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("collectAssessment ends a simulation's live calls", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    findAssessmentByIdMock.mockReset();
    inngestSendMock.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test.each([
    [
      "the deadline job",
      AssessmentCollectionReason.TimeExpired,
      SimulationCallEndReason.TimeExpired,
    ],
    [
      "the candidate's submit",
      AssessmentCollectionReason.Submitted,
      SimulationCallEndReason.ConnectionLost,
    ],
  ])(
    "collected by %s, live calls end as %s",
    async (_who, collectionReason, endReason) => {
      const { result, queries } = collect({
        status: AssessmentStatus.InProgress,
        reason: collectionReason,
      });

      await result;
      const updates = conversationUpdates(queries());
      expect(updates).toHaveLength(1);
      const [update] = updates;
      expect(update?.set).toEqual({
        status: SimulationConversationStatus.Ended,
        endReason,
        endedAt: NOW,
      });
      expect(update && toWhereParams(update)).toEqual([
        ASSESSMENT_ID,
        SimulationConversationStatus.Live,
      ]);
    },
  );

  test("the calls end after the guarded move lands, never before", async () => {
    const { result, queries } = collect({
      status: AssessmentStatus.InProgress,
      reason: AssessmentCollectionReason.TimeExpired,
    });

    await result;
    expect(queries().map((query) => query.table)).toEqual([
      "assessment",
      "capture_scope",
      "simulation_conversation",
    ]);
  });

  test("a collect that lost the race leaves the calls to the winner", async () => {
    const { result, queries } = collect({
      status: AssessmentStatus.Submitted,
      reason: AssessmentCollectionReason.TimeExpired,
    });

    await result;
    expect(conversationUpdates(queries())).toEqual([]);
  });
});
