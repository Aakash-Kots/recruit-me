import { describe, expect, test } from "vitest";
import { readPushReflogEntry } from "@/lib/helpers/workbench/read-push-reflog-entry";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SHA_A = "a".repeat(40);
const SHA_B = "b".repeat(40);
const SHA_C = "c".repeat(40);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toReflog(entries: readonly (readonly [string, string])[]): string {
  return entries.map(([sha, subject]) => `${sha}\u0000${subject}`).join("\n");
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readPushReflogEntry", () => {
  test("a push reads where the remote branch was before it", () => {
    const reflog = toReflog([
      [SHA_C, "update by push"],
      [SHA_B, "update by push"],
      [SHA_A, "fetch: storing head"],
    ]);

    expect(readPushReflogEntry({ reflog, newSha: SHA_C })).toEqual({
      previousRemoteSha: SHA_B,
    });
  });

  test("the first push of a branch has no previous remote sha", () => {
    const reflog = toReflog([[SHA_A, "update by push"]]);

    expect(readPushReflogEntry({ reflog, newSha: SHA_A })).toEqual({
      previousRemoteSha: null,
    });
  });

  test.each(["fetch: fast-forward", "pull: fast-forward", "fetch --prune origin: forced-update"])(
    "a move written as %j is not a push",
    (subject) => {
      const reflog = toReflog([
        [SHA_B, subject],
        [SHA_A, "update by push"],
      ]);

      expect(readPushReflogEntry({ reflog, newSha: SHA_B })).toBeNull();
    },
  );

  // A fetch landing on a sha the candidate once pushed is still a fetch.
  test("only the newest entry for the sha counts", () => {
    const reflog = toReflog([
      [SHA_A, "fetch: forced-update"],
      [SHA_B, "update by push"],
      [SHA_A, "update by push"],
    ]);

    expect(readPushReflogEntry({ reflog, newSha: SHA_A })).toBeNull();
  });

  test("a sha missing from the reflog is not a push", () => {
    const reflog = toReflog([[SHA_A, "update by push"]]);

    expect(readPushReflogEntry({ reflog, newSha: SHA_B })).toBeNull();
    expect(readPushReflogEntry({ reflog: "", newSha: SHA_B })).toBeNull();
  });
});
