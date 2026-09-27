import { describe, expect, test } from "vitest";
import { toFilterToken } from "@/lib/helpers/common/to-filter-token";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toFilterToken", () => {
  test("lowercases and trims surrounding whitespace", () => {
    expect(toFilterToken("  Go  ")).toBe("go");
  });

  test("collapses a run of spaces into a single dash", () => {
    expect(toFilterToken("Phone screen")).toBe("phone-screen");
  });

  test("collapses a run of commas into a single dash", () => {
    expect(toFilterToken("Go,Rust")).toBe("go-rust");
  });

  test("collapses mixed whitespace and commas into one dash", () => {
    expect(toFilterToken("Go,  Rust   Lang")).toBe("go-rust-lang");
  });

  test("leaves an already-hyphenated value's hyphen alone", () => {
    expect(toFilterToken("Take-home")).toBe("take-home");
  });
});
