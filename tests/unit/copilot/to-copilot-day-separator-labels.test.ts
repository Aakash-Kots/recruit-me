import { describe, expect, test } from "vitest";
import { toCopilotDaySeparatorLabels } from "@/lib/helpers/copilot/to-copilot-day-separator-labels";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A Tuesday afternoon in New York.
const NOW = new Date("2026-10-06T18:00:00.000Z");
const NEW_YORK = "America/New_York";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toCopilotDaySeparatorLabels", () => {
  test("a thread all from today shows no separators", () => {
    const labels = toCopilotDaySeparatorLabels({
      sentAts: ["2026-10-06T13:00:00.000Z", "2026-10-06T17:30:00.000Z"],
      now: NOW,
      timeZone: NEW_YORK,
    });

    expect(labels).toEqual([null, null]);
  });

  test("marks yesterday's turns and today's first turn", () => {
    const labels = toCopilotDaySeparatorLabels({
      sentAts: [
        "2026-10-05T14:00:00.000Z",
        "2026-10-05T15:00:00.000Z",
        "2026-10-06T13:00:00.000Z",
        "2026-10-06T14:00:00.000Z",
      ],
      now: NOW,
      timeZone: NEW_YORK,
    });

    expect(labels).toEqual(["Yesterday", null, "Today", null]);
  });

  test("names a day earlier this week by its weekday", () => {
    const labels = toCopilotDaySeparatorLabels({
      sentAts: ["2026-10-01T15:00:00.000Z", "2026-10-03T15:00:00.000Z"],
      now: NOW,
      timeZone: NEW_YORK,
    });

    expect(labels).toEqual(["Thursday", "Saturday"]);
  });

  test("dates a day a week or more ago, adding the year only when it differs", () => {
    const labels = toCopilotDaySeparatorLabels({
      sentAts: [
        "2025-12-30T15:00:00.000Z",
        "2026-09-29T15:00:00.000Z",
        "2026-10-06T15:00:00.000Z",
      ],
      now: NOW,
      timeZone: NEW_YORK,
    });

    expect(labels).toEqual(["Dec 30, 2025", "Sep 29", "Today"]);
  });

  test("splits days by the reader's zone, not by UTC", () => {
    // At 01:00 UTC it is still the evening before in Los Angeles, but Tokyo is
    // already on the day both turns share.
    const sentAts = ["2026-10-06T01:00:00.000Z", "2026-10-06T10:00:00.000Z"];
    const now = new Date("2026-10-06T12:00:00.000Z");

    expect(
      toCopilotDaySeparatorLabels({
        sentAts,
        now,
        timeZone: "America/Los_Angeles",
      }),
    ).toEqual(["Yesterday", "Today"]);
    expect(
      toCopilotDaySeparatorLabels({ sentAts, now, timeZone: "Asia/Tokyo" }),
    ).toEqual([null, null]);
  });
});
