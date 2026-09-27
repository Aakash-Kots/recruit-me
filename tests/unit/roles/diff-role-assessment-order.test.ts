import { describe, expect, test } from "vitest";
import { diffRoleAssessmentOrder } from "@/lib/helpers/roles/diff-role-assessment-order";
import type { PositionedRoleAssessment } from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CURRENT: PositionedRoleAssessment[] = [
  { id: "ra-a", position: 0 },
  { id: "ra-b", position: 1 },
  { id: "ra-c", position: 2 },
];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("diffRoleAssessmentOrder", () => {
  test("changes nothing when the order is unchanged", () => {
    expect(
      diffRoleAssessmentOrder({ current: CURRENT, nextIds: ["ra-a", "ra-b", "ra-c"] }),
    ).toEqual({ removes: [], updates: [] });
  });

  test("removes a left-out row and closes the gap it leaves", () => {
    expect(diffRoleAssessmentOrder({ current: CURRENT, nextIds: ["ra-b", "ra-c"] })).toEqual({
      removes: ["ra-a"],
      updates: [
        { id: "ra-b", position: 0 },
        { id: "ra-c", position: 1 },
      ],
    });
  });

  test("moves only the rows whose position changed", () => {
    expect(
      diffRoleAssessmentOrder({ current: CURRENT, nextIds: ["ra-a", "ra-c", "ra-b"] }),
    ).toEqual({
      removes: [],
      updates: [
        { id: "ra-c", position: 1 },
        { id: "ra-b", position: 2 },
      ],
    });
  });

  test("ignores an id the role does not hold, without leaving a hole", () => {
    expect(
      diffRoleAssessmentOrder({ current: CURRENT, nextIds: ["ra-stale", "ra-a", "ra-b", "ra-c"] }),
    ).toEqual({ removes: [], updates: [] });
  });

  test("removes every row when none are kept", () => {
    expect(diffRoleAssessmentOrder({ current: CURRENT, nextIds: [] })).toEqual({
      removes: ["ra-a", "ra-b", "ra-c"],
      updates: [],
    });
  });
});
