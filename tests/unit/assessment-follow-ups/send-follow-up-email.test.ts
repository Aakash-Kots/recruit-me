import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  AssessmentFollowUpEmailOutcome,
  AssessmentFollowUpStatus,
} from "@/lib/enums/assessment-follow-ups";
import { EmailTemplateKind } from "@/lib/enums/email";
import { AssessmentRecipientNotFoundError } from "@/lib/errors/assessments";
import { sendFollowUpEmail } from "@/server/services/assessment-follow-ups/send-follow-up-email";

const {
  findAssessmentByIdMock,
  findFollowUpByAssessmentIdMock,
  sendEmailMock,
  limitMock,
  database,
} = vi.hoisted(() => {
  const limit = vi.fn();
  const where = vi.fn(() => ({ limit }));
  const innerJoin = vi.fn(() => ({ where }));
  const from = vi.fn(() => ({ innerJoin, where }));
  return {
    findAssessmentByIdMock: vi.fn(),
    findFollowUpByAssessmentIdMock: vi.fn(),
    sendEmailMock: vi.fn(),
    limitMock: limit,
    database: { select: vi.fn(() => ({ from })) },
  };
});

vi.mock("@/env", () => ({ env: { FRONTEND_URL: "https://app.test" } }));
vi.mock("@/server/db/client", () => ({ db: database, dbRead: database }));
vi.mock("@/server/services/assessments/helpers", () => ({
  findAssessmentById: findAssessmentByIdMock,
}));
vi.mock("@/server/services/assessment-follow-ups/helpers", () => ({
  findFollowUpByAssessmentId: findFollowUpByAssessmentIdMock,
}));
vi.mock("@/server/services/email/send-email", () => ({
  sendEmail: sendEmailMock,
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_1";

const PINNED_ROW = {
  candidateProfileId: "cand_1",
  organizationId: "org_1",
  roleAssessmentId: "ra_1",
  followUpQuestions: [
    { id: "q_1", prompt: "Why this schema?", suggestedMinutes: 5 },
    { id: "q_2", prompt: "What would you change?", suggestedMinutes: 10 },
  ],
};

const PENDING_FOLLOW_UP = {
  status: AssessmentFollowUpStatus.Pending,
  dueAt: new Date("2026-09-22T10:00:00.000Z"),
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("sendFollowUpEmail", () => {
  beforeEach(() => {
    findAssessmentByIdMock.mockReset().mockResolvedValue(PINNED_ROW);
    findFollowUpByAssessmentIdMock
      .mockReset()
      .mockResolvedValue(PENDING_FOLLOW_UP);
    sendEmailMock.mockReset().mockResolvedValue(undefined);
    // Recipient, workspace, role assessment, then invitation zone.
    limitMock
      .mockReset()
      .mockResolvedValueOnce([{ email: "ada@example.com" }])
      .mockResolvedValueOnce([{ name: "Acme" }])
      .mockResolvedValueOnce([{ title: "Backend API" }])
      .mockResolvedValueOnce([{ timeZone: "UTC" }]);
  });

  test("emails the candidate their follow-up with a link to the assessment", async () => {
    const outcome = await sendFollowUpEmail({
      assessmentId: ASSESSMENT_ID,
      kind: EmailTemplateKind.FollowUpOpened,
    });

    expect(outcome).toBe(AssessmentFollowUpEmailOutcome.Sent);
    expect(sendEmailMock).toHaveBeenCalledWith({
      to: "ada@example.com",
      template: {
        kind: EmailTemplateKind.FollowUpOpened,
        props: expect.objectContaining({
          workspaceName: "Acme",
          briefTitle: "Backend API",
          questionCount: 2,
          totalSuggestedMinutes: 15,
          followUpUrl: `https://app.test/dashboard/assessments/${ASSESSMENT_ID}`,
        }),
      },
    });
  });

  test.each([
    AssessmentFollowUpStatus.InProgress,
    AssessmentFollowUpStatus.Completed,
    AssessmentFollowUpStatus.Expired,
  ])("a %s follow-up gets no reminder", async (status) => {
    findFollowUpByAssessmentIdMock.mockResolvedValue({
      ...PENDING_FOLLOW_UP,
      status,
    });

    const outcome = await sendFollowUpEmail({
      assessmentId: ASSESSMENT_ID,
      kind: EmailTemplateKind.FollowUpReminder,
    });

    expect(outcome).toBe(AssessmentFollowUpEmailOutcome.NotPending);
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  test("a candidate with no account to email is refused", async () => {
    limitMock.mockReset().mockResolvedValueOnce([]);

    await expect(
      sendFollowUpEmail({
        assessmentId: ASSESSMENT_ID,
        kind: EmailTemplateKind.FollowUpOpened,
      }),
    ).rejects.toBeInstanceOf(AssessmentRecipientNotFoundError);
  });
});
