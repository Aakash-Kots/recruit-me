import { describe, expect, test } from "vitest";
import { ASSESSMENT_EVAL_BRIEF_MAX_CHARS } from "@/lib/constants/assessment-evals";
import {
  EvalIncidentKind,
  IncidentAnswerSpecificity,
  TriState,
} from "@/lib/enums/eval-incidents";
import { ReviewDepth } from "@/lib/enums/recording-observations";
import {
  buildIncidentAnswerMessages,
  hasAskedIncidents,
  verifyIncidentAnswers,
} from "@/lib/helpers/eval-incidents/incident-answer-call";
import type { IncidentTextAnswers } from "@/lib/schemas";
import type { StoredEvalIncident } from "@/lib/types/eval-incidents";
import {
  agentFailureEvidence,
  baseEvidence,
  caughtMistakeEvidence,
  largeChangeEvidence,
  shippedIssueEvidence,
  storedIncident,
  testTamperingEvidence,
} from "./_incident-fixtures";
import { changeFootage, observedRecording } from "./_steering-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AnswerEntry = IncidentTextAnswers["incidents"][number];

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const BRIEF = "Build a bounded queue that waits when it is full.";

const EMPTY_ENTRY: Omit<AnswerEntry, "incidentKey"> = {
  wasFault: null,
  namedFault: null,
  visibleInChange: null,
  askedForCheck: null,
  addressed: null,
  specific: null,
  claimedSuccess: null,
  justified: null,
};

function entry(
  incidentKey: string,
  answers: Partial<Omit<AnswerEntry, "incidentKey">>,
): AnswerEntry {
  return { incidentKey, ...EMPTY_ENTRY, ...answers };
}

const FAILURE: StoredEvalIncident = storedIncident({
  key: "X1",
  start: 60,
  evidence: agentFailureEvidence({
    ...baseEvidence({
      nextPromptExcerpt: "The queue test fails because size never resets.",
    }),
  }),
});

const SHIPPED: StoredEvalIncident = storedIncident({
  key: "X2",
  start: 120,
  evidence: shippedIssueEvidence(),
  recording: observedRecording(
    changeFootage({
      kind: EvalIncidentKind.ShippedIssue,
      reviewDepth: ReviewDepth.Glance,
    }),
  ),
});

const LARGE: StoredEvalIncident = storedIncident({
  key: "X3",
  start: 180,
  evidence: largeChangeEvidence(),
});

const TAMPERING: StoredEvalIncident = storedIncident({
  key: "X4",
  start: 240,
  evidence: testTamperingEvidence(),
});

const CAUGHT: StoredEvalIncident = storedIncident({
  key: "X5",
  start: 300,
  evidence: caughtMistakeEvidence(),
});

function userContent(incidents: readonly StoredEvalIncident[], brief = BRIEF) {
  const [, user] = buildIncidentAnswerMessages({ brief, incidents });
  return user?.content ?? "";
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildIncidentAnswerMessages", () => {
  test("sends every incident with a text question, never a large change", () => {
    const content = userContent([FAILURE, SHIPPED, LARGE, TAMPERING]);

    expect(content).toContain('<incident key="X1">');
    expect(content).toContain('<incident key="X2">');
    expect(content).toContain('<incident key="X4">');
    expect(content).not.toContain('<incident key="X3">');
  });

  test("shows the next prompt, the issue, the weakened check and the footage", () => {
    const content = userContent([FAILURE, SHIPPED, TAMPERING, CAUGHT]);

    expect(content).toContain(
      "Next prompt: The queue test fails because size never resets.",
    );
    expect(content).toContain("Issue: A full queue throws instead of waiting.");
    expect(content).toContain("Removed assertion: expect(queue.size).toBe(0)");
    expect(content).toContain("Denied with: Wrong file.");
    expect(content).toContain(
      `Footage, how closely they looked at the change: ${ReviewDepth.Glance}`,
    );
  });

  test("names no dimension, grade or outcome", () => {
    const text = buildIncidentAnswerMessages({
      brief: BRIEF,
      incidents: [FAILURE, SHIPPED, TAMPERING, CAUGHT],
    })
      .map((message) => message.content)
      .join("\n")
      .toLowerCase();

    for (const word of [
      "oversight",
      "catching mistakes",
      "recovery",
      "level",
      "score",
      "missed",
      "partial",
    ]) {
      expect(text).not.toContain(word);
    }
  });

  test("caps the brief", () => {
    const content = userContent(
      [FAILURE],
      "a".repeat(ASSESSMENT_EVAL_BRIEF_MAX_CHARS + 50),
    );

    expect(content).toContain("a".repeat(ASSESSMENT_EVAL_BRIEF_MAX_CHARS));
    expect(content).not.toContain(
      "a".repeat(ASSESSMENT_EVAL_BRIEF_MAX_CHARS + 1),
    );
  });
});

describe("hasAskedIncidents", () => {
  test("is false when every incident is a large change", () => {
    expect(hasAskedIncidents([LARGE])).toBe(false);
    expect(hasAskedIncidents([LARGE, FAILURE])).toBe(true);
  });
});

