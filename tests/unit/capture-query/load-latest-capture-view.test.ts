import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  CaptureAnnotationKind,
  CaptureAnnotationRunStatus,
} from "@/lib/enums/capture";
import {
  CaptureQueryResultKind,
  CaptureQueryUnavailableReason,
  CaptureViewSourceKind,
} from "@/lib/enums/capture-query";
import {
  captureAnnotationRun,
  captureScope,
  sessionRecord,
} from "@/server/db/schema";
import { loadCaptureView } from "@/server/services/capture-query/load-capture-view";
import { loadLatestCaptureView } from "@/server/services/capture-query/load-latest-capture-view";
import {
  fakeCopilotDatabase,
  renderCondition,
} from "../copilot/_fake-copilot-database";
import { toCaptureView } from "./_capture-view-fixtures";

vi.mock("@/env", () => ({ env: {} }));
vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/capture-query/load-capture-view", () => ({
  loadCaptureView: vi.fn(),
}));

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("loadLatestCaptureView", () => {
  beforeEach(() => {
    vi.mocked(loadCaptureView).mockReset();
  });

  test("an attempt without a capture scope is unavailable", async () => {
    const { database } = fakeCopilotDatabase(new Map([[captureScope, []]]));

    const result = await loadLatestCaptureView({
      assessmentId: "asm_1",
      database,
    });

    expect(result).toMatchObject({
      kind: CaptureQueryResultKind.Unavailable,
      reason: CaptureQueryUnavailableReason.NoCaptureScope,
    });
    expect(loadCaptureView).not.toHaveBeenCalled();
  });

  test("a scope with no ready record is unavailable", async () => {
    const { database } = fakeCopilotDatabase(
      new Map<unknown, unknown[]>([
        [captureScope, [{ id: "scope_1" }]],
        [sessionRecord, []],
      ]),
    );

    const result = await loadLatestCaptureView({
      assessmentId: "asm_1",
      database,
    });

    expect(result).toMatchObject({
      reason: CaptureQueryUnavailableReason.RecordNotReady,
    });
  });

  test("the view pins the newest completed run of each model kind", async () => {
    const view = await toCaptureView({});
    vi.mocked(loadCaptureView).mockResolvedValue(view);
    const { database, queries } = fakeCopilotDatabase(
      new Map<unknown, unknown[]>([
        [captureScope, [{ id: "scope_1" }]],
        [
          sessionRecord,
          [{ id: "record_1", builtAt: new Date("2026-10-04T10:05:00.000Z") }],
        ],
        [
          captureAnnotationRun,
          [
            {
              id: "run_obs_new",
              kind: CaptureAnnotationKind.RecordingObservation,
            },
            { id: "run_intent", kind: CaptureAnnotationKind.PromptIntent },
            {
              id: "run_obs_old",
              kind: CaptureAnnotationKind.RecordingObservation,
            },
          ],
        ],
      ]),
    );

    const result = await loadLatestCaptureView({
      assessmentId: "asm_1",
      database,
    });

    expect(result).toEqual({
      kind: CaptureQueryResultKind.Available,
      value: view,
    });
    expect(loadCaptureView).toHaveBeenCalledWith({
      kind: CaptureViewSourceKind.Record,
      sessionRecordId: "record_1",
      annotationRuns: [
        { id: "run_intent", kind: CaptureAnnotationKind.PromptIntent },
        {
          id: "run_obs_new",
          kind: CaptureAnnotationKind.RecordingObservation,
        },
      ],
      database,
    });
    const runQuery = queries.find(({ from }) => from === captureAnnotationRun);
    expect(renderCondition(runQuery?.where).params).toEqual([
      "record_1",
      CaptureAnnotationRunStatus.Completed,
    ]);
  });
});
