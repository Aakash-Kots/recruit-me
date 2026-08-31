import { describe, expect, test } from "vitest";
import { cn } from "@/lib/helpers/common/cn";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////
// Sample test proving the runner + path alias + setup wiring works.
// Replace with real domain tests under tests/unit/<domain>/.

describe("cn", () => {
  test("merges conflicting tailwind classes, last wins", () => {
    expect(cn("p-2", "p-4")).toBe("p-4");
  });

  test("drops falsey values", () => {
    expect(cn("a", false, undefined, "b")).toBe("a b");
  });
});
