import { describe, expect, test } from "vitest";
import { toGitCommitIdentity } from "@/lib/helpers/workbench/to-git-commit-identity";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toGitCommitIdentity", () => {
  // GitHub only links a commit to an account when the address matches this form.
  test("the email is the account's own noreply address", () => {
    expect(
      toGitCommitIdentity({ login: "octocat", githubUserDatabaseId: "583231" }),
    ).toEqual({
      name: "octocat",
      email: "583231+octocat@users.noreply.github.com",
    });
  });
});
