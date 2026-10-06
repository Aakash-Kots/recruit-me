import { describe, expect, test } from "vitest";
import { CodeTaskType } from "@/lib/enums/assessments";
import { toPinnedCodeTaskReference } from "@/lib/helpers/assessments/to-pinned-code-task-reference";
import type { CodeTaskReference } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const REFACTOR_REFERENCE: CodeTaskReference = {
  type: CodeTaskType.Refactor,
  preserve: "The public API of the ledger",
  smell: "One 600-line module",
  testCommand: "",
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toPinnedCodeTaskReference", () => {
  test("numbers a bug fix's bugs in authored order", () => {
    expect(
      toPinnedCodeTaskReference({
        type: CodeTaskType.BugFix,
        bugs: [
          {
            symptom: "Double refund",
            rootCause: "No idempotency key",
            location: "a.ts",
            reproCommand: "",
          },
          {
            symptom: "Cent drift",
            rootCause: "Float sums",
            location: "b.ts",
            reproCommand: "bun test",
          },
        ],
      }),
    ).toEqual({
      type: CodeTaskType.BugFix,
      bugs: [
        {
          id: "B1",
          symptom: "Double refund",
          rootCause: "No idempotency key",
          location: "a.ts",
          reproCommand: "",
        },
        {
          id: "B2",
          symptom: "Cent drift",
          rootCause: "Float sums",
          location: "b.ts",
          reproCommand: "bun test",
        },
      ],
    });
  });

  test("pins any other reference as written", () => {
    expect(toPinnedCodeTaskReference(REFACTOR_REFERENCE)).toEqual(
      REFACTOR_REFERENCE,
    );
  });

  test("pins nothing when no reference was written", () => {
    expect(toPinnedCodeTaskReference(null)).toBeNull();
  });
});
