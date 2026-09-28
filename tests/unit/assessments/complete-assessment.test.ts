import { beforeEach, describe, expect, test, vi } from "vitest";
import { INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_CLOSED } from "@/lib/constants/inngest-events";
import { AssessmentStatus } from "@/lib/enums/assessments";
import type { DbOrTransaction } from "@/server/db/client";
import { completeAssessment } from "@/server/services/assessments/complete-assessment";

const {
  assertOrganizationMemberMock,
  lockAssessmentForOrganizationMock,
  transitionAssessmentMock,
  closeOpenFollowUpMock,
  inngestSendMock,
} = vi.hoisted(() => ({
  assertOrganizationMemberMock: vi.fn(),
  lockAssessmentForOrganizationMock: vi.fn(),
  transitionAssessmentMock: vi.fn(),
  closeOpenFollowUpMock: vi.fn(),
  inngestSendMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/organizations/assert-organization-member", () => ({
  assertOrganizationMember: assertOrganizationMemberMock,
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

const ASSESSMENT_ID = "asm_1";

// Runs the transaction callback against itself, which is all the service needs.
const DATABASE = {
  transaction: async (run: (transaction: unknown) => Promise<unknown>) =>
    run(DATABASE),
} as unknown as DbOrTransaction;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function complete() {
  return completeAssessment({
    organizationId: "org_1",
    actorUserId: "usr_member",
    assessmentId: ASSESSMENT_ID,
    database: DATABASE,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("completeAssessment", () => {
  beforeEach(() => {
    assertOrganizationMemberMock.mockReset().mockResolvedValue(undefined);
    lockAssessmentForOrganizationMock
      .mockReset()
      .mockResolvedValue({ status: AssessmentStatus.Submitted });
    transitionAssessmentMock.mockReset().mockResolvedValue({});
    closeOpenFollowUpMock.mockReset().mockResolvedValue(false);
    inngestSendMock.mockReset().mockResolvedValue(undefined);
  });

  test("completing with an open follow-up closes it and announces the close", async () => {
    closeOpenFollowUpMock.mockResolvedValue(true);

    await complete();

    expect(transitionAssessmentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        to: AssessmentStatus.Completed,
        expectedFrom: AssessmentStatus.Submitted,
      }),
    );
    expect(inngestSendMock).toHaveBeenCalledWith({
      id: `assessment-follow-up-closed-${ASSESSMENT_ID}`,
      name: INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_CLOSED,
      data: { assessmentId: ASSESSMENT_ID },
    });
  });

  test("completing with no open follow-up sends nothing", async () => {
    await complete();

    expect(inngestSendMock).not.toHaveBeenCalled();
  });
});
