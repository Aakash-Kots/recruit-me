import { beforeEach, describe, expect, test, vi } from "vitest";
import { INNGEST_EVENT_ASSESSMENT_FREEZE } from "@/lib/constants/inngest-events";
import { AssessmentStatus } from "@/lib/enums/assessments";
import type { DbOrTransaction } from "@/server/db/client";
import { cancelAssessment } from "@/server/services/assessments/cancel-assessment";

const {
  assertOrganizationRoleMock,
  lockAssessmentForOrganizationMock,
  transitionAssessmentMock,
  inngestSendMock,
} = vi.hoisted(() => ({
  assertOrganizationRoleMock: vi.fn(),
  lockAssessmentForOrganizationMock: vi.fn(),
  transitionAssessmentMock: vi.fn(),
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
vi.mock("@/server/inngest", () => ({ inngest: { send: inngestSendMock } }));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_1";

// Runs the transaction callback against itself, which is all the service needs.
const DATABASE = {
  transaction: async (run: (transaction: unknown) => Promise<boolean>) =>
    run(DATABASE),
} as unknown as DbOrTransaction;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function cancelFrom(status: AssessmentStatus) {
  lockAssessmentForOrganizationMock.mockResolvedValue({ status });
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
});
