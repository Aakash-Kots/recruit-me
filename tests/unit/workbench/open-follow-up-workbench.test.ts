import { beforeEach, describe, expect, test, vi } from "vitest";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import {
  AssessmentEnvironment,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { SandboxPurpose } from "@/lib/enums/workbench";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { WorkbenchNotOpenableError } from "@/lib/errors/workbench";

const {
  launchSandboxMock,
  lockAssessmentForCandidateMock,
  lockFollowUpByAssessmentIdMock,
} = vi.hoisted(() => ({
  launchSandboxMock: vi.fn(),
  lockAssessmentForCandidateMock: vi.fn(),
  lockFollowUpByAssessmentIdMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/workbench/launch-sandbox", () => ({
  launchSandbox: launchSandboxMock,
}));
vi.mock("@/server/services/assessments/helpers", () => ({
  lockAssessmentForCandidate: lockAssessmentForCandidateMock,
}));
vi.mock("@/server/services/assessment-follow-ups/helpers", () => ({
  lockFollowUpByAssessmentId: lockFollowUpByAssessmentIdMock,
}));

const { openFollowUpWorkbench } = await import(
  "@/server/services/workbench/open-follow-up-workbench"
);

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SUBMITTED_ASSESSMENT = {
  status: AssessmentStatus.Submitted,
  environment: AssessmentEnvironment.OwnHarness,
  submissionHeadSha: "c0ffee0000000000000000000000000000000000",
};

const CONSENTED_FOLLOW_UP = {
  id: "fu_1",
  status: AssessmentFollowUpStatus.Pending,
  consentedAt: new Date("2026-09-28T10:00:00.000Z"),
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function open() {
  return openFollowUpWorkbench({
    userId: "usr_candidate",
    assessmentId: "asm_1",
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("openFollowUpWorkbench", () => {
  beforeEach(() => {
    // Runs the claim's authorize step the way the real launch does, then reports up.
    launchSandboxMock
      .mockReset()
      .mockImplementation(
        async ({ authorize }: { authorize: (tx: object) => Promise<void> }) => {
          await authorize({});
          return { sandboxStatus: "running" };
        },
      );
    lockAssessmentForCandidateMock
      .mockReset()
      .mockResolvedValue(SUBMITTED_ASSESSMENT);
    lockFollowUpByAssessmentIdMock
      .mockReset()
      .mockResolvedValue(CONSENTED_FOLLOW_UP);
  });

  test("launches a follow-up box for a consented follow-up, whatever the environment", async () => {
    await open();

    expect(launchSandboxMock).toHaveBeenCalledWith(
      expect.objectContaining({ purpose: SandboxPurpose.FollowUp }),
    );
  });

  test("a take already under way reopens its box", async () => {
    lockFollowUpByAssessmentIdMock.mockResolvedValue({
      ...CONSENTED_FOLLOW_UP,
      status: AssessmentFollowUpStatus.InProgress,
    });

    await expect(open()).resolves.toBeDefined();
  });

  test("an assessment the candidate does not own is not found", async () => {
    lockAssessmentForCandidateMock.mockResolvedValue(null);

    await expect(open()).rejects.toBeInstanceOf(AssessmentNotFoundError);
  });

  test("an assessment that is not submitted is refused", async () => {
    lockAssessmentForCandidateMock.mockResolvedValue({
      ...SUBMITTED_ASSESSMENT,
      status: AssessmentStatus.InProgress,
    });

    await expect(open()).rejects.toBeInstanceOf(WorkbenchNotOpenableError);
  });

  test("a pending follow-up without consent is refused", async () => {
    lockFollowUpByAssessmentIdMock.mockResolvedValue({
      ...CONSENTED_FOLLOW_UP,
      consentedAt: null,
    });

    await expect(open()).rejects.toBeInstanceOf(WorkbenchNotOpenableError);
  });

  test.each([AssessmentFollowUpStatus.Completed, AssessmentFollowUpStatus.Expired])(
    "a %s follow-up is refused",
    async (status) => {
      lockFollowUpByAssessmentIdMock.mockResolvedValue({
        ...CONSENTED_FOLLOW_UP,
        status,
      });

      await expect(open()).rejects.toBeInstanceOf(WorkbenchNotOpenableError);
    },
  );

  test("an assessment with no follow-up is refused", async () => {
    lockFollowUpByAssessmentIdMock.mockResolvedValue(null);

    await expect(open()).rejects.toBeInstanceOf(WorkbenchNotOpenableError);
  });

  test("a submission with no head commit is refused", async () => {
    lockAssessmentForCandidateMock.mockResolvedValue({
      ...SUBMITTED_ASSESSMENT,
      submissionHeadSha: null,
    });

    await expect(open()).rejects.toBeInstanceOf(WorkbenchNotOpenableError);
  });
});
