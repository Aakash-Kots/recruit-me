import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  INNGEST_EVENT_ASSESSMENT_PROVISION,
  INNGEST_EVENT_ASSESSMENT_START_WINDOW_OPENED,
} from "@/lib/constants/inngest-events";
import {
  AssessmentClockState,
  AssessmentFormat,
  AssessmentKind,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { CaptureScopeKind } from "@/lib/enums/capture";
import {
  SimulationCallRecordingConsentVersion,
  SimulationDisclosureVersion,
} from "@/lib/enums/simulations";
import {
  AssessmentInvalidTransitionError,
  AssessmentInvitationExpiredError,
} from "@/lib/errors/assessments";
import { AssessmentRecordingConsentRequiredError } from "@/lib/errors/assessment-recordings";
import { acceptAssessment } from "@/server/services/assessments/accept-assessment";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
  toWhereParams,
  withRecordedTransaction,
} from "../_recording-database";

const {
  lockAssessmentForCandidateMock,
  readAssessmentClockMock,
  inngestSendMock,
} = vi.hoisted(() => ({
  lockAssessmentForCandidateMock: vi.fn(),
  readAssessmentClockMock: vi.fn(),
  inngestSendMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/assessments/helpers", () => ({
  lockAssessmentForCandidate: lockAssessmentForCandidateMock,
  readAssessmentClock: readAssessmentClockMock,
}));
vi.mock("@/server/inngest", () => ({ inngest: { send: inngestSendMock } }));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AcceptInput = {
  acknowledgedRecording: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const USER_ID = "usr_candidate";
const ASSESSMENT_ID = "asm_simulation";
const REQUESTED_AT = new Date("2026-09-20T10:15:00.000Z");
// 72 hours from the accept, rounded up to the hour in UTC.
const EXPECTED_START_BY = new Date("2026-09-23T11:00:00.000Z");

const ON_TIME_CLOCK = {
  clock: AssessmentClockState.OnTime,
  invitation: {
    expiresAt: new Date("2026-09-27T09:00:00.000Z"),
    timeZone: "UTC",
  },
};

const INVITED_SIMULATION = {
  id: ASSESSMENT_ID,
  organizationId: "org_1",
  roleAssessmentId: "ra_simulation",
  candidateProfileId: "cand_without_github",
  status: AssessmentStatus.Invited,
  kind: AssessmentKind.Simulation,
  environment: null,
  format: AssessmentFormat.Timed,
  timeLimitMinutes: 20,
  startWindowHours: 72,
  screenRecordingRequired: false,
  dueAt: null,
  followUpQuestions: null,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Every guarded update lands and returns the moved row; nothing else should be read.
function accept({ acknowledgedRecording }: AcceptInput) {
  const recording = createRecordingDatabase((query: RecordedQuery) =>
    query.operation === RecordedOperation.Update
      ? [{ ...INVITED_SIMULATION, ...query.set }]
      : [],
  );
  const result = acceptAssessment({
    userId: USER_ID,
    assessmentId: ASSESSMENT_ID,
    acknowledgedRecording,
    requestedAt: REQUESTED_AT,
    database: withRecordedTransaction(recording.database),
  });
  return { result, queries: recording.queries };
}

function updatesOf(queries: RecordedQuery[]): RecordedQuery[] {
  return queries.filter(
    (query) => query.operation === RecordedOperation.Update,
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("acceptAssessment on a job simulation", () => {
  beforeEach(() => {
    lockAssessmentForCandidateMock
      .mockReset()
      .mockResolvedValue(INVITED_SIMULATION);
    readAssessmentClockMock.mockReset().mockResolvedValue(ON_TIME_CLOCK);
    inngestSendMock.mockReset().mockResolvedValue(undefined);
  });

  test("never reads a GitHub link: the only queries are the two status moves and the scope", async () => {
    const { result, queries } = accept({ acknowledgedRecording: true });

    await expect(result).resolves.toBeUndefined();
    expect(queries().map((query) => query.operation)).toEqual([
      RecordedOperation.Update,
      RecordedOperation.Insert,
      RecordedOperation.Update,
    ]);
    expect(queries().some((query) => query.table === "github_account")).toBe(
      false,
    );
  });

  test("refuses without the call recording consent, writing and sending nothing", async () => {
    const { result, queries } = accept({ acknowledgedRecording: false });

    await expect(result).rejects.toBeInstanceOf(
      AssessmentRecordingConsentRequiredError,
    );
    expect(queries()).toEqual([]);
    expect(readAssessmentClockMock).not.toHaveBeenCalled();
    expect(inngestSendMock).not.toHaveBeenCalled();
  });

  test("moves invited to accepted with the start-by, disclosure V2 and call consent V2", async () => {
    const { result, queries } = accept({ acknowledgedRecording: true });

    await result;
    const [accepted] = updatesOf(queries());
    expect(accepted?.table).toBe("assessment");
    expect(accepted?.set).toEqual({
      status: AssessmentStatus.Accepted,
      acceptedAt: REQUESTED_AT,
      dueAt: null,
      startBy: EXPECTED_START_BY,
      disclosureVersion: SimulationDisclosureVersion.V2,
      recordingConsentVersion: SimulationCallRecordingConsentVersion.V2,
      recordingConsentedAt: REQUESTED_AT,
    });
    expect(accepted && toWhereParams(accepted)).toEqual([
      ASSESSMENT_ID,
      AssessmentStatus.Invited,
    ]);
  });

  test("opens the capture scope at the accept, from the accepted row", async () => {
    const { result, queries } = accept({ acknowledgedRecording: true });

    await result;
    const scope = queries().find((query) => query.table === "capture_scope");
    expect(scope?.values).toEqual([
      {
        kind: CaptureScopeKind.Assessment,
        assessmentId: ASSESSMENT_ID,
        followUpId: null,
        organizationId: "org_1",
        candidateProfileId: "cand_without_github",
        roleAssessmentId: "ra_simulation",
        disclosureVersion: SimulationDisclosureVersion.V2,
        recordingConsentVersion: SimulationCallRecordingConsentVersion.V2,
        startedAt: REQUESTED_AT,
        endedAt: null,
      },
    ]);
  });

  test("then moves accepted straight to ready, with nothing to provision", async () => {
    const { result, queries } = accept({ acknowledgedRecording: true });

    await result;
    const [, ready] = updatesOf(queries());
    expect(ready?.set).toEqual({ status: AssessmentStatus.Ready });
    expect(ready && toWhereParams(ready)).toEqual([
      ASSESSMENT_ID,
      AssessmentStatus.Accepted,
    ]);
  });

  test("sends only the start-window event, never a provision", async () => {
    const { result } = accept({ acknowledgedRecording: true });

    await result;
    expect(inngestSendMock).toHaveBeenCalledTimes(1);
    expect(inngestSendMock).toHaveBeenCalledWith([
      {
        id: `assessment-start-window-${ASSESSMENT_ID}`,
        name: INNGEST_EVENT_ASSESSMENT_START_WINDOW_OPENED,
        data: {
          assessmentId: ASSESSMENT_ID,
          startBy: EXPECTED_START_BY.toISOString(),
        },
      },
    ]);
    const [events] = inngestSendMock.mock.calls[0] ?? [];
    expect(events).not.toContainEqual(
      expect.objectContaining({ name: INNGEST_EVENT_ASSESSMENT_PROVISION }),
    );
  });

  test("refuses an expired invitation before writing", async () => {
    readAssessmentClockMock.mockResolvedValue({
      ...ON_TIME_CLOCK,
      clock: AssessmentClockState.InvitationExpired,
    });
    const { result, queries } = accept({ acknowledgedRecording: true });

    await expect(result).rejects.toBeInstanceOf(
      AssessmentInvitationExpiredError,
    );
    expect(queries()).toEqual([]);
    expect(inngestSendMock).not.toHaveBeenCalled();
  });

  test("refuses a simulation that is no longer invited", async () => {
    lockAssessmentForCandidateMock.mockResolvedValue({
      ...INVITED_SIMULATION,
      status: AssessmentStatus.Ready,
    });
    const { result, queries } = accept({ acknowledgedRecording: true });

    await expect(result).rejects.toBeInstanceOf(
      AssessmentInvalidTransitionError,
    );
    expect(queries()).toEqual([]);
    expect(inngestSendMock).not.toHaveBeenCalled();
  });
});
