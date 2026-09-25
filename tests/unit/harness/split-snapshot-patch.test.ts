import { describe, expect, test } from "vitest";
import { splitSnapshotPatch } from "@/lib/helpers/harness/split-snapshot-patch";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const APP_DIFF = [
  "diff --git a/src/app.ts b/src/app.ts",
  "index 1111111..2222222 100644",
  "--- a/src/app.ts",
  "+++ b/src/app.ts",
  "@@ -1,2 +1,2 @@",
  "-export const one = 1;",
  "+export const one = 11;",
  " export const two = 2;",
  "",
].join("\n");

const RENAME_DIFF = [
  "diff --git a/old.ts b/new.ts",
  "similarity index 80%",
  "rename from old.ts",
  "rename to new.ts",
  "index 3333333..4444444 100644",
  "--- a/old.ts",
  "+++ b/new.ts",
  "@@ -1 +1 @@",
  "-a",
  "+b",
  "",
].join("\n");

const BINARY_DIFF = [
  "diff --git a/logo.png b/logo.png",
  "index 5555555..6666666 100644",
  "Binary files a/logo.png and b/logo.png differ",
  "",
].join("\n");

const SECRET_FILE_DIFF = [
  "diff --git a/config/.env.local b/config/.env.local",
  "new file mode 100644",
  "index 0000000..7777777",
  "--- /dev/null",
  "+++ b/config/.env.local",
  "@@ -0,0 +1 @@",
  "+API_KEY=hunter2",
  "",
].join("\n");

const TOKEN_DIFF = [
  "diff --git a/deploy.sh b/deploy.sh",
  "new file mode 100644",
  "index 0000000..8888888",
  "--- /dev/null",
  "+++ b/deploy.sh",
  "@@ -0,0 +1 @@",
  `+export GH=ghp_${"a".repeat(36)}`,
  "",
].join("\n");

const DELETE_DIFF = [
  "diff --git a/gone.ts b/gone.ts",
  "deleted file mode 100644",
  "index 9999999..0000000",
  "--- a/gone.ts",
  "+++ /dev/null",
  "@@ -1 +0,0 @@",
  "-bye",
  "",
].join("\n");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("splitSnapshotPatch", () => {
  test("splits git's diff into one entry per file, paths without a/ and b/", () => {
    const files = splitSnapshotPatch({
      patch: `${APP_DIFF}${RENAME_DIFF}${DELETE_DIFF}`,
      truncated: false,
    });

    expect(files.map(({ path, previousPath }) => ({ path, previousPath }))).toEqual([
      { path: "src/app.ts", previousPath: null },
      { path: "new.ts", previousPath: "old.ts" },
      { path: "gone.ts", previousPath: null },
    ]);
    expect(files[0]?.hunks[0]?.lines).toEqual([
      "-export const one = 1;",
      "+export const one = 11;",
      " export const two = 2;",
    ]);
  });

  test("drops binary files and credential files", () => {
    const files = splitSnapshotPatch({
      patch: `${BINARY_DIFF}${SECRET_FILE_DIFF}${APP_DIFF}`,
      truncated: false,
    });

    expect(files.map((file) => file.path)).toEqual(["src/app.ts"]);
  });

  test("redacts a credential inside an ordinary file", () => {
    const [file] = splitSnapshotPatch({ patch: TOKEN_DIFF, truncated: false });

    expect(file?.hunks[0]?.lines).toEqual(["+export GH=[redacted]"]);
  });

  test("drops the file a truncated patch was cut inside", () => {
    const cutRename = RENAME_DIFF.slice(0, RENAME_DIFF.indexOf("-a"));
    const files = splitSnapshotPatch({
      patch: `${APP_DIFF}${cutRename}`,
      truncated: true,
    });

    expect(files.map((file) => file.path)).toEqual(["src/app.ts"]);
  });

  test("a truncated patch holding only a partial file yields nothing", () => {
    expect(
      splitSnapshotPatch({ patch: APP_DIFF.slice(0, 120), truncated: true }),
    ).toEqual([]);
  });

  test("an empty patch yields nothing", () => {
    expect(splitSnapshotPatch({ patch: "", truncated: false })).toEqual([]);
  });
});
