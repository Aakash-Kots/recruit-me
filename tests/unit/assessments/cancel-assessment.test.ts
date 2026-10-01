import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_CLOSED,
  INNGEST_EVENT_ASSESSMENT_FREEZE,
} from "@/lib/constants/inngest-events";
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

const ASSESSMENT_ID = "asm_1";

const CODE_COLUMNS: StoredAssessmentKindColumns = {
  kind: AssessmentKind.Code,
  environment: AssessmentEnvironment.Local,
};

const SIMULATION_COLUMNS: StoredAssessmentKindColumns = {
  kind: AssessmentKind.Simulation,
  environment: null,
};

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
  kindColumns: StoredAssessmentKindColumns = CODE_COLUMNS,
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

describe("cancelAssessment", () => {
  beforeEach(() => {
    assertOrganizationRoleMock.mockReset().mockResolvedValue(undefined);
    lockAssessmentForOrganizationMock.mockReset();
    transitionAssessmentMock.mockReset().mockResolvedValue({});
    closeOpenFollowUpMock.mockReset().mockResolvedValue(false);
    inngestSendMock.mockReset().mockResolvedValue(undefined);
  });

  test.each([AssessmentStatus.Ready, AssessmentStatus.InProgress])(
    "a cancel from %s freezes the repository",
    async (status) => {
      await cancelFrom(status);

      expect(transitionAssessmentMock).toHaveBeenCalledWith(
        expect.objectContaining({
          to: AssessmentStatus.Cancelled,
          expectedFrom: status,
        }),
      );
      expect(inngestSendMock).toHaveBeenCalledWith({
        id: `assessment-freeze-${ASSESSMENT_ID}`,
        name: INNGEST_EVENT_ASSESSMENT_FREEZE,
        data: { assessmentId: ASSESSMENT_ID },
      });
    },
  );

  test.each([AssessmentStatus.Invited, AssessmentStatus.Accepted])(
    "a cancel from %s leaves nothing to freeze",
    async (status) => {
      await cancelFrom(status);

      expect(inngestSendMock).not.toHaveBeenCalled();
    },
  );

  test.each([AssessmentStatus.Ready, AssessmentStatus.InProgress])(
    "a job simulation cancelled from %s has no repository to freeze",
    async (status) => {
      await cancelFrom(status, SIMULATION_COLUMNS);

      expect(transitionAssessmentMock).toHaveBeenCalledWith(
        expect.objectContaining({ to: AssessmentStatus.Cancelled }),
      );
      expect(inngestSendMock).not.toHaveBeenCalled();
    },
  );

  test("a cancel from submitted closes its open follow-up", async () => {
    closeOpenFollowUpMock.mockResolvedValue(true);

    await cancelFrom(AssessmentStatus.Submitted);

    expect(inngestSendMock).toHaveBeenCalledTimes(1);
    expect(inngestSendMock).toHaveBeenCalledWith({
      id: `assessment-follow-up-closed-${ASSESSMENT_ID}`,
      name: INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_CLOSED,
      data: { assessmentId: ASSESSMENT_ID },
    });
  });
});
