import { describe, expect, test } from "vitest";
import {
  describeStartWindow,
  describeTimedFormat,
} from "@/lib/helpers/assessments/describe-timed-format";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("describeStartWindow", () => {
  test("uses days when the window divides evenly into them", () => {
    expect(describeStartWindow(24)).toBe("1 day");
    expect(describeStartWindow(72)).toBe("3 days");
  });

  test("uses hours otherwise", () => {
    expect(describeStartWindow(1)).toBe("1 hour");
    expect(describeStartWindow(36)).toBe("36 hours");
  });
});

describe("describeTimedFormat", () => {
  test("states the limit and a window counted from acceptance", () => {
    expect(
      describeTimedFormat({ timeLimitMinutes: 90, startWindowHours: 48 }),
    ).toBe("90-minute timed assessment. Start within 2 days of accepting.");
  });

  test("points at the invitation expiry when there is no window", () => {
    expect(
      describeTimedFormat({ timeLimitMinutes: 120, startWindowHours: null }),
    ).toBe(
      "120-minute timed assessment. Start before your invitation expires.",
    );
  });
});
