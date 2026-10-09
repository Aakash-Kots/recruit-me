import { beforeEach, describe, expect, test, vi } from "vitest";
import { AssessmentEvalSettleReason } from "@/lib/enums/assessment-evals";
import { AssessmentFormat } from "@/lib/enums/assessments";
import { IncidentRecordingStatus } from "@/lib/enums/eval-incidents";
import { toIncidentWindow } from "@/lib/helpers/eval-incidents/incident-clips";
import type {
  IncidentRecordingWrite,
  IncidentWindowPlan,
} from "@/lib/types/eval-incidents";
import { at } from "../capture-query/_capture-view-fixtures";
import {
  agentFailureEvidence,
  storedIncident,
  testTamperingEvidence,
  toIncidentRecord,
} from "./_incident-fixtures";

const {
  checkRecordingObservationFootage,
  loadIncidentWindows,
  setIncidentRecording,
} = vi.hoisted(() => ({
  checkRecordingObservationFootage: vi.fn(),
  loadIncidentWindows: vi.fn(),
  setIncidentRecording: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock(
  "@/server/services/capture-annotations/check-recording-observation-footage",
  () => ({ checkRecordingObservationFootage }),
);
vi.mock("@/server/services/eval-incidents/helpers", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/server/services/eval-incidents/helpers")
  >()),
  loadIncidentWindows,
}));
vi.mock("@/server/services/eval-incidents/set-incident-recording", () => ({
  setIncidentRecording,
}));

const { checkIncidentFootage } = await import(
  "@/server/services/eval-incidents/check-incident-footage"
);

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CHECK_INPUT = { runId: "run_1", attempt: 1, sessionRecordId: "record_1" };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Two incidents of an attempt in the given format. */
async function loadPlan(format: AssessmentFormat): Promise<IncidentWindowPlan> {
  const base = await toIncidentRecord({});
  const record = { ...base, meta: { ...base.meta, format } };
  const incidents = [
    storedIncident({ key: "X1", start: 10, evidence: agentFailureEvidence() }),
    storedIncident({ key: "X2", start: 300, evidence: testTamperingEvidence() }),
  ];
  return {
    incidents,
    record,
    metrics: {},
    windows: incidents.map((incident) => toIncidentWindow({ incident, record })),
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("checkIncidentFootage", () => {
  beforeEach(() => {
    checkRecordingObservationFootage.mockReset();
    loadIncidentWindows.mockReset();
    setIncidentRecording.mockReset();
  });

  test("an attempt with footage is observable and writes nothing", async () => {
    loadIncidentWindows.mockResolvedValue(await loadPlan(AssessmentFormat.Timed));
    checkRecordingObservationFootage.mockResolvedValue(null);

    expect(await checkIncidentFootage(CHECK_INPUT)).toEqual({
      isObservable: true,
    });
    expect(setIncidentRecording).not.toHaveBeenCalled();
  });

  test("a take-home is unavailable on every incident without reading the stamp", async () => {
    loadIncidentWindows.mockResolvedValue(
      await loadPlan(AssessmentFormat.TakeHome),
    );

    expect(await checkIncidentFootage(CHECK_INPUT)).toEqual({
      isObservable: false,
    });
    expect(checkRecordingObservationFootage).not.toHaveBeenCalled();
    expect(setIncidentRecording.mock.calls[0]?.[0].recordings).toEqual([
      {
        key: "X1",
        recording: {
          windowStart: at(10).toISOString(),
          windowEnd: at(190).toISOString(),
          windowCapped: false,
          inUnrecordedStretch: false,
          status: IncidentRecordingStatus.Unavailable,
          reason: AssessmentEvalSettleReason.TakeHome,
        },
      },
      {
        key: "X2",
        recording: {
          windowStart: at(300).toISOString(),
          windowEnd: at(480).toISOString(),
          windowCapped: false,
          inUnrecordedStretch: false,
          status: IncidentRecordingStatus.Unavailable,
          reason: AssessmentEvalSettleReason.TakeHome,
        },
      },
    ]);
  });

  test("a timed attempt with no footage is unavailable for the stamp's reason", async () => {
    loadIncidentWindows.mockResolvedValue(await loadPlan(AssessmentFormat.Timed));
    checkRecordingObservationFootage.mockResolvedValue(
      AssessmentEvalSettleReason.NoRecording,
    );

    expect(await checkIncidentFootage(CHECK_INPUT)).toEqual({
      isObservable: false,
    });
    expect(
      setIncidentRecording.mock.calls[0]?.[0].recordings.map(
        (write: IncidentRecordingWrite) => write.recording,
      ),
    ).toEqual([
      expect.objectContaining({
        status: IncidentRecordingStatus.Unavailable,
        reason: AssessmentEvalSettleReason.NoRecording,
      }),
      expect.objectContaining({
        status: IncidentRecordingStatus.Unavailable,
        reason: AssessmentEvalSettleReason.NoRecording,
      }),
    ]);
  });
});
