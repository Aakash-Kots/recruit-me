import { describe, expect, test } from "vitest";
import { FollowUpDiffLineKind } from "@/lib/enums/assessment-follow-ups";
import { parseFollowUpPatch } from "@/lib/helpers/assessment-follow-ups/parse-follow-up-patch";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MODIFIED_FILE = `diff --git a/src/cache.ts b/src/cache.ts
index 1111111..2222222 100644
--- a/src/cache.ts
+++ b/src/cache.ts
@@ -1,3 +1,4 @@
 export const TTL = 60;
-export const SIZE = 10;
+export const SIZE = 100;
+export const EVICT = true;
 export default TTL;
`;

const RENAMED_FILE = `diff --git a/src/old-name.ts b/src/new-name.ts
similarity index 90%
rename from src/old-name.ts
rename to src/new-name.ts
index 3333333..4444444 100644
--- a/src/old-name.ts
+++ b/src/new-name.ts
@@ -1 +1 @@
-export const a = 1;
+export const a = 2;
`;

const BINARY_FILE = `diff --git a/logo.png b/logo.png
new file mode 100644
index 0000000..5555555
Binary files /dev/null and b/logo.png differ
`;

const DELETED_FILE = `diff --git a/src/gone.ts b/src/gone.ts
deleted file mode 100644
index 6666666..0000000
--- a/src/gone.ts
+++ /dev/null
@@ -1,2 +0,0 @@
-export const gone = 1;
-export const alsoGone = 2;
`;

const ADDED_FILE_WITHOUT_TRAILING_NEWLINE = `diff --git a/src/fresh.ts b/src/fresh.ts
new file mode 100644
index 0000000..7777777
--- /dev/null
+++ b/src/fresh.ts
@@ -0,0 +1 @@
+export const fresh = true;
\\ No newline at end of file
`;

const UNLIMITED = Number.MAX_SAFE_INTEGER;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("parseFollowUpPatch", () => {
  test("an empty patch has no files", () => {
    expect(parseFollowUpPatch({ patch: "", maxRenderedLines: UNLIMITED })).toEqual(
      { files: [], hiddenLineCount: 0 },
    );
  });

  test("counts a modified file's lines and strips git's path prefixes", () => {
    const { files } = parseFollowUpPatch({
      patch: MODIFIED_FILE,
      maxRenderedLines: UNLIMITED,
    });

    expect(files).toEqual([
      {
        path: "src/cache.ts",
        previousPath: null,
        additions: 2,
        deletions: 1,
        isBinary: false,
        hunks: [
          {
            oldStart: 1,
            newStart: 1,
            lines: [
              { kind: FollowUpDiffLineKind.Context, text: "export const TTL = 60;" },
              { kind: FollowUpDiffLineKind.Removed, text: "export const SIZE = 10;" },
              { kind: FollowUpDiffLineKind.Added, text: "export const SIZE = 100;" },
              { kind: FollowUpDiffLineKind.Added, text: "export const EVICT = true;" },
              { kind: FollowUpDiffLineKind.Context, text: "export default TTL;" },
            ],
          },
        ],
      },
    ]);
  });

  test("names a renamed file by its new path and keeps the old one", () => {
    const [renamed] = parseFollowUpPatch({
      patch: RENAMED_FILE,
      maxRenderedLines: UNLIMITED,
    }).files;

    expect(renamed).toMatchObject({
      path: "src/new-name.ts",
      previousPath: "src/old-name.ts",
      additions: 1,
      deletions: 1,
    });
  });

  test("marks a binary file, which has no hunks", () => {
    const [binary] = parseFollowUpPatch({
      patch: BINARY_FILE,
      maxRenderedLines: UNLIMITED,
    }).files;

    expect(binary).toMatchObject({
      path: "logo.png",
      previousPath: null,
      isBinary: true,
      hunks: [],
    });
  });

  test("names a deleted file by its old path", () => {
    const [deleted] = parseFollowUpPatch({
      patch: DELETED_FILE,
      maxRenderedLines: UNLIMITED,
    }).files;

    expect(deleted).toMatchObject({
      path: "src/gone.ts",
      previousPath: null,
      additions: 0,
      deletions: 2,
    });
  });

  test("drops the no-newline note rather than showing it as a line", () => {
    const [added] = parseFollowUpPatch({
      patch: ADDED_FILE_WITHOUT_TRAILING_NEWLINE,
      maxRenderedLines: UNLIMITED,
    }).files;

    expect(added?.hunks[0]?.lines).toEqual([
      { kind: FollowUpDiffLineKind.Added, text: "export const fresh = true;" },
    ]);
  });

  test("stops rendering at the line budget but keeps every file's counts", () => {
    const diff = parseFollowUpPatch({
      patch: `${MODIFIED_FILE}${RENAMED_FILE}${DELETED_FILE}`,
      maxRenderedLines: 6,
    });

    expect(diff.hiddenLineCount).toBe(3);
    expect(diff.files.map((file) => file.hunks.flatMap((hunk) => hunk.lines).length)).toEqual([5, 1, 0]);
    expect(diff.files[1]).toMatchObject({ additions: 1, deletions: 1 });
    expect(diff.files[2]).toMatchObject({ deletions: 2, hunks: [] });
  });

  test("drops a last file whose hunk the byte cap cut short", () => {
    const { files } = parseFollowUpPatch({
      patch: `${MODIFIED_FILE}diff --git a/src/cut.ts b/src/cut.ts\n--- a/src/cut.ts\n+++ b/src/cut.ts\n@@ -1,3 +1,3 @@\n context\n-remov`,
      maxRenderedLines: UNLIMITED,
    });

    expect(files.map((file) => file.path)).toEqual(["src/cache.ts"]);
  });

  test("drops only a file whose hunk count is wrong and counts its lines as hidden", () => {
    const miscounted = `diff --git a/src/bad.ts b/src/bad.ts\n--- a/src/bad.ts\n+++ b/src/bad.ts\n@@ -1,9 +1,9 @@\n-old\n+new\n`;
    const diff = parseFollowUpPatch({
      patch: `${MODIFIED_FILE}${miscounted}${RENAMED_FILE}`,
      maxRenderedLines: UNLIMITED,
    });

    expect(diff.files.map((file) => file.path)).toEqual([
      "src/cache.ts",
      "src/new-name.ts",
    ]);
    expect(diff.hiddenLineCount).toBe(2);
  });
});
