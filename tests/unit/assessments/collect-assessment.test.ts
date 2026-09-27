import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  INNGEST_EVENT_ASSESSMENT_ACTIVITY_RECONCILE,
  INNGEST_EVENT_ASSESSMENT_EVALS_REQUESTED,
  INNGEST_EVENT_ASSESSMENT_FREEZE,
  INNGEST_EVENT_WORKBENCH_PROMPTS_SCORE,
} from "@/lib/constants/inngest-events";
import {
  AssessmentCollectionReason,
  AssessmentEnvironment,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { AssessmentInvalidTransitionError } from "@/lib/errors/assessments";
import { GithubTransientError } from "@/lib/errors/github";
import { collectAssessment } from "@/server/services/assessments/collect-assessment";

const {
  findAssessmentByIdMock,
  findAssessmentGithubContextMock,
  getBranchMock,
  transitionAssessmentMock,
  inngestSendMock,
} = vi.hoisted(() => ({
  findAssessmentByIdMock: vi.fn(),
  findAssessmentGithubContextMock: vi.fn(),
  getBranchMock: vi.fn(),
  transitionAssessmentMock: vi.fn(),
  inngestSendMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/assessments/helpers", () => ({
  findAssessmentById: findAssessmentByIdMock,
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
  id: string;
  name: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_1";
const HEAD_SHA = "abc1234def5678abc1234def5678abc1234def56";
const WINNER_SHA = "fff1234def5678abc1234def5678abc1234def56";
const WINNER_SUBMITTED_AT = new Date("2026-09-20T10:00:00.000Z");

const GITHUB_CONTEXT = {
  installationId: 42,
  repository: {
    fullName: "acme/backend-api-candidate",
    defaultBranch: "main",
  },
};

const IN_PROGRESS_ROW = {
  status: AssessmentStatus.InProgress,
  environment: AssessmentEnvironment.Local,
  submittedAt: null,
  submissionHeadSha: null,
  collectionReason: null,
};

const COLLECTED_BY_JOB_ROW = {
  status: AssessmentStatus.Submitted,
  environment: AssessmentEnvironment.Local,
  submittedAt: WINNER_SUBMITTED_AT,
  submissionHeadSha: WINNER_SHA,
  collectionReason: AssessmentCollectionReason.TimeExpired,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function sentEvents(callIndex = 0): SentEvent[] {
  const [events] = inngestSendMock.mock.calls[callIndex] ?? [[]];
  return events as SentEvent[];
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("collectAssessment", () => {
  beforeEach(() => {
    findAssessmentByIdMock.mockReset().mockResolvedValue(IN_PROGRESS_ROW);
    findAssessmentGithubContextMock
      .mockReset()
      .mockResolvedValue(GITHUB_CONTEXT);
    getBranchMock
      .mockReset()
      .mockResolvedValue({ data: { commit: { sha: HEAD_SHA } } });
    transitionAssessmentMock.mockReset().mockResolvedValue({});
    inngestSendMock.mockReset().mockResolvedValue(undefined);
  });

  test("records the default branch's head with the reason and returns it", async () => {
    const collected = await collectAssessment({
      assessmentId: ASSESSMENT_ID,
      reason: AssessmentCollectionReason.TimeExpired,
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
        collectionReason: AssessmentCollectionReason.TimeExpired,
        milestoneAt: collected.submittedAt,
      }),
    );
    expect(collected).toEqual({
      submittedAt: collected.submittedAt,
      submissionHeadSha: HEAD_SHA,
      collectionReason: AssessmentCollectionReason.TimeExpired,
    });
  });

  test("a local collection freezes, reconciles and requests evals without scoring", async () => {
    await collectAssessment({
      assessmentId: ASSESSMENT_ID,
      reason: AssessmentCollectionReason.Submitted,
    });

    expect(sentEvents()).toEqual([
      expect.objectContaining({
        id: `assessment-freeze-${ASSESSMENT_ID}`,
        name: INNGEST_EVENT_ASSESSMENT_FREEZE,
      }),
      expect.objectContaining({
        id: `assessment-reconcile-${ASSESSMENT_ID}-submit`,
        name: INNGEST_EVENT_ASSESSMENT_ACTIVITY_RECONCILE,
      }),
      expect.objectContaining({
        id: `evals-${ASSESSMENT_ID}-${HEAD_SHA}`,
        name: INNGEST_EVENT_ASSESSMENT_EVALS_REQUESTED,
      }),
    ]);
  });

  test("an instrumented collection also scores its prompts", async () => {
    findAssessmentByIdMock.mockResolvedValue({
      ...IN_PROGRESS_ROW,
      environment: AssessmentEnvironment.OwnHarness,
    });

    await collectAssessment({
      assessmentId: ASSESSMENT_ID,
      reason: AssessmentCollectionReason.Submitted,
    });

    expect(sentEvents().map((event) => event.name)).toEqual([
      INNGEST_EVENT_ASSESSMENT_FREEZE,
      INNGEST_EVENT_ASSESSMENT_ACTIVITY_RECONCILE,
      INNGEST_EVENT_ASSESSMENT_EVALS_REQUESTED,
      INNGEST_EVENT_WORKBENCH_PROMPTS_SCORE,
    ]);
  });

  test("an already collected row re-sends its follow-ups without reading GitHub", async () => {
    findAssessmentByIdMock.mockResolvedValue(COLLECTED_BY_JOB_ROW);

    const collected = await collectAssessment({
      assessmentId: ASSESSMENT_ID,
      reason: AssessmentCollectionReason.TimeExpired,
    });

    expect(getBranchMock).not.toHaveBeenCalled();
    expect(transitionAssessmentMock).not.toHaveBeenCalled();
    expect(sentEvents().map((event) => event.id)).toEqual([
      `assessment-freeze-${ASSESSMENT_ID}`,
      `assessment-reconcile-${ASSESSMENT_ID}-submit`,
      `evals-${ASSESSMENT_ID}-${WINNER_SHA}`,
    ]);
    expect(collected).toEqual({
      submittedAt: WINNER_SUBMITTED_AT,
      submissionHeadSha: WINNER_SHA,
      collectionReason: AssessmentCollectionReason.TimeExpired,
    });
  });

  test("a failed head read leaves the assessment in progress", async () => {
    getBranchMock.mockRejectedValue(new Error("socket hang up"));

    await expect(
      collectAssessment({
        assessmentId: ASSESSMENT_ID,
        reason: AssessmentCollectionReason.Submitted,
      }),
    ).rejects.toBeInstanceOf(GithubTransientError);
    expect(transitionAssessmentMock).not.toHaveBeenCalled();
    expect(inngestSendMock).not.toHaveBeenCalled();
  });

  test("a lost race to a submit returns the winner's head and re-sends its ids", async () => {
    findAssessmentByIdMock
      .mockResolvedValueOnce(IN_PROGRESS_ROW)
      .mockResolvedValueOnce({
        ...COLLECTED_BY_JOB_ROW,
        collectionReason: AssessmentCollectionReason.Submitted,
      });
    transitionAssessmentMock.mockRejectedValue(
      new AssessmentInvalidTransitionError(),
    );

    const collected = await collectAssessment({
      assessmentId: ASSESSMENT_ID,
      reason: AssessmentCollectionReason.TimeExpired,
    });

    expect(collected).toEqual({
      submittedAt: WINNER_SUBMITTED_AT,
      submissionHeadSha: WINNER_SHA,
      collectionReason: AssessmentCollectionReason.Submitted,
    });
    expect(sentEvents().map((event) => event.id)).toContain(
      `evals-${ASSESSMENT_ID}-${WINNER_SHA}`,
    );
  });

  test("a lost race to a cancel rethrows without sending", async () => {
    findAssessmentByIdMock
      .mockResolvedValueOnce(IN_PROGRESS_ROW)
      .mockResolvedValueOnce({
        ...IN_PROGRESS_ROW,
        status: AssessmentStatus.Cancelled,
      });
    transitionAssessmentMock.mockRejectedValue(
      new AssessmentInvalidTransitionError(),
    );

    await expect(
      collectAssessment({
        assessmentId: ASSESSMENT_ID,
        reason: AssessmentCollectionReason.TimeExpired,
      }),
    ).rejects.toBeInstanceOf(AssessmentInvalidTransitionError);
    expect(inngestSendMock).not.toHaveBeenCalled();
  });
});
