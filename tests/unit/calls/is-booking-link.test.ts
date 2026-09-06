import { describe, expect, test } from "vitest";
import { CallLinkKind } from "@/lib/enums/calls";
import { isBookingLink } from "@/lib/helpers/calls/is-booking-link";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("isBookingLink", () => {
  test("reads the scheduling services as booking pages", () => {
    expect(isBookingLink(CallLinkKind.CalCom)).toBe(true);
    expect(isBookingLink(CallLinkKind.Calendly)).toBe(true);
  });

  test("reads a meeting room as somewhere to walk into", () => {
    expect(isBookingLink(CallLinkKind.Zoom)).toBe(false);
    expect(isBookingLink(CallLinkKind.GoogleMeet)).toBe(false);
    expect(isBookingLink(CallLinkKind.MicrosoftTeams)).toBe(false);
  });

  test("gives an unclassified link the benefit of the doubt as a room", () => {
    expect(isBookingLink(CallLinkKind.Other)).toBe(false);
  });
});
