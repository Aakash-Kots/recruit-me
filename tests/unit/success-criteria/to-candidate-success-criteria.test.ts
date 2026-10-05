import { describe, expect, test } from "vitest";
import { SuccessCriterionPriority } from "@/lib/enums/success-criteria";
import { toCandidateSuccessCriteria } from "@/lib/helpers/assessments/to-candidate-success-criteria";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PRIVATE_KEYS = ["priority"];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toCandidateSuccessCriteria", () => {
  test("keeps priorities server-side", () => {
    const projection = toCandidateSuccessCriteria([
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
    const serialized = JSON.stringify(projection);
    for (const key of PRIVATE_KEYS) {
      expect(serialized).not.toContain(`"${key}"`);
    }
    for (const priority of Object.values(SuccessCriterionPriority)) {
      expect(serialized).not.toContain(`"${priority}"`);
    }
    expect(projection).toEqual([
      { id: "C1", text: "Charges are idempotent." },
      { id: "C2", text: "Lists paginate." },
    ]);
  });

  test("gives an empty list when none were pinned", () => {
    expect(toCandidateSuccessCriteria(null)).toEqual([]);
  });
});
