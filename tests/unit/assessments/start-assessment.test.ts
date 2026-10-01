import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  INNGEST_EVENT_ASSESSMENT_COLLABORATOR_DOWNGRADE,
  INNGEST_EVENT_ASSESSMENT_STARTED,
} from "@/lib/constants/inngest-events";
import { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
import {
  AssessmentEnvironment,
  AssessmentKind,
  AssessmentRepositoryStatus,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import {
  AssessmentCollaboratorPendingError,
  AssessmentInvalidTransitionError,
  AssessmentProvisioningError,
  AssessmentStartWindowClosedError,
} from "@/lib/errors/assessments";
import { AssessmentRecordingNotLiveError } from "@/lib/errors/assessment-recordings";
import { startAssessment } from "@/server/services/assessments/start-assessment";

const {
  findAssessmentForCandidateMock,
  findAssessmentGithubContextMock,
  isCandidateCollaboratorMock,
  addCollaboratorMock,
  transitionAssessmentMock,
  inngestSendMock,
  findLiveRecordingMock,
} = vi.hoisted(() => ({
  findAssessmentForCandidateMock: vi.fn(),
  findAssessmentGithubContextMock: vi.fn(),
  isCandidateCollaboratorMock: vi.fn(),
  addCollaboratorMock: vi.fn(),
  transitionAssessmentMock: vi.fn(),
  inngestSendMock: vi.fn(),
  findLiveRecordingMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/assessments/helpers", () => ({
  findAssessmentForCandidate: findAssessmentForCandidateMock,
  findAssessmentGithubContext: findAssessmentGithubContextMock,
  isCandidateCollaborator: isCandidateCollaboratorMock,
}));
vi.mock("@/server/github/app-auth", () => ({
  createInstallationOctokit: async () => ({
    repos: { addCollaborator: addCollaboratorMock },
  }),
}));
vi.mock("@/server/services/assessments/transition-assessment", () => ({
  transitionAssessment: transitionAssessmentMock,
}));
vi.mock("@/server/inngest", () => ({ inngest: { send: inngestSendMock } }));
vi.mock("@/server/services/assessment-recordings/helpers", () => ({
  findLiveRecording: findLiveRecordingMock,
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const USER_ID = "usr_candidate";
const ASSESSMENT_ID = "asm_1";
const TIME_LIMIT_MINUTES = 90;
const START_BY = new Date("2099-01-01T00:00:00.000Z");
const REQUESTED_AT = new Date("2026-10-01T09:00:00.000Z");

const READY_ROW = {
  status: AssessmentStatus.Ready,
  kind: AssessmentKind.Code,
  environment: AssessmentEnvironment.Local,
  startBy: START_BY,
  timeLimitMinutes: TIME_LIMIT_MINUTES,
  startedAt: null,
  dueAt: null,
  screenRecordingRequired: false,
};

const RECORDING_READY_ROW = { ...READY_ROW, screenRecordingRequired: true };

const STARTED_ROW = {
  status: AssessmentStatus.InProgress,
  kind: AssessmentKind.Code,
  environment: AssessmentEnvironment.Local,
  startBy: START_BY,
  timeLimitMinutes: TIME_LIMIT_MINUTES,
  startedAt: new Date("2026-10-01T09:00:01.000Z"),
  dueAt: new Date("2026-10-01T10:30:01.000Z"),
  screenRecordingRequired: false,
};

const GITHUB_CONTEXT = {
  installationId: 42,
  repository: {
    fullName: "acme/backend-api-candidate",
    defaultBranch: "main",
    status: AssessmentRepositoryStatus.CollaboratorAccepted,
    candidateGithubLogin: "priya",
  },
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function startReadyAssessment() {
  return startAssessment({
    userId: USER_ID,
    assessmentId: ASSESSMENT_ID,
    requestedAt: REQUESTED_AT,
  });
}

function expectNoGithubCalls() {
  expect(isCandidateCollaboratorMock).not.toHaveBeenCalled();
  expect(addCollaboratorMock).not.toHaveBeenCalled();
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("startAssessment", () => {
  beforeEach(() => {
    findAssessmentForCandidateMock.mockReset().mockResolvedValue(READY_ROW);
    findAssessmentGithubContextMock
      .mockReset()
      .mockResolvedValue(GITHUB_CONTEXT);
    isCandidateCollaboratorMock.mockReset().mockResolvedValue(true);
    addCollaboratorMock.mockReset().mockResolvedValue({ status: 204 });
    transitionAssessmentMock.mockReset().mockResolvedValue({});
    inngestSendMock.mockReset().mockResolvedValue(undefined);
    findLiveRecordingMock.mockReset().mockResolvedValue(null);
  });

  test("upgrades to push, then starts a clock of exactly the time limit", async () => {
    const started = await startReadyAssessment();

    expect(addCollaboratorMock).toHaveBeenCalledWith({
      owner: "acme",
      repo: "backend-api-candidate",
      username: "priya",
      permission: "push",
    });
    expect(started.dueAt.getTime() - started.startedAt.getTime()).toBe(
      TIME_LIMIT_MINUTES * 60_000,
    );
    expect(transitionAssessmentMock).toHaveBeenCalledWith(
      expect.objectContaining({
        assessmentId: ASSESSMENT_ID,
        to: AssessmentStatus.InProgress,
        expectedFrom: AssessmentStatus.Ready,
        dueAt: started.dueAt,
        milestoneAt: started.startedAt,
      }),
    );
    expect(addCollaboratorMock.mock.invocationCallOrder[0]).toBeLessThan(
      transitionAssessmentMock.mock.invocationCallOrder[0] ?? 0,
    );
  });

  test("sends the started event carrying the due date", async () => {
    const started = await startReadyAssessment();

    expect(inngestSendMock).toHaveBeenCalledWith({
      id: `assessment-started-${ASSESSMENT_ID}`,
      name: INNGEST_EVENT_ASSESSMENT_STARTED,
      data: { assessmentId: ASSESSMENT_ID, dueAt: started.dueAt.toISOString() },
    });
  });

  test("a candidate GitHub does not list yet is refused before any upgrade", async () => {
    isCandidateCollaboratorMock.mockResolvedValue(false);

    await expect(startReadyAssessment()).rejects.toBeInstanceOf(
      AssessmentCollaboratorPendingError,
    );
    expect(addCollaboratorMock).not.toHaveBeenCalled();
    expect(transitionAssessmentMock).not.toHaveBeenCalled();
  });

  test("a closed window is refused without touching GitHub", async () => {
    await expect(
      startAssessment({
        userId: USER_ID,
        assessmentId: ASSESSMENT_ID,
        requestedAt: START_BY,
      }),
    ).rejects.toBeInstanceOf(AssessmentStartWindowClosedError);
    expectNoGithubCalls();
  });

  test("an invite not yet accepted is refused without touching GitHub", async () => {
    findAssessmentGithubContextMock.mockResolvedValue({
      ...GITHUB_CONTEXT,
      repository: {
        ...GITHUB_CONTEXT.repository,
        status: AssessmentRepositoryStatus.Provisioned,
      },
    });

    await expect(startReadyAssessment()).rejects.toBeInstanceOf(
      AssessmentCollaboratorPendingError,
    );
    expectNoGithubCalls();
  });

  test("a recording attempt with no live take is refused without touching GitHub", async () => {
    findAssessmentForCandidateMock.mockResolvedValue(RECORDING_READY_ROW);

    await expect(startReadyAssessment()).rejects.toBeInstanceOf(
      AssessmentRecordingNotLiveError,
    );
    expectNoGithubCalls();
    expect(transitionAssessmentMock).not.toHaveBeenCalled();
  });

  test("a recording attempt with a live take starts its clock", async () => {
    findAssessmentForCandidateMock.mockResolvedValue(RECORDING_READY_ROW);
    findLiveRecordingMock.mockResolvedValue({ id: "rec_1" });

    await startReadyAssessment();

    expect(findLiveRecordingMock).toHaveBeenCalledWith(
      expect.objectContaining({
        assessmentId: ASSESSMENT_ID,
        kind: AssessmentRecordingKind.WorkSession,
      }),
    );
    expect(transitionAssessmentMock).toHaveBeenCalledWith(
      expect.objectContaining({ to: AssessmentStatus.InProgress }),
    );
  });

  test("an attempt that does not record never looks for a take", async () => {
    await startReadyAssessment();

    expect(findLiveRecordingMock).not.toHaveBeenCalled();
  });

  test("a missing repository is a provisioning error", async () => {
    findAssessmentGithubContextMock.mockResolvedValue(null);

    await expect(startReadyAssessment()).rejects.toBeInstanceOf(
      AssessmentProvisioningError,
    );
    expectNoGithubCalls();
  });

  test("a second press on a started clock returns its times untouched", async () => {
    findAssessmentForCandidateMock.mockResolvedValue(STARTED_ROW);

    await expect(startReadyAssessment()).resolves.toEqual({
      startedAt: STARTED_ROW.startedAt,
      dueAt: STARTED_ROW.dueAt,
    });
    expectNoGithubCalls();
    expect(transitionAssessmentMock).not.toHaveBeenCalled();
  });

  test("losing to a concurrent Start returns the winner's times without rollback", async () => {
    transitionAssessmentMock.mockRejectedValue(
      new AssessmentInvalidTransitionError(),
    );
    findAssessmentForCandidateMock
      .mockResolvedValueOnce(READY_ROW)
      .mockResolvedValueOnce(STARTED_ROW);

    await expect(startReadyAssessment()).resolves.toEqual({
      startedAt: STARTED_ROW.startedAt,
      dueAt: STARTED_ROW.dueAt,
    });
    expect(inngestSendMock).not.toHaveBeenCalled();
  });

  test("losing to expiry downgrades the candidate and reports the closed window", async () => {
    transitionAssessmentMock.mockRejectedValue(
      new AssessmentInvalidTransitionError(),
    );
    findAssessmentForCandidateMock
      .mockResolvedValueOnce(READY_ROW)
      .mockResolvedValueOnce({
        ...READY_ROW,
        status: AssessmentStatus.Expired,
      });

    await expect(startReadyAssessment()).rejects.toBeInstanceOf(
      AssessmentStartWindowClosedError,
    );
    expect(inngestSendMock).toHaveBeenCalledWith({
      id: `assessment-downgrade-${ASSESSMENT_ID}-start-rollback`,
      name: INNGEST_EVENT_ASSESSMENT_COLLABORATOR_DOWNGRADE,
      data: { assessmentId: ASSESSMENT_ID },
    });
  });

  test("losing to a cancel downgrades the candidate and refuses the move", async () => {
    transitionAssessmentMock.mockRejectedValue(
      new AssessmentInvalidTransitionError(),
    );
    findAssessmentForCandidateMock
      .mockResolvedValueOnce(READY_ROW)
      .mockResolvedValueOnce({
        ...READY_ROW,
        status: AssessmentStatus.Cancelled,
      });

    await expect(startReadyAssessment()).rejects.toBeInstanceOf(
      AssessmentInvalidTransitionError,
    );
    expect(inngestSendMock).toHaveBeenCalledWith(
      expect.objectContaining({
        name: INNGEST_EVENT_ASSESSMENT_COLLABORATOR_DOWNGRADE,
      }),
    );
  });
});
