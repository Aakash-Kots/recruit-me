import { addMilliseconds } from "date-fns";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ASSESSMENT_RECORDING_UPLOAD_GRACE_MS } from "@/lib/constants/assessment-recordings";
import { INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZE } from "@/lib/constants/inngest-events";
import {
  AssessmentCollectionReason,
  AssessmentFormat,
  AssessmentKind,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { AssessmentInvalidTransitionError } from "@/lib/errors/assessments";
import { collectAssessment } from "@/server/services/assessments/collect-assessment";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
  toWhereParams,
} from "../_recording-database";

const {
  findAssessmentByIdMock,
  findAssessmentGithubContextMock,
  createInstallationOctokitMock,
  openFollowUpMock,
  findFollowUpByAssessmentIdMock,
  inngestSendMock,
} = vi.hoisted(() => ({
  findAssessmentByIdMock: vi.fn(),
  findAssessmentGithubContextMock: vi.fn(),
  createInstallationOctokitMock: vi.fn(),
  openFollowUpMock: vi.fn(),
  findFollowUpByAssessmentIdMock: vi.fn(),
  inngestSendMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/assessments/helpers", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/server/services/assessments/helpers")
  >()),
  findAssessmentById: findAssessmentByIdMock,
  findAssessmentGithubContext: findAssessmentGithubContextMock,
}));
vi.mock("@/server/github/app-auth", () => ({
  createInstallationOctokit: createInstallationOctokitMock,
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

type SimulationRowInput = {
  status: AssessmentStatus;
  /** False only for a legacy attempt issued before simulations recorded the screen. */
  screenRecordingRequired?: boolean;
  submittedAt?: Date | null;
  collectionReason?: AssessmentCollectionReason | null;
};

type SimulationRow = {
  status: AssessmentStatus;
  kind: AssessmentKind;
  environment: null;
  format: AssessmentFormat;
  screenRecordingRequired: boolean;
  submittedAt: Date | null;
  submissionHeadSha: null;
  collectionReason: AssessmentCollectionReason | null;
};

type CollectInput = {
  /** The row as stored: the guarded update lands only while it is in progress. */
  stored: SimulationRow;
  reason: AssessmentCollectionReason;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_simulation";
const NOW = new Date("2026-10-01T09:20:00.000Z");
const EARLIER_SUBMITTED_AT = new Date("2026-10-01T09:15:00.000Z");

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildSimulationRow({
  status,
  screenRecordingRequired = true,
  submittedAt = null,
  collectionReason = null,
}: SimulationRowInput): SimulationRow {
  return {
    status,
    kind: AssessmentKind.Simulation,
    environment: null,
    format: AssessmentFormat.Timed,
    screenRecordingRequired,
    submittedAt,
    submissionHeadSha: null,
    collectionReason,
  };
}

// The update is scoped to `status = in_progress`, so a row elsewhere matches no
// row, and the follow-up id lookup finds it, as a taken move does.
function collect({ stored, reason }: CollectInput) {
  findAssessmentByIdMock.mockResolvedValue(stored);
  const recording = createRecordingDatabase((query: RecordedQuery) => {
    if (query.operation === RecordedOperation.Update) {
      return stored.status === AssessmentStatus.InProgress
        ? [{ id: ASSESSMENT_ID }]
        : [];
    }
    if (query.operation === RecordedOperation.Select)
      return [{ id: ASSESSMENT_ID }];
    return [];
  });
  const result = collectAssessment({
    assessmentId: ASSESSMENT_ID,
    reason,
    database: recording.database,
  });
  return { result, queries: recording.queries };
}

function expectCodeMachineryUntouched() {
  expect(findAssessmentGithubContextMock).not.toHaveBeenCalled();
  expect(createInstallationOctokitMock).not.toHaveBeenCalled();
  expect(openFollowUpMock).not.toHaveBeenCalled();
  expect(findFollowUpByAssessmentIdMock).not.toHaveBeenCalled();
}

function finalizeEventFor(submittedAt: Date) {
  return {
    id: `assessment-recording-finalize-${ASSESSMENT_ID}`,
    name: INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZE,
    data: {
      assessmentId: ASSESSMENT_ID,
      finalizeAt: addMilliseconds(
        submittedAt,
        ASSESSMENT_RECORDING_UPLOAD_GRACE_MS,
      ).toISOString(),
    },
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("collectAssessment on a job simulation", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    findAssessmentByIdMock.mockReset();
    findAssessmentGithubContextMock.mockReset();
    createInstallationOctokitMock.mockReset();
    openFollowUpMock.mockReset();
    findFollowUpByAssessmentIdMock.mockReset();
    inngestSendMock.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test.each([
    ["the candidate's submit", AssessmentCollectionReason.Submitted],
    ["the deadline job", AssessmentCollectionReason.TimeExpired],
  ])(
    "collected by %s moves in progress to submitted with that reason",
    async (_who, reason) => {
      const { result, queries } = collect({
        stored: buildSimulationRow({ status: AssessmentStatus.InProgress }),
        reason,
      });

      await expect(result).resolves.toEqual({
        submittedAt: NOW,
        submissionHeadSha: null,
        collectionReason: reason,
      });
      const [update] = queries();
      // The guarded move, ending its capture scope, then any call still live.
      expect(queries().map((query) => query.table)).toEqual([
        "assessment",
        "capture_scope",
        "simulation_conversation",
      ]);
      expect(update?.table).toBe("assessment");
      expect(update?.set).toEqual({
        status: AssessmentStatus.Submitted,
        submittedAt: NOW,
        collectionReason: reason,
      });
      expect(update && toWhereParams(update)).toEqual([
        ASSESSMENT_ID,
        AssessmentStatus.InProgress,
      ]);
    },
  );

  test("needs no head commit and touches no repository or follow-up", async () => {
    const { result, queries } = collect({
      stored: buildSimulationRow({ status: AssessmentStatus.InProgress }),
      reason: AssessmentCollectionReason.Submitted,
    });

    await result;
    expect(queries()[0]?.set).not.toHaveProperty("submissionHeadSha");
    expectCodeMachineryUntouched();
  });

  test("finalizes the screen and camera recording once the upload grace runs out", async () => {
    const { result } = collect({
      stored: buildSimulationRow({ status: AssessmentStatus.InProgress }),
      reason: AssessmentCollectionReason.TimeExpired,
    });

    await result;
    expect(inngestSendMock).toHaveBeenCalledTimes(1);
    expect(inngestSendMock).toHaveBeenCalledWith(finalizeEventFor(NOW));
  });

  test("a lost race re-sends the finalize from the winner's submission", async () => {
    const { result } = collect({
      stored: buildSimulationRow({
        status: AssessmentStatus.Submitted,
        submittedAt: EARLIER_SUBMITTED_AT,
        collectionReason: AssessmentCollectionReason.Submitted,
      }),
      reason: AssessmentCollectionReason.TimeExpired,
    });

    await result;
    expect(inngestSendMock).toHaveBeenCalledTimes(1);
    expect(inngestSendMock).toHaveBeenCalledWith(
      finalizeEventFor(EARLIER_SUBMITTED_AT),
    );
  });

  test("a legacy attempt that never recorded sends nothing", async () => {
    const { result } = collect({
      stored: buildSimulationRow({
        status: AssessmentStatus.InProgress,
        screenRecordingRequired: false,
      }),
      reason: AssessmentCollectionReason.Submitted,
    });

    await result;
    expect(inngestSendMock).not.toHaveBeenCalled();
  });

  test.each([AssessmentStatus.Submitted, AssessmentStatus.Completed])(
    "an already %s simulation returns its existing result and changes nothing",
    async (status) => {
      const { result, queries } = collect({
        stored: buildSimulationRow({
          status,
          submittedAt: EARLIER_SUBMITTED_AT,
          collectionReason: AssessmentCollectionReason.TimeExpired,
        }),
        reason: AssessmentCollectionReason.Submitted,
      });

      await expect(result).resolves.toEqual({
        submittedAt: EARLIER_SUBMITTED_AT,
        submissionHeadSha: null,
        collectionReason: AssessmentCollectionReason.TimeExpired,
      });
      // Only the guarded attempt and the id lookup ran; the update matched no row.
      expect(queries().map((query) => query.operation)).toEqual([
        RecordedOperation.Update,
        RecordedOperation.Select,
      ]);
      expectCodeMachineryUntouched();
    },
  );

  test("a collected row submitted before reasons were stored reads as a submit", async () => {
    const { result } = collect({
      stored: buildSimulationRow({
        status: AssessmentStatus.Submitted,
        submittedAt: EARLIER_SUBMITTED_AT,
      }),
      reason: AssessmentCollectionReason.TimeExpired,
    });

    await expect(result).resolves.toMatchObject({
      collectionReason: AssessmentCollectionReason.Submitted,
    });
  });

  test.each([
    AssessmentStatus.Cancelled,
    AssessmentStatus.Expired,
    AssessmentStatus.Ready,
  ])("refuses a simulation that is %s", async (status) => {
    const { result } = collect({
      stored: buildSimulationRow({ status }),
      reason: AssessmentCollectionReason.TimeExpired,
    });

    await expect(result).rejects.toBeInstanceOf(
      AssessmentInvalidTransitionError,
    );
    expect(inngestSendMock).not.toHaveBeenCalled();
  });
});
