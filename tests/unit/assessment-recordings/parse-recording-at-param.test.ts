import { describe, expect, test } from "vitest";
import { parseRecordingAtParam } from "@/lib/helpers/assessment-recordings/parse-recording-at-param";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("parseRecordingAtParam", () => {
  test.each(["2026-09-29T10:15:30Z", "2026-09-29T10:15:30.250Z"])(
    "reads the full ISO instant %s",
    (value) => {
      expect(parseRecordingAtParam(value)).toEqual(new Date(value));
    },
  );

  test.each([null, "", "5", "2026-09-29", "2026-09-29T10:15:30+02:00", "2026-13-45T99:99:99Z"])(
    "returns null for %s",
    (value) => {
      expect(parseRecordingAtParam(value)).toBeNull();
    },
  );
});
