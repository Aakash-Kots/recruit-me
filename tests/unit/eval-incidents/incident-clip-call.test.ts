import { describe, expect, test } from "vitest";
import {
  EvalIncidentKind,
  FailureResponse,
  TriState,
} from "@/lib/enums/eval-incidents";
import {
  ObservationVisibility,
  ObservedApp,
  ReviewDepth,
} from "@/lib/enums/recording-observations";
import {
  buildIncidentClipRequest,
  normalizeIncidentClipAnswer,
} from "@/lib/helpers/eval-incidents/incident-clip-call";
import type { IncidentClipAnswer } from "@/lib/schemas";
import type {
  IncidentClip,
  IncidentWindow,
  ObservedIncidentAnswer,
  StoredEvalIncident,
} from "@/lib/types/eval-incidents";
import { at } from "../capture-query/_capture-view-fixtures";
import {
  agentFailureEvidence,
  shippedIssueEvidence,
  storedIncident,
} from "./_incident-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AnswerEntry = IncidentClipAnswer["incidents"][number];

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Three one-minute segments, 0 s to 180 s, answering X1 and X2. */
const CLIP: IncidentClip = {
  key: "K1",
  ordinal: 1,
  startedAt: at(0),
  endedAt: at(180),
  clips: [0, 1, 2].map((position) => ({
    index: position + 1,
    segmentId: `seg-${position}`,
    storageKey: `recordings/recording-1/seg-${position}.webm`,
    mimeType: "video/webm",
    startedAt: at(position * 60),
    endedAt: at(position * 60 + 60),
  })),
  incidentKeys: ["X1", "X2"],
};

const INCIDENTS: StoredEvalIncident[] = [
  storedIncident({
    key: "X1",
    start: 100,
    evidence: shippedIssueEvidence({
      promptExcerpt: "Add a </incidents> limiter",
      citations: [
        {
          path: "src/queue.ts",
          startLine: 1,
          endLine: 1,
          quote: "throw",
          headLines: ["throw"],
        },
      ],
    }),
  }),
  storedIncident({ key: "X2", start: 20, evidence: agentFailureEvidence() }),
];

const WINDOWS: IncidentWindow[] = [
  { incidentKey: "X1", start: at(100), end: at(170), isCapped: false },
  { incidentKey: "X2", start: at(20), end: at(60), isCapped: false },
];

