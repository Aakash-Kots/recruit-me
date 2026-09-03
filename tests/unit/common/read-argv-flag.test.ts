import { describe, expect, test } from "vitest";
import { readArgvFlag } from "@/lib/helpers/common/read-argv-flag";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readArgvFlag", () => {
  test("reads the value after the equals sign", () => {
    expect(readArgvFlag(["--fixtures=8"], "--fixtures")).toBe("8");
  });

  test("a flag that was not passed reads as null", () => {
    expect(readArgvFlag(["--confirm"], "--fixtures")).toBe(null);
  });

  // The bare flag is a different argument from the valued one, and treating it
  // as an empty value would let --fixtures through as a zero.
  test("the bare flag without a value reads as null", () => {
    expect(readArgvFlag(["--fixtures"], "--fixtures")).toBe(null);
  });

  test("an explicitly empty value is not null", () => {
    expect(readArgvFlag(["--arm="], "--arm")).toBe("");
  });

  // Model slugs carry slashes, colons and dots, and a value is taken whole.
  test("only the first equals sign splits the argument", () => {
    expect(readArgvFlag(["--arm=z-ai/glm-5.3-flash"], "--arm")).toBe(
      "z-ai/glm-5.3-flash",
    );
  });

  test("a flag whose name is a prefix of another is not matched", () => {
    expect(readArgvFlag(["--fixtures-only=3"], "--fixtures")).toBe(null);
  });

  test("the first occurrence wins", () => {
    expect(readArgvFlag(["--arm=first", "--arm=second"], "--arm")).toBe("first");
  });

  test("an empty argument list reads as null", () => {
    expect(readArgvFlag([], "--arm")).toBe(null);
  });
});
