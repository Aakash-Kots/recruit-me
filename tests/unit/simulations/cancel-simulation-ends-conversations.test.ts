import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  AssessmentEnvironment,
  AssessmentKind,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import {
  SimulationCallEndReason,
  SimulationConversationStatus,
} from "@/lib/enums/simulations";
import type { StoredAssessmentKindColumns } from "@/lib/types/assessments";
import { cancelAssessment } from "@/server/services/assessments/cancel-assessment";
import {
  createRecordingDatabase,
  RecordedOperation,
  toWhereParams,
  withRecordedTransaction,
} from "../_recording-database";

const {
  assertOrganizationRoleMock,
  lockAssessmentForOrganizationMock,
  transitionAssessmentMock,
  closeOpenFollowUpMock,
  inngestSendMock,
} = vi.hoisted(() => ({
  assertOrganizationRoleMock: vi.fn(),
  lockAssessmentForOrganizationMock: vi.fn(),
  transitionAssessmentMock: vi.fn(),
  closeOpenFollowUpMock: vi.fn(),
  inngestSendMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/organizations/assert-organization-role", () => ({
  assertOrganizationRole: assertOrganizationRoleMock,
}));
vi.mock("@/server/services/assessments/helpers", () => ({
  lockAssessmentForOrganization: lockAssessmentForOrganizationMock,
}));
vi.mock("@/server/services/assessments/transition-assessment", () => ({
  transitionAssessment: transitionAssessmentMock,
}));
vi.mock("@/server/services/assessment-follow-ups/close-open-follow-up", () => ({
  closeOpenFollowUp: closeOpenFollowUpMock,
}));
vi.mock("@/server/inngest", () => ({ inngest: { send: inngestSendMock } }));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_simulation";
const NOW = new Date("2026-10-01T09:20:00.000Z");

const SIMULATION_COLUMNS: StoredAssessmentKindColumns = {
  kind: AssessmentKind.Simulation,
  environment: null,
};

const CODE_COLUMNS: StoredAssessmentKindColumns = {
  kind: AssessmentKind.Code,
  environment: AssessmentEnvironment.Local,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The transition and follow-up close are mocked, so every recorded query is
// the service's own: ending the calls is the only one it sends.
async function cancelFrom(
  status: AssessmentStatus,
  kindColumns: StoredAssessmentKindColumns,
) {
  lockAssessmentForOrganizationMock.mockResolvedValue({
    status,
    ...kindColumns,
  });
  const recording = createRecordingDatabase(() => []);
  await cancelAssessment({
    organizationId: "org_1",
    actorUserId: "usr_manager",
    assessmentId: ASSESSMENT_ID,
    database: withRecordedTransaction(recording.database),
  });
  return recording.queries();
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("cancelAssessment ends a simulation's live calls", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    assertOrganizationRoleMock.mockReset().mockResolvedValue(undefined);
    lockAssessmentForOrganizationMock.mockReset();
    transitionAssessmentMock.mockReset().mockResolvedValue({});
    closeOpenFollowUpMock.mockReset().mockResolvedValue(false);
    inngestSendMock.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test.each([
    AssessmentStatus.Ready,
    AssessmentStatus.InProgress,
    AssessmentStatus.Submitted,
  ])("cancelled from %s, live calls end as cancelled", async (status) => {
    const queries = await cancelFrom(status, SIMULATION_COLUMNS);

    expect(queries).toHaveLength(1);
    const [update] = queries;
    expect(update?.operation).toBe(RecordedOperation.Update);
    expect(update?.table).toBe("simulation_conversation");
    expect(update?.set).toEqual({
      status: SimulationConversationStatus.Ended,
      endReason: SimulationCallEndReason.Cancelled,
      endedAt: NOW,
    });
    expect(update && toWhereParams(update)).toEqual([
      ASSESSMENT_ID,
      SimulationConversationStatus.Live,
    ]);
  });

  test("the calls end only after the cancel transition is taken", async () => {
    transitionAssessmentMock.mockRejectedValue(new Error("transition refused"));

    lockAssessmentForOrganizationMock.mockResolvedValue({
      status: AssessmentStatus.InProgress,
      ...SIMULATION_COLUMNS,
    });
    const recording = createRecordingDatabase(() => []);
    await expect(
      cancelAssessment({
        organizationId: "org_1",
        actorUserId: "usr_manager",
        assessmentId: ASSESSMENT_ID,
        database: withRecordedTransaction(recording.database),
      }),
    ).rejects.toThrow("transition refused");
    expect(recording.queries()).toEqual([]);
  });

  test("a coding task has no calls to end", async () => {
    const queries = await cancelFrom(AssessmentStatus.InProgress, CODE_COLUMNS);

    expect(queries).toEqual([]);
  });
});