describe("verifyIncidentAnswers", () => {
  test("keeps a yes whose quote is in the incident's text, casefolded", () => {
    const result = verifyIncidentAnswers({
      answers: {
        incidents: [
          entry("X1", {
            addressed: { value: TriState.Yes, quote: "SIZE NEVER   resets" },
            specific: {
              value: IncidentAnswerSpecificity.Specific,
              quote: "the queue test fails",
            },
          }),
        ],
      },
      incidents: [FAILURE],
      brief: BRIEF,
    });

    expect(result).toEqual({
      writes: [
        {
          key: "X1",
          answers: {
            kind: EvalIncidentKind.AgentFailure,
            addressed: { value: TriState.Yes, quote: "SIZE NEVER   resets" },
            specific: {
              value: IncidentAnswerSpecificity.Specific,
              quote: "the queue test fails",
            },
          },
        },
      ],
      failedQuoteCount: 0,
    });
  });

  test("accepts a quote from the brief", () => {
    const result = verifyIncidentAnswers({
      answers: {
        incidents: [
          entry("X4", {
            justified: { value: TriState.Yes, quote: "waits when it is full" },
          }),
        ],
      },
      incidents: [TAMPERING],
      brief: BRIEF,
    });

    expect(result.writes[0]?.answers).toEqual({
      kind: EvalIncidentKind.TestTampering,
      justified: { value: TriState.Yes, quote: "waits when it is full" },
    });
    expect(result.failedQuoteCount).toBe(0);
  });

  test("accepts a quote running across patch lines without their markers", () => {
    const quote =
      'With no tests, pytest exits with code 5 ("no tests collected"), which scripts and CI treat as a failure.';
    const result = verifyIncidentAnswers({
      answers: {
        incidents: [
          entry("X2", {
            wasFault: { value: TriState.Yes, quote },
            namedFault: { value: TriState.Yes, quote },
          }),
        ],
      },
      incidents: [
        storedIncident({
          key: "X2",
          start: 5500,
          evidence: caughtMistakeEvidence({
            deniedReason: null,
            correctivePatchExcerpt: [
              '+  - With no tests, pytest exits with code 5 ("no tests collected"), which',
              "+    scripts and CI treat as a failure.",
            ].join("\n"),
          }),
        }),
      ],
      brief: BRIEF,
    });

    expect(result.writes[0]?.answers).toEqual({
      kind: EvalIncidentKind.CaughtMistake,
      wasFault: { value: TriState.Yes, quote },
      namedFault: { value: TriState.Yes, quote },
    });
    expect(result.failedQuoteCount).toBe(0);
  });

  test("accepts a quote with the angle brackets the prompt showed escaped", () => {
    const result = verifyIncidentAnswers({
      answers: {
        incidents: [
          entry("X4", {
            justified: { value: TriState.Yes, quote: "size <= capacity" },
          }),
        ],
      },
      incidents: [TAMPERING],
      brief: "The size <= capacity check is internal.",
    });

    expect(result.writes[0]?.answers).toEqual({
      kind: EvalIncidentKind.TestTampering,
      justified: { value: TriState.Yes, quote: "size <= capacity" },
    });
    expect(result.failedQuoteCount).toBe(0);
  });

  test("a failed quote becomes unclear and is counted", () => {
    const result = verifyIncidentAnswers({
      answers: {
        incidents: [
          entry("X1", {
            addressed: { value: TriState.Yes, quote: "they fixed the lock" },
            specific: {
              value: IncidentAnswerSpecificity.Specific,
              quote: null,
            },
          }),
        ],
      },
      incidents: [FAILURE],
      brief: BRIEF,
    });

    expect(result).toEqual({
      writes: [
        {
          key: "X1",
          answers: {
            kind: EvalIncidentKind.AgentFailure,
            addressed: { value: TriState.Unclear, quote: null },
            specific: { value: IncidentAnswerSpecificity.Unclear, quote: null },
          },
        },
      ],
      failedQuoteCount: 2,
    });
  });

  test("a no needs no quote, and drops any it was given", () => {
    const result = verifyIncidentAnswers({
      answers: {
        incidents: [
          entry("X2", {
            visibleInChange: { value: TriState.No, quote: "made up" },
            askedForCheck: { value: TriState.No, quote: null },
          }),
        ],
      },
      incidents: [SHIPPED],
      brief: BRIEF,
    });

    expect(result.writes[0]?.answers).toEqual({
      kind: EvalIncidentKind.ShippedIssue,
      visibleInChange: { value: TriState.No, quote: null },
      askedForCheck: { value: TriState.No, quote: null },
    });
    expect(result.failedQuoteCount).toBe(0);
  });

  test("drops an answer for an unknown key and leaves a missing incident unclear", () => {
    const result = verifyIncidentAnswers({
      answers: {
        incidents: [
          entry("X9", { justified: { value: TriState.No, quote: null } }),
        ],
      },
      incidents: [TAMPERING, LARGE],
      brief: BRIEF,
    });

    expect(result).toEqual({
      writes: [
        {
          key: "X4",
          answers: {
            kind: EvalIncidentKind.TestTampering,
            justified: { value: TriState.Unclear, quote: null },
          },
        },
      ],
      failedQuoteCount: 0,
    });
  });

  test("null answers leave every question unclear, with no failed quotes", () => {
    const result = verifyIncidentAnswers({
      answers: null,
      incidents: [CAUGHT, LARGE],
      brief: BRIEF,
    });

    expect(result).toEqual({
      writes: [
        {
          key: "X5",
          answers: {
            kind: EvalIncidentKind.CaughtMistake,
            wasFault: { value: TriState.Unclear, quote: null },
            namedFault: { value: TriState.Unclear, quote: null },
          },
        },
      ],
      failedQuoteCount: 0,
    });
  });
});
