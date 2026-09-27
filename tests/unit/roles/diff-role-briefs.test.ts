import { describe, expect, test } from "vitest";
import { diffRoleBriefs } from "@/lib/helpers/roles/diff-role-briefs";
import type { CurrentRoleBrief } from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CURRENT: CurrentRoleBrief[] = [
  { id: "row-a", briefId: "brief-a", position: 0 },
  { id: "row-b", briefId: "brief-b", position: 1 },
  { id: "row-c", briefId: "brief-c", position: 2 },
];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("diffRoleBriefs", () => {
  test("changes nothing when the list is unchanged", () => {
    expect(
      diffRoleBriefs({ current: CURRENT, nextBriefIds: ["brief-a", "brief-b", "brief-c"] }),
    ).toEqual({ inserts: [], deletes: [], updates: [] });
  });

  test("inserts a new brief at its place in the list", () => {
    expect(
      diffRoleBriefs({
        current: CURRENT,
        nextBriefIds: ["brief-a", "brief-b", "brief-c", "brief-d"],
      }),
    ).toEqual({
      inserts: [{ briefId: "brief-d", position: 3 }],
      deletes: [],
      updates: [],
    });
  });

  test("deletes a removed brief and closes the gap it leaves", () => {
    expect(
      diffRoleBriefs({ current: CURRENT, nextBriefIds: ["brief-b", "brief-c"] }),
    ).toEqual({
      inserts: [],
      deletes: ["row-a"],
      updates: [
        { id: "row-b", position: 0 },
        { id: "row-c", position: 1 },
      ],
    });
  });

  test("moves only the rows whose position changed", () => {
    expect(
      diffRoleBriefs({ current: CURRENT, nextBriefIds: ["brief-a", "brief-c", "brief-b"] }),
    ).toEqual({
      inserts: [],
      deletes: [],
      updates: [
        { id: "row-c", position: 1 },
        { id: "row-b", position: 2 },
      ],
    });
  });

  test("empties the role when every brief is removed", () => {
    expect(diffRoleBriefs({ current: CURRENT, nextBriefIds: [] })).toEqual({
      inserts: [],
      deletes: ["row-a", "row-b", "row-c"],
      updates: [],
    });
  });
});
