import { describe, expect, test } from "vitest";
import { AgenticCaptureSessionSource } from "@/lib/enums/agentic-profile";
import { normalizeGitRemote } from "@/lib/helpers/agentic-profile/normalize-git-remote";
import { agenticProjectAnnouncementSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const LOCAL_KEY = `local:${"a".repeat(64)}`;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("normalizeGitRemote", () => {
  test.each([
    ["git@github.com:Owner/Repo.git", "github.com/owner/repo"],
    ["https://github.com/owner/repo", "github.com/owner/repo"],
    ["https://github.com/owner/repo.git/", "github.com/owner/repo"],
    ["https://user:secret@github.com/owner/repo.git", "github.com/owner/repo"],
    ["ssh://git@github.com:22/owner/repo.git", "github.com/owner/repo"],
    ["git+ssh://git@github.com/owner/repo", "github.com/owner/repo"],
    ["github.com:owner/repo", "github.com/owner/repo"],
    ["git@gitlab.com:group/sub/repo.git", "gitlab.com/group/sub/repo"],
    ["  https://GitHub.com/Owner/Repo  ", "github.com/owner/repo"],
  ])("%s is keyed as %s", (remote, key) => {
    expect(normalizeGitRemote(remote)).toBe(key);
  });

  test.each([
    "/srv/git/repo.git",
    "../sibling",
    "file:///srv/git/repo.git",
    "C:\\code\\repo",
    "https://github.com/",
    "",
  ])("%s is not a network remote", (remote) => {
    expect(normalizeGitRemote(remote)).toBeNull();
  });
});

describe("agenticProjectAnnouncementSchema", () => {
  test("a key matching its remote passes", () => {
    const parsed = agenticProjectAnnouncementSchema.safeParse({
      projectKey: "github.com/owner/repo",
      displayName: "owner/repo",
      gitRemote: "git@github.com:owner/repo.git",
      source: AgenticCaptureSessionSource.Backfill,
    });
    expect(parsed.success).toBe(true);
  });

  test("a key naming another repository than its remote is refused", () => {
    const parsed = agenticProjectAnnouncementSchema.safeParse({
      projectKey: "github.com/someone-else/repo",
      displayName: "owner/repo",
      gitRemote: "git@github.com:owner/repo.git",
      source: AgenticCaptureSessionSource.Live,
    });
    expect(parsed.success).toBe(false);
  });

  test("without a remote the key must be a local digest", () => {
    const announce = (projectKey: string) =>
      agenticProjectAnnouncementSchema.safeParse({
        projectKey,
        displayName: "scratch",
        gitRemote: null,
        source: AgenticCaptureSessionSource.Live,
      }).success;

    expect(announce(LOCAL_KEY)).toBe(true);
    expect(announce("github.com/owner/repo")).toBe(false);
    expect(announce("local:not-a-digest")).toBe(false);
  });
});
