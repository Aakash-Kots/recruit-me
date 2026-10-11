import { describe, expect, test } from "vitest";
import { ACTIVITY_SNIPPET_MAX_CHARS } from "@/lib/constants/workbench";
import { SteeringDimension } from "@/lib/enums/assessment-evals";
import { RecordingMarkerKind } from "@/lib/enums/assessment-recordings";
import { IncidentOutcome } from "@/lib/enums/eval-incidents";
import { buildRecordingMarkers } from "@/lib/helpers/assessment-recordings/build-recording-markers";
import type { RecordingSpan } from "@/lib/types/assessment-recordings";
import type {
  EvalIncidentView,
  IncidentDimensionOutcome,
} from "@/lib/types/eval-incidents";
import {
  shippedIssueEvidence,
  storedIncident,
} from "../eval-incidents/_incident-fixtures";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const windowStartMs = Date.parse("2026-01-01T10:00:00.000Z");
const MINUTE_MS = 60_000;

function at(minute: number): Date {
  return new Date(windowStartMs + minute * MINUTE_MS);
}

const clockWindow: RecordingSpan = { startedAt: at(0), endedAt: at(60) };

type IncidentAtInput = {
  key: string;
  minute: number;
  outcomes: IncidentDimensionOutcome[];
};

function incidentAt({
  key,
  minute,
  outcomes,
}: IncidentAtInput): EvalIncidentView {
  return {
    ...storedIncident({ key, start: 0, evidence: shippedIssueEvidence() }),
    startedAt: at(minute),
    outcomes,
    isNearDeadline: false,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildRecordingMarkers", () => {
  test("labels a commit with its short sha and summary", () => {
    expect(
      buildRecordingMarkers({
        commits: [
          { sha: "a1b2c3d4e5f6", summary: "Add parser", committedAt: at(10) },
        ],
        prompts: [],
        incidents: [],
        clockWindow,
      }),
    ).toEqual([
      {
        kind: RecordingMarkerKind.Commit,
        at: at(10),
        label: "Commit a1b2c3d · Add parser",
        outcome: null,
      },
    ]);
  });

  test("labels a prompt with its clipped text", () => {
    const text = "x".repeat(ACTIVITY_SNIPPET_MAX_CHARS + 10);
    const [marker] = buildRecordingMarkers({
      commits: [],
      prompts: [{ startedAt: at(5), text }],
      incidents: [],
      clockWindow,
    });
    expect(marker?.kind).toBe(RecordingMarkerKind.Prompt);
    expect(marker?.label).toBe(
      `Prompt · ${"x".repeat(ACTIVITY_SNIPPET_MAX_CHARS)}…`,
    );
  });

  test("drops markers outside the clock window and keeps its edges", () => {
    const markers = buildRecordingMarkers({
      commits: [
        { sha: "before0", summary: "early", committedAt: at(-1) },
        { sha: "start00", summary: "start", committedAt: at(0) },
        { sha: "end0000", summary: "end", committedAt: at(60) },
        { sha: "after00", summary: "late", committedAt: at(61) },
      ],
      prompts: [],
      incidents: [],
      clockWindow,
    });
    expect(markers.map((marker) => marker.at)).toEqual([at(0), at(60)]);
  });

  test("orders commits and prompts together by time", () => {
    const markers = buildRecordingMarkers({
      commits: [
        { sha: "c2", summary: "second", committedAt: at(30) },
        { sha: "c1", summary: "first", committedAt: at(10) },
      ],
      prompts: [{ startedAt: at(20), text: "fix the test" }],
      incidents: [incidentAt({ key: "X1", minute: 25, outcomes: [] })],
      clockWindow,
    });
    expect(markers.map((marker) => marker.kind)).toEqual([
      RecordingMarkerKind.Commit,
      RecordingMarkerKind.Prompt,
      RecordingMarkerKind.Incident,
      RecordingMarkerKind.Commit,
    ]);
  });

  test("labels an incident with its key and kind, coloured by its worst outcome", () => {
    expect(
      buildRecordingMarkers({
        commits: [],
        prompts: [],
        incidents: [
          incidentAt({
            key: "X1",
            minute: 12,
            outcomes: [
              {
                dimension: SteeringDimension.Oversight,
                outcome: IncidentOutcome.Good,
              },
              {
                dimension: SteeringDimension.Recovery,
                outcome: IncidentOutcome.Partial,
              },
            ],
          }),
        ],
        clockWindow,
      }),
    ).toEqual([
      {
        kind: RecordingMarkerKind.Incident,
        at: at(12),
        label: "X1 · Shipped issue",
        outcome: IncidentOutcome.Partial,
      },
    ]);
  });

  test("leaves an incident with no counted outcome uncoloured", () => {
    const [marker] = buildRecordingMarkers({
      commits: [],
      prompts: [],
      incidents: [
        incidentAt({
          key: "X1",
          minute: 12,
          outcomes: [
            {
              dimension: SteeringDimension.Oversight,
              outcome: IncidentOutcome.Excluded,
            },
          ],
        }),
      ],
      clockWindow,
    });
    expect(marker?.outcome).toBeNull();
  });

  test("drops incidents outside the clock window", () => {
    const markers = buildRecordingMarkers({
      commits: [],
      prompts: [],
      incidents: [
        incidentAt({ key: "X1", minute: -5, outcomes: [] }),
        incidentAt({ key: "X2", minute: 30, outcomes: [] }),
        incidentAt({ key: "X3", minute: 65, outcomes: [] }),
      ],
      clockWindow,
    });
    expect(markers.map((marker) => marker.label)).toEqual([
      "X2 · Shipped issue",
    ]);
  });
});
