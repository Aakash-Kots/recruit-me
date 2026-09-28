import { describe, expect, test } from "vitest";
import { parseChangedLineRanges } from "@/lib/helpers/assessment-evals/parse-changed-line-ranges";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const ADDED_FILE = [
  "diff --git a/src/new.ts b/src/new.ts",
  "new file mode 100644",
  "index 0000000..1111111",
  "--- /dev/null",
  "+++ b/src/new.ts",
  "@@ -0,0 +1,12 @@",
  "+export const a = 1;",
].join("\n");

const MODIFIED_FILE = [
  "diff --git a/src/queue.ts b/src/queue.ts",
  "index 1111111..2222222 100644",
  "--- a/src/queue.ts",
  "+++ b/src/queue.ts",
  "@@ -2 +2 @@ export class Queue {",
  "-  a",
  "+  b",
  "@@ -10,0 +11,3 @@ export class Queue {",
  "+  c",
  "@@ -20,4 +23,0 @@ export class Queue {",
  "-  gone",
  "@@ -30,2 +30,2 @@",
  "+++ not a header, just an added line starting with ++",
].join("\n");

const DELETED_FILE = [
  "diff --git a/src/old.ts b/src/old.ts",
  "deleted file mode 100644",
  "--- a/src/old.ts",
  "+++ /dev/null",
  "@@ -1,5 +0,0 @@",
  "-export const old = 1;",
].join("\n");

const RENAMED_FILE = [
  "diff --git a/src/before.ts b/src/after.ts",
  "similarity index 80%",
  "rename from src/before.ts",
  "rename to src/after.ts",
  "--- a/src/before.ts",
  "+++ b/src/after.ts",
  "@@ -4,0 +5 @@",
  "+const more = 1;",
].join("\n");

const QUOTED_FILES = [
  'diff --git "a/src/\\303\\251.ts" "b/src/\\303\\251.ts"',
  '--- "a/src/\\303\\251.ts"',
  '+++ "b/src/\\303\\251.ts"',
  "@@ -1 +1 @@",
  "diff --git a/my file.ts b/my file.ts",
  "--- a/my file.ts\t",
  "+++ b/my file.ts\t",
  "@@ -3 +3,2 @@",
].join("\n");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("parseChangedLineRanges", () => {
  test("covers a whole added file with one range", () => {
    expect(parseChangedLineRanges(ADDED_FILE).get("src/new.ts")).toEqual([{ start: 1, end: 12 }]);
  });

  test("reads every hunk of a modified file, skipping pure deletions", () => {
    expect(parseChangedLineRanges(MODIFIED_FILE).get("src/queue.ts")).toEqual([
      { start: 2, end: 2 },
      { start: 11, end: 13 },
      { start: 30, end: 31 },
    ]);
  });

  test("skips a deleted file", () => {
    const ranges = parseChangedLineRanges([DELETED_FILE, ADDED_FILE].join("\n"));
    expect([...ranges.keys()]).toEqual(["src/new.ts"]);
  });

  test("keys a renamed file by its new path, reading an omitted count as one line", () => {
    expect(parseChangedLineRanges(RENAMED_FILE)).toEqual(
      new Map([["src/after.ts", [{ start: 5, end: 5 }]]]),
    );
  });

  test("unquotes C-quoted paths and drops the tab after a path with a space", () => {
    const ranges = parseChangedLineRanges(QUOTED_FILES);
    expect(ranges.get("src/é.ts")).toEqual([{ start: 1, end: 1 }]);
    expect(ranges.get("my file.ts")).toEqual([{ start: 3, end: 4 }]);
  });

  test("reads nothing from an empty diff", () => {
    expect(parseChangedLineRanges("").size).toBe(0);
  });
});
