import { CAPTURE_LANDED_CODE_CHANGE_STATUSES } from "@/lib/constants/capture";
import { CaptureAnnotationKind, CodeChangeStatus } from "@/lib/enums/capture";
import { CaptureQueryResultKind } from "@/lib/enums/capture-query";
import type { CaptureView } from "@/lib/types/capture-query";
import type { CopilotCaptureOverview } from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The overview's summary of a session record: its row counts, streams, frozen metrics and which labels exist. */
export function toCopilotCaptureOverview(
  view: CaptureView,
): CopilotCaptureOverview {
  const { sessions, turns, codeChanges, humanActions, commits } = view.rows;
  const runKinds = new Set(view.annotationRuns.map(({ kind }) => kind));
  return {
    kind: CaptureQueryResultKind.Available,
    counts: {
      sessions: sessions.filter(({ parentSpanId }) => parentSpanId === null)
        .length,
      subagents: sessions.filter(({ parentSpanId }) => parentSpanId !== null)
        .length,
      turns: turns.length,
      changesLanded: codeChanges.filter(({ status }) =>
        CAPTURE_LANDED_CODE_CHANGE_STATUSES.has(status),
      ).length,
      changesRejected: codeChanges.filter(
        ({ status }) => status === CodeChangeStatus.Rejected,
      ).length,
      humanActions: humanActions.length,
      commits: commits.length,
    },
    streams: view.sources.map(
      ({
        source,
        provider,
        capabilities,
        eventCount,
        projectedEventCount,
      }) => ({
        source,
        provider,
        capabilities,
        caughtUp: projectedEventCount === eventCount,
      }),
    ),
    // A rule row has no run; the view only loads the record's own rows, so these are frozen.
    metrics: view.annotations
      .filter(
        ({ kind, runId }) =>
          kind === CaptureAnnotationKind.Metric && runId === null,
      )
      .map(({ metricName, valueNumeric, value }) => ({
        name: metricName,
        value: valueNumeric ?? value,
      })),
    labels: {
      promptIntent: runKinds.has(CaptureAnnotationKind.PromptIntent),
      recordingObservation: runKinds.has(
        CaptureAnnotationKind.RecordingObservation,
      ),
    },
  };
}
