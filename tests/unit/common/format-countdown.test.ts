import { describe, expect, test } from "vitest";
import { formatCountdown } from "@/lib/helpers/common/format-countdown";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("formatCountdown", () => {
  test.each([
    [300, "5:00"],
    [61, "1:01"],
    [60, "1:00"],
    [42, "0:42"],
    [9, "0:09"],
    [0, "0:00"],
    [-5, "0:00"],
  ])("formats %i seconds as %s", (seconds, expected) => {
    expect(formatCountdown(seconds)).toBe(expected);
  });
});
