import { describe, expect, test } from "vitest";
import { toCalEventTypeOptions } from "@/lib/helpers/integrations/to-cal-event-type-options";
import type { CalEventTypeGroup } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildGroup(overrides: Partial<CalEventTypeGroup> = {}) {
  return {
    bookerUrl: "https://cal.com",
    profile: { slug: "aakash-kothari-gmxsgw" },
    eventTypes: [
      { id: 1, title: "15 min meeting", slug: "15min", length: 15 },
    ],
    ...overrides,
  } as CalEventTypeGroup;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toCalEventTypeOptions", () => {
  test("builds the booking URL from the group and the event slug", () => {
    expect(toCalEventTypeOptions([buildGroup()])).toEqual([
      {
        title: "15 min meeting",
        bookingUrl: "https://cal.com/aakash-kothari-gmxsgw/15min",
        durationMinutes: 15,
      },
    ]);
  });

  test("flattens every group, so a team profile is offered too", () => {
    const options = toCalEventTypeOptions([
      buildGroup(),
      buildGroup({
        profile: { slug: "acme" },
        eventTypes: [
          { id: 2, title: "Panel", slug: "panel", length: 45 },
        ],
      }),
    ]);

    expect(options.map((option) => option.bookingUrl)).toEqual([
      "https://cal.com/aakash-kothari-gmxsgw/15min",
      "https://cal.com/acme/panel",
    ]);
  });

  test("drops hidden event types, whose booking pages do not resolve", () => {
    expect(
      toCalEventTypeOptions([
        buildGroup({
          eventTypes: [
            { id: 1, title: "Secret", slug: "secret", length: 15, hidden: true },
          ],
        }),
      ]),
    ).toEqual([]);
  });

  test("skips a group with no profile slug, which cannot address a page", () => {
    expect(
      toCalEventTypeOptions([buildGroup({ profile: { slug: null } })]),
    ).toEqual([]);
  });

  test("carries a missing length through as null rather than guessing one", () => {
    const [option] = toCalEventTypeOptions([
      buildGroup({
        eventTypes: [{ id: 1, title: "Chat", slug: "chat" }],
      }),
    ]);

    expect(option?.durationMinutes).toBeNull();
  });
});
