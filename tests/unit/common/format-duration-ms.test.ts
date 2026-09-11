import { describe, expect, test } from "vitest";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("formatDurationMs", () => {
  test.each([
    [0, "0 ms"],
    [412, "412 ms"],
    [999.6, "1.0 s"],
    [12_400, "12.4 s"],
    [59_960, "1m 00s"],
    [192_000, "3m 12s"],
    [185_000, "3m 05s"],
    [3_599_700, "1h 00m"],
    [3_840_000, "1h 04m"],
  ])("%d ms reads as %s", (ms, expected) => {
    expect(formatDurationMs(ms)).toBe(expected);
  });

  test("a negative duration keeps its sign", () => {
    expect(formatDurationMs(-412)).toBe("−412 ms");
  });
});
