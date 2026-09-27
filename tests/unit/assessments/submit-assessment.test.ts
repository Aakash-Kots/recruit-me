import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  INNGEST_EVENT_ASSESSMENT_ACTIVITY_RECONCILE,
  INNGEST_EVENT_ASSESSMENT_EVALS_REQUESTED,
  INNGEST_EVENT_ASSESSMENT_FREEZE,
  INNGEST_EVENT_WORKBENCH_PROMPTS_SCORE,
} from "@/lib/constants/inngest-events";
import { AssessmentEnvironment, AssessmentStatus } from "@/lib/enums/assessments";
import { AssessmentInvalidTransitionError } from "@/lib/errors/assessments";
import { GithubTransientError } from "@/lib/errors/github";
import { submitAssessment } from "@/server/services/assessments/submit-assessment";

const {
  findAssessmentForCandidateMock,
  findAssessmentGithubContextMock,
  getBranchMock,
  transitionAssessmentMock,
  inngestSendMock,
} = vi.hoisted(() => ({
  findAssessmentForCandidateMock: vi.fn(),
  findAssessmentGithubContextMock: vi.fn(),
  getBranchMock: vi.fn(),
  transitionAssessmentMock: vi.fn(),
  inngestSendMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/assessments/helpers", () => ({
  findAssessmentForCandidate: findAssessmentForCandidateMock,
  findAssessmentGithubContext: findAssessmentGithubContextMock,
}));
vi.mock("@/server/github/app-auth", () => ({
  createInstallationOctokit: async () => ({
    repos: { getBranch: getBranchMock },
  }),
}));
vi.mock("@/server/services/assessments/transition-assessment", () => ({
  transitionAssessment: transitionAssessmentMock,
}));
vi.mock("@/server/inngest", () => ({ inngest: { send: inngestSendMock } }));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SentEvent = {
  name: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const USER_ID = "usr_candidate";
const ASSESSMENT_ID = "asm_1";
const HEAD_SHA = "abc1234def5678abc1234def5678abc1234def56";

const GITHUB_CONTEXT = {
  installationId: 42,
  repository: {
    fullName: "acme/backend-api-candidate",
    defaultBranch: "main",
  },
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function sentEventNames(): string[] {
  const [events] = inngestSendMock.mock.calls[0] ?? [[]];
  return (events as SentEvent[]).map((event) => event.name);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("submitAssessment", () => {
  beforeEach(() => {
    findAssessmentForCandidateMock.mockReset().mockResolvedValue({
      status: AssessmentStatus.InProgress,
      environment: AssessmentEnvironment.Local,
    });
    findAssessmentGithubContextMock
      .mockReset()
      .mockResolvedValue(GITHUB_CONTEXT);
    getBranchMock
      .mockReset()
      .mockResolvedValue({ data: { commit: { sha: HEAD_SHA } } });
    transitionAssessmentMock.mockReset().mockResolvedValue({});
    inngestSendMock.mockReset().mockResolvedValue(undefined);
  });

  test("records the default branch's head and returns it", async () => {
    const submitted = await submitAssessment({
      userId: USER_ID,
      assessmentId: ASSESSMENT_ID,
    });

    expect(getBranchMock).toHaveBeenCalledWith({
      owner: "acme",
      repo: "backend-api-candidate",
      branch: "main",
    });
    expect(transitionAssessmentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        assessmentId: ASSESSMENT_ID,
        to: AssessmentStatus.Submitted,
        expectedFrom: AssessmentStatus.InProgress,
        submissionHeadSha: HEAD_SHA,
        milestoneAt: submitted.submittedAt,
      }),
    );
    expect(submitted.submissionHeadSha).toBe(HEAD_SHA);
  });

  test("a local submission freezes, reconciles and requests evals without scoring", async () => {
    await submitAssessment({ userId: USER_ID, assessmentId: ASSESSMENT_ID });

    expect(sentEventNames()).toEqual([
      INNGEST_EVENT_ASSESSMENT_FREEZE,
      INNGEST_EVENT_ASSESSMENT_ACTIVITY_RECONCILE,
      INNGEST_EVENT_ASSESSMENT_EVALS_REQUESTED,
    ]);
  });

  test("an instrumented submission also scores its prompts", async () => {
    findAssessmentForCandidateMock.mockResolvedValue({
      status: AssessmentStatus.InProgress,
      environment: AssessmentEnvironment.OwnHarness,
    });

    await submitAssessment({ userId: USER_ID, assessmentId: ASSESSMENT_ID });

    expect(sentEventNames()).toEqual([
      INNGEST_EVENT_ASSESSMENT_FREEZE,
      INNGEST_EVENT_ASSESSMENT_ACTIVITY_RECONCILE,
      INNGEST_EVENT_ASSESSMENT_EVALS_REQUESTED,
      INNGEST_EVENT_WORKBENCH_PROMPTS_SCORE,
    ]);
  });

  test("refuses an assessment that is not in progress before reading GitHub", async () => {
    findAssessmentForCandidateMock.mockResolvedValue({
      status: AssessmentStatus.Submitted,
      environment: AssessmentEnvironment.Local,
    });

    await expect(
      submitAssessment({ userId: USER_ID, assessmentId: ASSESSMENT_ID }),
    ).rejects.toBeInstanceOf(AssessmentInvalidTransitionError);
    expect(getBranchMock).not.toHaveBeenCalled();
  });

  test("a failed head read leaves the assessment in progress", async () => {
    getBranchMock.mockRejectedValue(new Error("socket hang up"));

    await expect(
      submitAssessment({ userId: USER_ID, assessmentId: ASSESSMENT_ID }),
    ).rejects.toBeInstanceOf(GithubTransientError);
    expect(transitionAssessmentMock).not.toHaveBeenCalled();
    expect(inngestSendMock).not.toHaveBeenCalled();
  });
});
