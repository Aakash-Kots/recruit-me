import { describe, expect, test } from "vitest";
import { buildBookingUrl } from "@/lib/helpers/calls/build-booking-url";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildBookingUrl", () => {
  // Both carriers always: metadata needs no workspace setup, the booking
  // question survives paths where metadata does not, and a query parameter a
  // booking page does not recognise is simply ignored.
  test("carries the token as both metadata and a booking answer", () => {
    const built = new URL(
      buildBookingUrl({
        callLinkUrl: "https://cal.com/acme/intro-30",
        token: "rm_abcdef123",
      }),
    );

    expect(built.searchParams.get("metadata[recruitMeRef]")).toBe("rm_abcdef123");
    expect(built.searchParams.get("recruitMeRef")).toBe("rm_abcdef123");
  });

  test("preserves a query the saved link already carried", () => {
    const built = new URL(
      buildBookingUrl({
        callLinkUrl: "https://cal.com/acme/intro-30?duration=45",
        token: "rm_abcdef123",
      }),
    );

    expect(built.searchParams.get("duration")).toBe("45");
    expect(built.pathname).toBe("/acme/intro-30");
  });

  test("replaces a token a link was already built with", () => {
    const once = buildBookingUrl({
      callLinkUrl: "https://cal.com/acme/intro-30",
      token: "rm_first00000",
    });
    const twice = new URL(
      buildBookingUrl({ callLinkUrl: once, token: "rm_second0000" }),
    );

    expect(twice.searchParams.getAll("recruitMeRef")).toEqual(["rm_second0000"]);
    expect(twice.searchParams.get("metadata[recruitMeRef]")).toBe(
      "rm_second0000",
    );
  });

  test("throws on something that is not a link at all", () => {
    expect(() =>
      buildBookingUrl({ callLinkUrl: "acme/intro-30", token: "rm_abcdef123" }),
    ).toThrow();
  });
});
