import { beforeEach, describe, expect, test, vi } from "vitest";
import { CAPTURE_QUERY_MAX_KEYS } from "@/lib/constants/capture";
import {
  AssessmentEvalSettleReason,
  EvalCitationKind,
} from "@/lib/enums/assessment-evals";
import { RecordingObservationItem } from "@/lib/enums/capture";
import {
  CaptureEvidenceResolutionKind,
  ResolvedEvidenceKind,
} from "@/lib/enums/capture-query";
import { CaptureQueryTooManyKeysError } from "@/lib/errors/capture";
import type { CaptureView } from "@/lib/types/capture-query";
import { resolveAssessmentEvidence } from "@/server/services/assessment-activity/resolve-assessment-evidence";
import { readRecordingEvalStamp } from "@/server/services/assessment-evals/read-recording-eval-stamp";
import { loadCaptureBodies } from "@/server/services/capture/load-capture-bodies";
import { resolveEvidence } from "@/server/services/capture-query/resolve-evidence";
import {
  OBSERVATION_RUN,
  observation,
  observationId,
  session,
  SESSION_ID,
  stepValue,
  toCaptureView,
  turn,
} from "./_capture-view-fixtures";

vi.mock("@/env", () => ({ env: {} }));
vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/capture/load-capture-bodies", () => ({
  loadCaptureBodies: vi.fn(),
}));
vi.mock("@/server/services/assessment-evals/read-recording-eval-stamp", () => ({
  readRecordingEvalStamp: vi.fn(),
}));
vi.mock(
  "@/server/services/assessment-activity/resolve-assessment-evidence",
  () => ({ resolveAssessmentEvidence: vi.fn() }),
);

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STEP_KEY = `O:${observationId(1)}`;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One turn and one on-screen step. */
async function toEvidenceView(): Promise<CaptureView> {
  return toCaptureView(
    {
      sessions: [session({ id: SESSION_ID })],
      turns: [turn({ id: "t1", start: 0, end: 60 })],
    },
    {
      annotations: [
        observation({
          id: observationId(1),
          start: 10,
          end: 20,
          value: stepValue("reads the limiter"),
        }),
      ],
      annotationRuns: [OBSERVATION_RUN],
    },
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveEvidence", () => {
  beforeEach(() => {
    vi.mocked(loadCaptureBodies).mockReset().mockResolvedValue(new Map());
    vi.mocked(readRecordingEvalStamp)
      .mockReset()
      .mockResolvedValue({ isStamped: true, settleReason: null });
    vi.mocked(resolveAssessmentEvidence)
      .mockReset()
      .mockImplementation(async ({ keys }) =>
        keys.map((key) => ({ kind: EvalCitationKind.Unresolved, key })),
      );
  });

  test("more keys than one call resolves are refused", async () => {
    const keys = Array.from(
      { length: CAPTURE_QUERY_MAX_KEYS + 1 },
      (_, index) => `E:${index}`,
    );

    await expect(
      resolveEvidence({ view: await toEvidenceView(), keys }),
    ).rejects.toThrow(CaptureQueryTooManyKeysError);
  });

  test("keys the view can't answer go to the legacy resolver once, in key order", async () => {
    const view = await toEvidenceView();

    const resolved = await resolveEvidence({
      view,
      keys: ["P:7", "E:t1", "E:gone"],
    });

    expect(resolveAssessmentEvidence).toHaveBeenCalledTimes(1);
    expect(resolveAssessmentEvidence).toHaveBeenCalledWith(
      expect.objectContaining({
        assessmentId: view.meta.assessmentId,
        keys: ["P:7", "E:gone"],
      }),
    );
    expect(resolved.map(({ kind }) => kind)).toEqual([
      ResolvedEvidenceKind.Legacy,
      ResolvedEvidenceKind.Capture,
      ResolvedEvidenceKind.Legacy,
    ]);
    expect(resolved[1]?.resolution.kind).toBe(
      CaptureEvidenceResolutionKind.Turn,
    );
  });

  test("the legacy resolver isn't called when the view answers every key", async () => {
    await resolveEvidence({ view: await toEvidenceView(), keys: ["E:t1"] });

    expect(resolveAssessmentEvidence).not.toHaveBeenCalled();
    expect(readRecordingEvalStamp).not.toHaveBeenCalled();
  });

  test("an observation loses its watch time once the footage is deleted", async () => {
    vi.mocked(readRecordingEvalStamp).mockResolvedValue({
      isStamped: true,
      settleReason: AssessmentEvalSettleReason.FootageDeleted,
    });

    const [resolved] = await resolveEvidence({
      view: await toEvidenceView(),
      keys: [STEP_KEY],
    });

    expect(resolved).toEqual({
      kind: ResolvedEvidenceKind.Capture,
      resolution: expect.objectContaining({
        kind: CaptureEvidenceResolutionKind.Observation,
        item: RecordingObservationItem.Step,
        watchAt: null,
      }),
    });
  });
});
