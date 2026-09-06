import { describe, expect, test } from "vitest";
import { CallBookingSource } from "@/lib/enums/calls";
import { toCallBookingSource } from "@/lib/helpers/calls/to-call-booking-source";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toCallBookingSource", () => {
  test("reads a stored source back as the enum", () => {
    expect(toCallBookingSource("cal_com")).toBe(CallBookingSource.CalCom);
  });

  // Every call booked before the integration existed was booked by hand, which
  // is exactly what a null column means here.
  test("a call predating the column is manual", () => {
    expect(toCallBookingSource(null)).toBe(CallBookingSource.Manual);
  });

  test("a source this build does not know is manual", () => {
    expect(toCallBookingSource("calendly")).toBe(CallBookingSource.Manual);
  });
});
