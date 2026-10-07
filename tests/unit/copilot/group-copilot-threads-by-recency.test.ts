import { describe, expect, test } from "vitest";
import { CopilotHistoryBucket } from "@/lib/enums/copilot";
import { groupCopilotThreadsByRecency } from "@/lib/helpers/copilot/group-copilot-threads-by-recency";
import type { CopilotThreadSummary } from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Built from local parts so the calendar-day boundaries hold in any timezone.
const NOW = new Date(2026, 8, 24, 0, 5);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function thread(id: string, lastMessageAt: Date): CopilotThreadSummary {
  return {
    id,
    title: id,
    lastMessageAt,
    createdAt: lastMessageAt,
    deletedAt: null,
    author: { userId: "usr_1", name: "Sam" },
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("groupCopilotThreadsByRecency", () => {
  test("buckets by calendar day, not by elapsed hours", () => {
    const groups = groupCopilotThreadsByRecency({
      threads: [
        thread("just_after_midnight", new Date(2026, 8, 24, 0, 1)),
        thread("just_before_midnight", new Date(2026, 8, 23, 23, 59)),
        thread("two_days", new Date(2026, 8, 22, 12, 0)),
        thread("seven_days", new Date(2026, 8, 17, 9, 0)),
        thread("eight_days", new Date(2026, 8, 16, 9, 0)),
      ],
      now: NOW,
    });

    expect(
      groups.map((group) => [group.bucket, group.threads.map((t) => t.id)]),
    ).toEqual([
      [CopilotHistoryBucket.Today, ["just_after_midnight"]],
      [CopilotHistoryBucket.Yesterday, ["just_before_midnight"]],
      [CopilotHistoryBucket.PreviousSevenDays, ["two_days", "seven_days"]],
      [CopilotHistoryBucket.Older, ["eight_days"]],
    ]);
  });

  test("drops empty buckets and keeps each bucket's newest-first order", () => {
    const groups = groupCopilotThreadsByRecency({
      threads: [
        thread("newer", new Date(2026, 7, 1, 10, 0)),
        thread("older", new Date(2026, 6, 1, 10, 0)),
      ],
      now: NOW,
    });

    expect(groups).toHaveLength(1);
    expect(groups[0]?.bucket).toBe(CopilotHistoryBucket.Older);
    expect(groups[0]?.threads.map((t) => t.id)).toEqual(["newer", "older"]);
  });

  test("returns no groups for no threads", () => {
    expect(groupCopilotThreadsByRecency({ threads: [], now: NOW })).toEqual([]);
  });
});
