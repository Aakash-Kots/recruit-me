import { describe, expect, test } from "vitest";
import { SuccessCriterionPriority } from "@/lib/enums/success-criteria";
import { toPinnedSuccessCriteria } from "@/lib/helpers/assessments/to-pinned-success-criteria";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toPinnedSuccessCriteria", () => {
  test("pins nothing when no criteria were set", () => {
    expect(toPinnedSuccessCriteria([])).toBeNull();
  });

  test("mints C1, C2… in authored order and keeps text and priority", () => {
    expect(
      toPinnedSuccessCriteria([
        {
          text: "Charges are idempotent.",
          priority: SuccessCriterionPriority.Must,
        },
        { text: "Lists paginate.", priority: SuccessCriterionPriority.Nice },
      ]),
    ).toEqual([
      {
        id: "C1",
        text: "Charges are idempotent.",
        priority: SuccessCriterionPriority.Must,
      },
      {
        id: "C2",
        text: "Lists paginate.",
        priority: SuccessCriterionPriority.Nice,
      },
    ]);
  });
});
