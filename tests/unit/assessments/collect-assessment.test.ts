import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  INNGEST_EVENT_ASSESSMENT_ACTIVITY_RECONCILE,
  INNGEST_EVENT_ASSESSMENT_EVALS_REQUESTED,
  INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_OPENED,
  INNGEST_EVENT_ASSESSMENT_FREEZE,
  INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZE,
  INNGEST_EVENT_WORKBENCH_PROMPTS_SCORE,
} from "@/lib/constants/inngest-events";
import {
  AssessmentCollectionReason,
  AssessmentEnvironment,
  AssessmentKind,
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
  openFollowUpMock,
  findFollowUpByAssessmentIdMock,
  inngestSendMock,
} = vi.hoisted(() => ({
  findAssessmentByIdMock: vi.fn(),
  findAssessmentGithubContextMock: vi.fn(),
  getBranchMock: vi.fn(),
  transitionAssessmentMock: vi.fn(),
  openFollowUpMock: vi.fn(),
  findFollowUpByAssessmentIdMock: vi.fn(),
  inngestSendMock: vi.fn(),
}));

// Runs the transaction callback against the same stub, which is all the service needs.
vi.mock("@/server/db/client", () => {
  const db = {
    transaction: async (run: (transaction: unknown) => Promise<unknown>) =>
      run(db),
  };
  return { db, dbRead: db };
});
vi.mock("@/server/services/assessments/helpers", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/server/services/assessments/helpers")
  >()),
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
vi.mock("@/server/services/assessment-follow-ups/open-follow-up", () => ({
  openFollowUp: openFollowUpMock,
}));
vi.mock("@/server/services/assessment-follow-ups/helpers", () => ({
  findFollowUpByAssessmentId: findFollowUpByAssessmentIdMock,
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
const FOLLOW_UP_DUE_AT = new Date("2026-09-22T10:00:00.000Z");
const WINNER_FINALIZE_AT = "2026-09-20T10:10:00.000Z";

const OPENED_FOLLOW_UP = {
  createdAt: WINNER_SUBMITTED_AT,
  dueAt: FOLLOW_UP_DUE_AT,
};

const GITHUB_CONTEXT = {
  installationId: 42,
  repository: {
    fullName: "acme/backend-api-candidate",
    defaultBranch: "main",
  },
};

const IN_PROGRESS_ROW = {
  status: AssessmentStatus.InProgress,
  kind: AssessmentKind.Code,
  environment: AssessmentEnvironment.Local,
  screenRecordingRequired: false,
  submittedAt: null,
  submissionHeadSha: null,
  collectionReason: null,
};

const COLLECTED_BY_JOB_ROW = {
  status: AssessmentStatus.Submitted,
  kind: AssessmentKind.Code,
  environment: AssessmentEnvironment.Local,
  screenRecordingRequired: false,
  submittedAt: WINNER_SUBMITTED_AT,
  submissionHeadSha: WINNER_SHA,
  collectionReason: AssessmentCollectionReason.TimeExpired,
};

const SIMULATION_IN_PROGRESS_ROW = {
  status: AssessmentStatus.InProgress,
  kind: AssessmentKind.Simulation,
  environment: null,
  screenRecordingRequired: false,
  submittedAt: null,
  submissionHeadSha: null,
  collectionReason: null,
};

const SIMULATION_COLLECTED_ROW = {
  ...SIMULATION_IN_PROGRESS_ROW,
  status: AssessmentStatus.Submitted,
  submittedAt: WINNER_SUBMITTED_AT,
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
    openFollowUpMock.mockReset().mockResolvedValue(null);
    findFollowUpByAssessmentIdMock.mockReset().mockResolvedValue(null);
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

  test("a pinned follow-up opens with the submission and starts its window", async () => {
    openFollowUpMock.mockResolvedValue(OPENED_FOLLOW_UP);

    const collected = await collectAssessment({
      assessmentId: ASSESSMENT_ID,
      reason: AssessmentCollectionReason.Submitted,
    });

    expect(openFollowUpMock).toHaveBeenCalledWith(
      expect.objectContaining({
        assessmentId: ASSESSMENT_ID,
        pinned: IN_PROGRESS_ROW,
        openedAt: collected.submittedAt,
      }),
    );
    expect(sentEvents().at(-1)).toEqual({
      id: `assessment-follow-up-opened-${ASSESSMENT_ID}`,
      name: INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_OPENED,
      data: {
        assessmentId: ASSESSMENT_ID,
        openedAt: WINNER_SUBMITTED_AT.toISOString(),
        dueAt: FOLLOW_UP_DUE_AT.toISOString(),
      },
    });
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

  test("a lost race re-sends the winner's follow-up window too", async () => {
    findAssessmentByIdMock
      .mockResolvedValueOnce(IN_PROGRESS_ROW)
      .mockResolvedValueOnce(COLLECTED_BY_JOB_ROW);
    transitionAssessmentMock.mockRejectedValue(
      new AssessmentInvalidTransitionError(),
    );
    findFollowUpByAssessmentIdMock.mockResolvedValue(OPENED_FOLLOW_UP);

    await collectAssessment({
      assessmentId: ASSESSMENT_ID,
      reason: AssessmentCollectionReason.Submitted,
    });

    expect(openFollowUpMock).not.toHaveBeenCalled();
    expect(sentEvents().map((event) => event.id)).toContain(
      `assessment-follow-up-opened-${ASSESSMENT_ID}`,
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

  test("a recorded collection finalizes its recording once the upload grace runs out", async () => {
    findAssessmentByIdMock.mockResolvedValue({
      ...IN_PROGRESS_ROW,
      screenRecordingRequired: true,
    });

    const collected = await collectAssessment({
      assessmentId: ASSESSMENT_ID,
      reason: AssessmentCollectionReason.Submitted,
    });

    expect(sentEvents().at(-1)).toEqual({
      id: `assessment-recording-finalize-${ASSESSMENT_ID}`,
      name: INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZE,
      data: {
        assessmentId: ASSESSMENT_ID,
        finalizeAt: new Date(
          collected.submittedAt.getTime() + 10 * 60_000,
        ).toISOString(),
      },
    });
  });

  test("a lost race re-sends the finalize from the winner's submission", async () => {
    findAssessmentByIdMock.mockResolvedValue({
      ...COLLECTED_BY_JOB_ROW,
      screenRecordingRequired: true,
    });

    await collectAssessment({
      assessmentId: ASSESSMENT_ID,
      reason: AssessmentCollectionReason.TimeExpired,
    });

    expect(sentEvents().at(-1)).toEqual(
      expect.objectContaining({
        name: INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZE,
        data: { assessmentId: ASSESSMENT_ID, finalizeAt: WINNER_FINALIZE_AT },
      }),
    );
  });

  test("an unrecorded collection sends no finalize", async () => {
    await collectAssessment({
      assessmentId: ASSESSMENT_ID,
      reason: AssessmentCollectionReason.Submitted,
    });

    expect(sentEvents().map((event) => event.name)).not.toContain(
      INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZE,
    );
  });
});

describe("collectAssessment for a job simulation", () => {
  beforeEach(() => {
    findAssessmentByIdMock.mockReset().mockResolvedValue(SIMULATION_IN_PROGRESS_ROW);
    getBranchMock.mockReset();
    transitionAssessmentMock.mockReset().mockResolvedValue({});
    inngestSendMock.mockReset().mockResolvedValue(undefined);
  });

  test.each([
    AssessmentCollectionReason.Submitted,
    AssessmentCollectionReason.TimeExpired,
  ])("moves to submitted with reason %s, no head and no events", async (reason) => {
    const collected = await collectAssessment({ assessmentId: ASSESSMENT_ID, reason });

    expect(transitionAssessmentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        to: AssessmentStatus.Submitted,
        expectedFrom: AssessmentStatus.InProgress,
        collectionReason: reason,
      }),
    );
    expect(transitionAssessmentMock.mock.calls[0]?.[0]).not.toHaveProperty(
      "submissionHeadSha",
    );
    expect(collected).toMatchObject({ submissionHeadSha: null, collectionReason: reason });
    expect(getBranchMock).not.toHaveBeenCalled();
    expect(inngestSendMock).not.toHaveBeenCalled();
  });

  test("a lost race returns the winner's result", async () => {
    transitionAssessmentMock.mockRejectedValue(new AssessmentInvalidTransitionError());
    findAssessmentByIdMock
      .mockResolvedValueOnce(SIMULATION_IN_PROGRESS_ROW)
      .mockResolvedValueOnce(SIMULATION_COLLECTED_ROW);

    const collected = await collectAssessment({
      assessmentId: ASSESSMENT_ID,
      reason: AssessmentCollectionReason.Submitted,
    });

    expect(collected).toEqual({
      submittedAt: WINNER_SUBMITTED_AT,
      submissionHeadSha: null,
      collectionReason: AssessmentCollectionReason.TimeExpired,
    });
    expect(inngestSendMock).not.toHaveBeenCalled();
  });

  test("a lost race to a cancel rethrows", async () => {
    transitionAssessmentMock.mockRejectedValue(new AssessmentInvalidTransitionError());
    findAssessmentByIdMock
      .mockResolvedValueOnce(SIMULATION_IN_PROGRESS_ROW)
      .mockResolvedValueOnce({
        ...SIMULATION_IN_PROGRESS_ROW,
        status: AssessmentStatus.Cancelled,
      });

    await expect(
      collectAssessment({
        assessmentId: ASSESSMENT_ID,
        reason: AssessmentCollectionReason.Submitted,
      }),
    ).rejects.toBeInstanceOf(AssessmentInvalidTransitionError);
  });
});
