import { describe, expect, test } from "vitest";
import { matchesCapturePath } from "@/lib/helpers/capture-query/matches-capture-path";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("matchesCapturePath", () => {
  test("a file matches itself only", () => {
    expect(
      matchesCapturePath({ path: "src/app.ts", query: "src/app.ts" }),
    ).toBe(true);
    expect(
      matchesCapturePath({ path: "src/app.tsx", query: "src/app.ts" }),
    ).toBe(false);
  });

  test("a directory matches what's under it, with or without its slash", () => {
    expect(matchesCapturePath({ path: "src/lib/a.ts", query: "src/lib" })).toBe(
      true,
    );
    expect(
      matchesCapturePath({ path: "src/lib/deep/a.ts", query: "src/lib/" }),
    ).toBe(true);
  });

  test("a sibling sharing the directory's prefix doesn't match", () => {
    expect(
      matchesCapturePath({ path: "src/library.ts", query: "src/lib" }),
    ).toBe(false);
  });
});