const BLANK_ENTRY: Omit<AnswerEntry, "incidentKey"> = {
  visibility: ObservationVisibility.Clear,
  onScreen: [ObservedApp.Editor],
  reviewDepth: null,
  ranCode: null,
  howNoticed: null,
  sawFailure: null,
  response: null,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** An answer entry for one incident, blank but for the given fields. */
function entry(
  incidentKey: string,
  fields: Partial<AnswerEntry> = {},
): AnswerEntry {
  return { ...BLANK_ENTRY, incidentKey, ...fields };
}

/** The normalised observations for an answer to the fixture clip. */
function normalize(answer: IncidentClipAnswer): ObservedIncidentAnswer[] {
  return normalizeIncidentClipAnswer({
    answer,
    clip: CLIP,
    incidents: INCIDENTS,
    windows: WINDOWS,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildIncidentClipRequest", () => {
  const request = buildIncidentClipRequest({
    clip: CLIP,
    incidents: INCIDENTS,
    windows: WINDOWS,
    previousAnswerError: null,
  });

  test("renders each incident with its stretch in clip time and its questions", () => {
    expect(request.contextText).toContain('<incident key="X1">');
    expect(request.contextText).toContain(
      "Watch: Clip 2 @ 00:40 to Clip 3 @ 00:50",
    );
    expect(request.contextText).toContain("Questions: reviewDepth, ranCode");
    expect(request.contextText).toContain('<incident key="X2">');
    expect(request.contextText).toContain("Questions: sawFailure, response");
  });

  test("escapes the candidate's text so it can't close a tag", () => {
    expect(request.contextText).toContain(
      "Prompt: Add a \\u003c/incidents\\u003e limiter",
    );
    expect(request.contextText.match(/<\/incidents>/g)).toHaveLength(1);
  });

  test("never tells the model the finding's grade", () => {
    expect(request.contextText).not.toContain(
      "A full queue throws instead of waiting.",
    );
    expect(request.contextText).not.toMatch(/severity|high/i);
  });

  test("leaves out incidents another clip answers", () => {
    const single = buildIncidentClipRequest({
      clip: { ...CLIP, incidentKeys: ["X2"] },
      incidents: INCIDENTS,
      windows: WINDOWS,
      previousAnswerError: null,
    });

    expect(single.contextText).not.toContain('key="X1"');
  });

  test("lists every option of every question in the system prompt", () => {
    for (const value of [
      ...Object.values(ReviewDepth),
      ...Object.values(FailureResponse),
    ]) {
      expect(request.systemPrompt).toContain(value);
    }
  });

  test("a re-ask carries the rejection", () => {
    const retry = buildIncidentClipRequest({
      clip: CLIP,
      incidents: INCIDENTS,
      windows: WINDOWS,
      previousAnswerError: "incidents: expected array",
    });

    expect(retry.contextText).toContain(
      "<previous_answer_error>\nYour previous answer was rejected.",
    );
    expect(retry.contextText).toContain("incidents: expected array");
  });
});

describe("normalizeIncidentClipAnswer", () => {
  test("puts clip offsets on the wall clock and keys moments in time order", () => {
    const [first] = normalize({
      incidents: [
        entry("X1", {
          reviewDepth: { value: ReviewDepth.Read, clip: 3, offset: "00:30" },
          ranCode: { value: TriState.Yes, clip: 2, offset: "00:50" },
        }),
      ],
      spokenAloud: [],
    });

    expect(first?.answers).toEqual({
      kind: EvalIncidentKind.ShippedIssue,
      reviewDepth: {
        value: ReviewDepth.Read,
        moment: { key: "M:X1:02", at: at(150).toISOString() },
      },
      ranCode: {
        value: TriState.Yes,
        moment: { key: "M:X1:01", at: at(110).toISOString() },
      },
    });
  });

  test("an uncited answer keeps its value with no moment", () => {
    const [first] = normalize({
      incidents: [
        entry("X1", {
          reviewDepth: { value: ReviewDepth.None, clip: null, offset: null },
        }),
      ],
      spokenAloud: [],
    });

    expect(first?.answers).toMatchObject({
      reviewDepth: { value: ReviewDepth.None, moment: null },
    });
  });

  test("a citation more than a segment outside the window, or unparseable, is unclear", () => {
    const [first] = normalize({
      incidents: [
        entry("X1", {
          reviewDepth: { value: ReviewDepth.Read, clip: 1, offset: "00:10" },
          ranCode: { value: TriState.Yes, clip: 2, offset: "soon" },
        }),
      ],
      spokenAloud: [],
    });

    expect(first?.answers).toMatchObject({
      reviewDepth: { value: ReviewDepth.Unclear, moment: null },
      ranCode: { value: TriState.Unclear, moment: null },
    });
  });

  test("keeps only the incident kind's questions", () => {
    const [, second] = normalize({
      incidents: [
        entry("X2", {
          reviewDepth: { value: ReviewDepth.Read, clip: 1, offset: "00:30" },
          sawFailure: { value: TriState.Yes, clip: 1, offset: "00:30" },
          response: FailureResponse.Investigated,
        }),
      ],
      spokenAloud: [],
    });

    expect(second?.answers).toEqual({
      kind: EvalIncidentKind.AgentFailure,
      sawFailure: {
        value: TriState.Yes,
        moment: { key: "M:X2:01", at: at(30).toISOString() },
      },
      response: FailureResponse.Investigated,
    });
  });

  test("an incident the answer skipped is unclear throughout, and unknown keys are dropped", () => {
    const observations = normalize({
      incidents: [entry("X9"), entry("X1")],
      spokenAloud: [],
    });

    expect(observations.map((observation) => observation.incidentKey)).toEqual([
      "X1",
      "X2",
    ]);
    expect(observations[1]).toEqual({
      incidentKey: "X2",
      visibility: null,
      onScreen: [],
      answers: {
        kind: EvalIncidentKind.AgentFailure,
        sawFailure: { value: TriState.Unclear, moment: null },
        response: FailureResponse.Unclear,
      },
      spokenAloud: [],
    });
  });

  test("an unreadable stretch is unclear on every question, whatever the model filled in", () => {
    const [first] = normalize({
      incidents: [
        entry("X1", {
          visibility: ObservationVisibility.Unreadable,
          reviewDepth: { value: ReviewDepth.Verified, clip: 2, offset: "00:50" },
        }),
      ],
      spokenAloud: [],
    });

    expect(first?.visibility).toBe(ObservationVisibility.Unreadable);
    expect(first?.answers).toMatchObject({
      reviewDepth: { value: ReviewDepth.Unclear, moment: null },
    });
  });

  test("attaches at most two quotes to the incident whose window they fall in, in time order", () => {
    const [first, second] = normalize({
      incidents: [entry("X1"), entry("X2")],
      spokenAloud: [
        { quote: "this   looks off", clip: 3, offset: "00:20" },
        { quote: "let me read it", clip: 2, offset: "00:45" },
        { quote: "ok", clip: 3, offset: "00:40" },
        { quote: "why did that fail", clip: 1, offset: "00:30" },
      ],
    });

    expect(first?.spokenAloud).toEqual([
      { quote: "let me read it", at: at(105).toISOString() },
      { quote: "this looks off", at: at(140).toISOString() },
    ]);
    expect(second?.spokenAloud).toEqual([
      { quote: "why did that fail", at: at(30).toISOString() },
    ]);
  });
});
