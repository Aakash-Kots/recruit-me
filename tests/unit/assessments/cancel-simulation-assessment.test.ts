import { beforeEach, describe, expect, test, vi } from "vitest";
import { INNGEST_EVENT_ASSESSMENT_FREEZE } from "@/lib/constants/inngest-events";
import {
  AssessmentEnvironment,
  AssessmentKind,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import type { StoredAssessmentKindColumns } from "@/lib/types/assessments";
import type { DbOrTransaction } from "@/server/db/client";
import { cancelAssessment } from "@/server/services/assessments/cancel-assessment";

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
vi.mock("@/server/services/simulations/end-simulation-conversations", () => ({
  endSimulationConversations: vi.fn().mockResolvedValue(undefined),
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_simulation";

const SIMULATION_COLUMNS: StoredAssessmentKindColumns = {
  kind: AssessmentKind.Simulation,
  environment: null,
};

const CODE_COLUMNS: StoredAssessmentKindColumns = {
  kind: AssessmentKind.Code,
  environment: AssessmentEnvironment.Local,
};

const CANCELLABLE_STATUSES: readonly AssessmentStatus[] = [
  AssessmentStatus.Invited,
  AssessmentStatus.Accepted,
  AssessmentStatus.Ready,
  AssessmentStatus.InProgress,
  AssessmentStatus.Submitted,
];

// Runs the transaction callback against itself, which is all the service needs.
const DATABASE = {
  transaction: async (run: (transaction: unknown) => Promise<unknown>) =>
    run(DATABASE),
} as unknown as DbOrTransaction;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function cancelFrom(
  status: AssessmentStatus,
  kindColumns: StoredAssessmentKindColumns,
) {
  lockAssessmentForOrganizationMock.mockResolvedValue({
    status,
    ...kindColumns,
  });
  return cancelAssessment({
    organizationId: "org_1",
    actorUserId: "usr_manager",
    assessmentId: ASSESSMENT_ID,
    database: DATABASE,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("cancelAssessment on a job simulation", () => {
  beforeEach(() => {
    assertOrganizationRoleMock.mockReset().mockResolvedValue(undefined);
    lockAssessmentForOrganizationMock.mockReset();
    transitionAssessmentMock.mockReset().mockResolvedValue({});
    closeOpenFollowUpMock.mockReset().mockResolvedValue(false);
    inngestSendMock.mockReset().mockResolvedValue(undefined);
  });

  test.each(CANCELLABLE_STATUSES)(
    "cancelled from %s, it moves to cancelled and sends no repository freeze",
    async (status) => {
      await cancelFrom(status, SIMULATION_COLUMNS);

      expect(transitionAssessmentMock).toHaveBeenCalledWith(
        expect.objectContaining({
          assessmentId: ASSESSMENT_ID,
          to: AssessmentStatus.Cancelled,
          expectedFrom: status,
        }),
      );
      expect(inngestSendMock).not.toHaveBeenCalled();
    },
  );

  test("a coding task cancelled from the same status does freeze, so the kind decides", async () => {
    await cancelFrom(AssessmentStatus.InProgress, CODE_COLUMNS);

    expect(inngestSendMock).toHaveBeenCalledWith({
      id: `assessment-freeze-${ASSESSMENT_ID}`,
      name: INNGEST_EVENT_ASSESSMENT_FREEZE,
      data: { assessmentId: ASSESSMENT_ID },
    });
  });
});
