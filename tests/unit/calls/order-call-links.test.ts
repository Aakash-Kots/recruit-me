import { describe, expect, test } from "vitest";
import { CallLinkKind } from "@/lib/enums/calls";
import { orderCallLinks } from "@/lib/helpers/calls/order-call-links";
import type { CallLinkSummary } from "@/lib/types/calls";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const CREATED_AT = new Date("2026-09-01T10:00:00Z");

const ZOOM_LINK: CallLinkSummary = {
  id: "link-zoom",
  label: "Zoom room",
  url: "https://zoom.us/j/1",
  kind: CallLinkKind.Zoom,
  isDefault: false,
  createdAt: CREATED_AT,
};

const MEET_LINK: CallLinkSummary = {
  id: "link-meet",
  label: "Founder Meet",
  url: "https://meet.google.com/abc",
  kind: CallLinkKind.GoogleMeet,
  isDefault: false,
  createdAt: CREATED_AT,
};

const DEFAULT_LINK: CallLinkSummary = {
  id: "link-cal",
  label: "Screening calendar",
  url: "https://cal.com/northwind",
  kind: CallLinkKind.CalCom,
  isDefault: true,
  createdAt: CREATED_AT,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("orderCallLinks", () => {
  test("puts the default link first, whatever its name", () => {
    const ordered = orderCallLinks([ZOOM_LINK, MEET_LINK, DEFAULT_LINK]);
    expect(ordered[0]?.id).toBe(DEFAULT_LINK.id);
  });

  test("sorts the remaining links by name", () => {
    const ordered = orderCallLinks([ZOOM_LINK, DEFAULT_LINK, MEET_LINK]);
    expect(ordered.map((link) => link.id)).toEqual([
      DEFAULT_LINK.id,
      MEET_LINK.id,
      ZOOM_LINK.id,
    ]);
  });

  test("leaves the input array in its original order", () => {
    const callLinks = [ZOOM_LINK, MEET_LINK, DEFAULT_LINK];
    orderCallLinks(callLinks);
    expect(callLinks.map((link) => link.id)).toEqual([
      ZOOM_LINK.id,
      MEET_LINK.id,
      DEFAULT_LINK.id,
    ]);
  });

  test("returns an empty list for a workspace with no links", () => {
    expect(orderCallLinks([])).toEqual([]);
  });
});
