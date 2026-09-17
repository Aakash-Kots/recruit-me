import { describe, expect, test } from "vitest";
import { isValidTimeZone } from "@/lib/helpers/common/is-valid-time-zone";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("isValidTimeZone", () => {
  test("accepts standard IANA zones", () => {
    expect(isValidTimeZone("UTC")).toBe(true);
    expect(isValidTimeZone("America/New_York")).toBe(true);
  });

  test("accepts an alias Intl.supportedValuesOf omits", () => {
    expect(isValidTimeZone("Asia/Calcutta")).toBe(true);
  });

  test("refuses a zone that does not exist", () => {
    expect(isValidTimeZone("Not/AZone")).toBe(false);
  });

  test("refuses an empty string", () => {
    expect(isValidTimeZone("")).toBe(false);
  });
});
