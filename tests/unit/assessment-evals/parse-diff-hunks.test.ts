import { describe, expect, test } from "vitest";
import {
  parseDiffHunks,
  toDiffHunkRange,
} from "@/lib/helpers/assessment-evals/parse-diff-hunks";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("parseDiffHunks", () => {
  test("splits a patch into its hunks, each with its own lines", () => {
    const hunks = parseDiffHunks(
      [
        "@@ -1,3 +1,4 @@",
        " import a from 'a';",
        "+import b from 'b';",
        " ",
        "@@ -20,2 +21,2 @@ function run() {",
        "-  return a;",
        "+  return b;",
      ].join("\n"),
    );
    expect(hunks).toHaveLength(2);
    expect(hunks[0]?.lines).toEqual([" import a from 'a';", "+import b from 'b';", " "]);
    expect(hunks[1]?.lines).toEqual(["-  return a;", "+  return b;"]);
  });

  test("writes omitted counts as 1 in the range", () => {
    const [hunk] = parseDiffHunks("@@ -1 +1 @@\n-a\n+b");
    expect(hunk?.range).toBe("@@ -1,1 +1,1 @@");
  });

  test("keeps the whole header but drops trailing section text from the range", () => {
    const [hunk] = parseDiffHunks("@@ -20,2 +21,2 @@ function run() {\n+x");
    expect(hunk?.header).toBe("@@ -20,2 +21,2 @@ function run() {");
    expect(hunk?.range).toBe("@@ -20,2 +21,2 @@");
  });

  test("drops the no-newline marker from a hunk's lines", () => {
    const [hunk] = parseDiffHunks(
      "@@ -1 +1 @@\n-old\n\\ No newline at end of file\n+new",
    );
    expect(hunk?.lines).toEqual(["-old", "+new"]);
  });

  test("parses an add-only hunk of a new file", () => {
    const [hunk] = parseDiffHunks("@@ -0,0 +1,2 @@\n+one\n+two");
    expect(hunk?.range).toBe("@@ -0,0 +1,2 @@");
    expect(hunk?.lines).toEqual(["+one", "+two"]);
  });
});

describe("toDiffHunkRange", () => {
  test("is null for anything that is not a hunk header", () => {
    expect(toDiffHunkRange("+@@ not a header")).toBeNull();
    expect(toDiffHunkRange("lines 1-3")).toBeNull();
  });
});
