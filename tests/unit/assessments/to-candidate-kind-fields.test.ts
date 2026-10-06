import { describe, expect, test } from "vitest";
import {
  AssessmentEnvironment,
  AssessmentKind,
  CodeTaskType,
} from "@/lib/enums/assessments";
import { SuccessCriterionPriority } from "@/lib/enums/success-criteria";
import { toCandidateKindFields } from "@/lib/helpers/assessments/to-candidate-kind-fields";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PRIVATE_KEYS = [
  "codeTaskType",
  "codeTaskReference",
  "symptom",
  "rootCause",
  "location",
  "reproCommand",
  "priority",
];

// A whole stored attempt row, grader-only columns included, as a loader selects it.
const STORED_BUG_FIX_ATTEMPT = {
  kind: AssessmentKind.Code,
  environment: AssessmentEnvironment.OwnHarness,
  disclosureVersion: null,
  screenRecordingRequired: false,
  recordingConsentVersion: null,
  successCriteria: [
    {
      id: "C1",
      text: "Refunds are applied once.",
      priority: SuccessCriterionPriority.Must,
    },
  ],
  exercises: null,
  codeTaskType: CodeTaskType.BugFix,
  codeTaskReference: {
    type: CodeTaskType.BugFix,
    bugs: [
      {
        id: "B1",
        symptom: "Refunds are applied twice",
        rootCause: "The retry path skips the idempotency key",
        location: "src/refunds.ts",
        reproCommand: "bun test refunds",
      },
    ],
  },
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toCandidateKindFields", () => {
  test("keeps the task type and its grader reference server-side", () => {
    const serialized = JSON.stringify(
      toCandidateKindFields(STORED_BUG_FIX_ATTEMPT),
    );

    for (const key of PRIVATE_KEYS) {
      expect(serialized).not.toContain(`"${key}"`);
    }
    for (const fact of [
      "Refunds are applied twice",
      "idempotency key",
      "src/refunds.ts",
      CodeTaskType.BugFix,
    ]) {
      expect(serialized).not.toContain(fact);
    }
  });

  test("still shows the candidate the criteria text", () => {
    expect(toCandidateKindFields(STORED_BUG_FIX_ATTEMPT)).toMatchObject({
      kind: AssessmentKind.Code,
      successCriteria: [{ id: "C1", text: "Refunds are applied once." }],
    });
  });
});
