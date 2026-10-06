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
import { resolveGithubEvidence } from "@/server/services/assessment-activity/resolve-github-evidence";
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
  "@/server/services/assessment-activity/resolve-github-evidence",
  () => ({
    resolveGithubEvidence: vi.fn(),
  }),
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
    vi.mocked(resolveGithubEvidence)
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
      resolveEvidence({
        assessmentId: "assessment_1",
        view: await toEvidenceView(),
        keys,
      }),
    ).rejects.toThrow(CaptureQueryTooManyKeysError);
  });

  test("GitHub keys go to the GitHub resolver once, by prefix, in key order", async () => {
    const view = await toEvidenceView();

    const resolved = await resolveEvidence({
      assessmentId: view.meta.assessmentId,
      view,
      keys: ["P:7", "E:t1", "E:gone", "C:abc"],
    });

    expect(resolveGithubEvidence).toHaveBeenCalledTimes(1);
    expect(resolveGithubEvidence).toHaveBeenCalledWith(
      expect.objectContaining({
        assessmentId: view.meta.assessmentId,
        keys: ["P:7", "C:abc"],
      }),
    );
    expect(
      resolved.map(({ kind, resolution }) => [kind, resolution.kind]),
    ).toEqual([
      [ResolvedEvidenceKind.Github, EvalCitationKind.Unresolved],
      [ResolvedEvidenceKind.Capture, CaptureEvidenceResolutionKind.Turn],
      [ResolvedEvidenceKind.Capture, CaptureEvidenceResolutionKind.Missing],
      [ResolvedEvidenceKind.Github, EvalCitationKind.Unresolved],
    ]);
  });

  test("the GitHub resolver isn't called when every key is a capture key", async () => {
    const view = await toEvidenceView();
    await resolveEvidence({
      assessmentId: view.meta.assessmentId,
      view,
      keys: ["E:t1"],
    });

    expect(resolveGithubEvidence).not.toHaveBeenCalled();
    expect(readRecordingEvalStamp).not.toHaveBeenCalled();
  });

  test("with no record, capture keys are missing and GitHub keys still resolve", async () => {
    const resolved = await resolveEvidence({
      assessmentId: "assessment_1",
      view: null,
      keys: ["E:t1", "C:abc"],
    });

    expect(loadCaptureBodies).not.toHaveBeenCalled();
    expect(resolveGithubEvidence).toHaveBeenCalledWith(
      expect.objectContaining({
        assessmentId: "assessment_1",
        keys: ["C:abc"],
      }),
    );
    expect(resolved).toEqual([
      {
        kind: ResolvedEvidenceKind.Capture,
        resolution: {
          kind: CaptureEvidenceResolutionKind.Missing,
          key: "E:t1",
        },
      },
      {
        kind: ResolvedEvidenceKind.Github,
        resolution: { kind: EvalCitationKind.Unresolved, key: "C:abc" },
      },
    ]);
  });

  test("an observation loses its watch time once the footage is deleted", async () => {
    vi.mocked(readRecordingEvalStamp).mockResolvedValue({
      isStamped: true,
      settleReason: AssessmentEvalSettleReason.FootageDeleted,
    });

    const view = await toEvidenceView();
    const [resolved] = await resolveEvidence({
      assessmentId: view.meta.assessmentId,
      view,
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
