import { describe, expect, test } from "vitest";
import { WORKBENCH_BRANCH_PUSH_MAX_SHAS } from "@/lib/constants/workbench";
import { AssessmentSessionEventKind } from "@/lib/enums/workbench";
import { toBranchPushDraft } from "@/lib/helpers/workbench/to-branch-push-draft";
import type { WorkbenchWorktree } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const HEAD_SHA = "c".repeat(40);
const PREVIOUS_SHA = "a".repeat(40);

const WORKTREES: WorkbenchWorktree[] = [
  {
    id: "worktree-main",
    name: "main",
    slug: "main",
    branchName: "main",
    path: "/home/user/repo",
    isDefault: true,
    createdFromSha: PREVIOUS_SHA,
  },
  {
    id: "worktree-feature",
    name: "Feature",
    slug: "feature",
    branchName: "workbench/feature",
    path: "/home/user/worktrees/feature",
    isDefault: false,
    createdFromSha: PREVIOUS_SHA,
  },
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toShas(count: number): string[] {
  return Array.from({ length: count }, (_, index) =>
    index.toString(16).padStart(40, "0"),
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toBranchPushDraft", () => {
  test("a push lands on the worktree that owns its branch", () => {
    expect(
      toBranchPushDraft({
        branch: "workbench/feature",
        headSha: HEAD_SHA,
        previousRemoteSha: PREVIOUS_SHA,
        pushedShas: [HEAD_SHA],
        worktrees: WORKTREES,
      }),
    ).toEqual({
      kind: AssessmentSessionEventKind.BranchPushed,
      worktreeId: "worktree-feature",
      agentSessionId: null,
      payload: {
        branch: "workbench/feature",
        headSha: HEAD_SHA,
        previousRemoteSha: PREVIOUS_SHA,
        pushedShas: [HEAD_SHA],
        shasTruncated: false,
      },
    });
  });

  test("a branch no worktree owns produces no draft", () => {
    expect(
      toBranchPushDraft({
        branch: "scratch",
        headSha: HEAD_SHA,
        previousRemoteSha: null,
        pushedShas: [HEAD_SHA],
        worktrees: WORKTREES,
      }),
    ).toBeNull();
  });

  test("exactly the cap is kept whole", () => {
    const draft = toBranchPushDraft({
      branch: "main",
      headSha: HEAD_SHA,
      previousRemoteSha: PREVIOUS_SHA,
      pushedShas: toShas(WORKBENCH_BRANCH_PUSH_MAX_SHAS),
      worktrees: WORKTREES,
    });

    expect(draft?.payload).toMatchObject({ shasTruncated: false });
  });

  test("one past the cap is cut to the cap and flagged", () => {
    const pushedShas = toShas(WORKBENCH_BRANCH_PUSH_MAX_SHAS + 1);
    const draft = toBranchPushDraft({
      branch: "main",
      headSha: HEAD_SHA,
      previousRemoteSha: PREVIOUS_SHA,
      pushedShas,
      worktrees: WORKTREES,
    });

    expect(draft?.payload).toMatchObject({
      pushedShas: pushedShas.slice(0, WORKBENCH_BRANCH_PUSH_MAX_SHAS),
      shasTruncated: true,
    });
  });
});
