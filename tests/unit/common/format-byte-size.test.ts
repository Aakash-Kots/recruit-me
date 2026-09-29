import { describe, expect, test } from "vitest";
import { formatByteSize } from "@/lib/helpers/common/format-byte-size";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("formatByteSize", () => {
  test.each([
    [0, "0 B"],
    [812, "812 B"],
    [1_024, "1.0 KB"],
    [14_540, "14.2 KB"],
    [1_048_535, "1.0 MB"],
    [3_250_586, "3.1 MB"],
  ])("formats %d bytes as %s", (bytes, expected) => {
    expect(formatByteSize(bytes)).toBe(expected);
  });
});
