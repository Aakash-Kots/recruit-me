import { addMinutes } from "date-fns";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { INNGEST_EVENT_ASSESSMENT_STARTED } from "@/lib/constants/inngest-events";
import { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
import {
  AssessmentFormat,
  AssessmentKind,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import {
  AssessmentInvalidTransitionError,
  AssessmentStartWindowClosedError,
} from "@/lib/errors/assessments";
import { AssessmentRecordingNotLiveError } from "@/lib/errors/assessment-recordings";
import { startAssessment } from "@/server/services/assessments/start-assessment";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
  toWhereParams,
} from "../_recording-database";

const {
  findAssessmentForCandidateMock,
  findAssessmentGithubContextMock,
  isCandidateCollaboratorMock,
  createInstallationOctokitMock,
  findLiveRecordingMock,
  inngestSendMock,
} = vi.hoisted(() => ({
  findAssessmentForCandidateMock: vi.fn(),
  findAssessmentGithubContextMock: vi.fn(),
  isCandidateCollaboratorMock: vi.fn(),
  createInstallationOctokitMock: vi.fn(),
  findLiveRecordingMock: vi.fn(),
  inngestSendMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/assessments/helpers", () => ({
  findAssessmentForCandidate: findAssessmentForCandidateMock,
  findAssessmentGithubContext: findAssessmentGithubContextMock,
  isCandidateCollaborator: isCandidateCollaboratorMock,
}));
vi.mock("@/server/github/app-auth", () => ({
  createInstallationOctokit: createInstallationOctokitMock,
}));
vi.mock("@/server/services/assessment-recordings/helpers", () => ({
  findLiveRecording: findLiveRecordingMock,
}));
vi.mock("@/server/inngest", () => ({ inngest: { send: inngestSendMock } }));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StartInput = {
  /** Whether the guarded update finds the row still ready. */
  updateLands: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const USER_ID = "usr_candidate";
const ASSESSMENT_ID = "asm_simulation";
const TIME_LIMIT_MINUTES = 20;
const NOW = new Date("2026-10-01T09:00:00.000Z");
const START_BY = new Date("2026-10-02T09:00:00.000Z");

const READY_SIMULATION = {
  status: AssessmentStatus.Ready,
  kind: AssessmentKind.Simulation,
  environment: null,
  format: AssessmentFormat.Timed,
  startBy: START_BY,
  timeLimitMinutes: TIME_LIMIT_MINUTES,
  startedAt: null,
  dueAt: null,
  screenRecordingRequired: true,
};

const LIVE_TAKE = { id: "rec_live" };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A lost update returns no row, then the id lookup finds it, as a taken move does.
function start({ updateLands }: StartInput) {
  const recording = createRecordingDatabase((query: RecordedQuery) => {
    if (query.operation === RecordedOperation.Update) {
      return updateLands ? [{ id: ASSESSMENT_ID }] : [];
    }
    if (query.operation === RecordedOperation.Select)
      return [{ id: ASSESSMENT_ID }];
    return [];
  });
  const result = startAssessment({
    userId: USER_ID,
    assessmentId: ASSESSMENT_ID,
    requestedAt: NOW,
    database: recording.database,
  });
  return { result, queries: recording.queries };
}

function expectNoGithub() {
  expect(findAssessmentGithubContextMock).not.toHaveBeenCalled();
  expect(createInstallationOctokitMock).not.toHaveBeenCalled();
  expect(isCandidateCollaboratorMock).not.toHaveBeenCalled();
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("startAssessment on a job simulation", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    findAssessmentForCandidateMock
      .mockReset()
      .mockResolvedValue(READY_SIMULATION);
    findAssessmentGithubContextMock.mockReset();
    isCandidateCollaboratorMock.mockReset();
    createInstallationOctokitMock.mockReset();
    findLiveRecordingMock.mockReset().mockResolvedValue(LIVE_TAKE);
    inngestSendMock.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("moves ready to in progress, due the time limit from now, without GitHub", async () => {
    const dueAt = addMinutes(NOW, TIME_LIMIT_MINUTES);
    const { result, queries } = start({ updateLands: true });

    await expect(result).resolves.toEqual({ startedAt: NOW, dueAt });
    const [update] = queries();
    expect(queries()).toHaveLength(1);
    expect(update?.set).toEqual({
      status: AssessmentStatus.InProgress,
      startedAt: NOW,
      dueAt,
    });
    expect(update && toWhereParams(update)).toEqual([
      ASSESSMENT_ID,
      AssessmentStatus.Ready,
    ]);
    expectNoGithub();
  });

  test("reads the live work-session take before starting", async () => {
    const { result } = start({ updateLands: true });

    await result;
    expect(findLiveRecordingMock).toHaveBeenCalledWith(
      expect.objectContaining({
        assessmentId: ASSESSMENT_ID,
        kind: AssessmentRecordingKind.WorkSession,
      }),
    );
  });

  test("refuses without a live take, writing and sending nothing", async () => {
    findLiveRecordingMock.mockResolvedValue(null);
    const { result, queries } = start({ updateLands: true });

    await expect(result).rejects.toBeInstanceOf(
      AssessmentRecordingNotLiveError,
    );
    expect(queries()).toEqual([]);
    expect(inngestSendMock).not.toHaveBeenCalled();
  });

  test("a legacy attempt that never recorded starts without reading a take", async () => {
    findAssessmentForCandidateMock.mockResolvedValue({
      ...READY_SIMULATION,
      screenRecordingRequired: false,
    });
    const { result } = start({ updateLands: true });

    await expect(result).resolves.toMatchObject({ startedAt: NOW });
    expect(findLiveRecordingMock).not.toHaveBeenCalled();
  });

  test("sends the assessment-started event carrying the due date", async () => {
    const { result } = start({ updateLands: true });

    await result;
    expect(inngestSendMock).toHaveBeenCalledTimes(1);
    expect(inngestSendMock).toHaveBeenCalledWith({
      id: `assessment-started-${ASSESSMENT_ID}`,
      name: INNGEST_EVENT_ASSESSMENT_STARTED,
      data: {
        assessmentId: ASSESSMENT_ID,
        dueAt: addMinutes(NOW, TIME_LIMIT_MINUTES).toISOString(),
      },
    });
  });

  test("refuses once the start window has closed, writing and sending nothing", async () => {
    findAssessmentForCandidateMock.mockResolvedValue({
      ...READY_SIMULATION,
      startBy: new Date("2026-10-01T08:59:59.000Z"),
    });
    const { result, queries } = start({ updateLands: true });

    await expect(result).rejects.toBeInstanceOf(
      AssessmentStartWindowClosedError,
    );
    expect(queries()).toEqual([]);
    expect(inngestSendMock).not.toHaveBeenCalled();
    expectNoGithub();
  });

  test("refuses at the exact start-by instant", async () => {
    findAssessmentForCandidateMock.mockResolvedValue({
      ...READY_SIMULATION,
      startBy: NOW,
    });
    const { result } = start({ updateLands: true });

    await expect(result).rejects.toBeInstanceOf(
      AssessmentStartWindowClosedError,
    );
  });

  test("a second Start returns the running clock without writing", async () => {
    const running = {
      ...READY_SIMULATION,
      status: AssessmentStatus.InProgress,
      startedAt: new Date("2026-10-01T08:50:00.000Z"),
      dueAt: new Date("2026-10-01T09:10:00.000Z"),
    };
    findAssessmentForCandidateMock.mockResolvedValue(running);
    const { result, queries } = start({ updateLands: true });

    await expect(result).resolves.toEqual({
      startedAt: running.startedAt,
      dueAt: running.dueAt,
    });
    expect(queries()).toEqual([]);
    expect(inngestSendMock).not.toHaveBeenCalled();
  });

  test("refuses a simulation that is only accepted", async () => {
    findAssessmentForCandidateMock.mockResolvedValue({
      ...READY_SIMULATION,
      status: AssessmentStatus.Accepted,
    });
    const { result, queries } = start({ updateLands: true });

    await expect(result).rejects.toBeInstanceOf(
      AssessmentInvalidTransitionError,
    );
    expect(queries()).toEqual([]);
  });

  test("losing the race to the start-window expiry refuses and sends no collaborator downgrade", async () => {
    findAssessmentForCandidateMock
      .mockResolvedValueOnce(READY_SIMULATION)
      .mockResolvedValueOnce({
        ...READY_SIMULATION,
        status: AssessmentStatus.Expired,
      });
    const { result } = start({ updateLands: false });

    await expect(result).rejects.toBeInstanceOf(
      AssessmentStartWindowClosedError,
    );
    expect(inngestSendMock).not.toHaveBeenCalled();
  });
});
