import { getTableName } from "drizzle-orm";
import { describe, expect, test, vi } from "vitest";
import {
  WORKBENCH_FOLLOW_UP_BRANCH_NAME,
  WORKBENCH_FOLLOW_UP_WORKTREE_ID,
  WORKBENCH_REPO_PATH,
} from "@/lib/constants/workbench";
import { WorkbenchBootstrapError } from "@/lib/errors/workbench";
import { daemonBootstrapSchema } from "@/lib/schemas";
import { assessment, assessmentRepository } from "@/server/db/schema";
import {
  createRecordingDatabase,
  type RecordedQuery,
} from "../_recording-database";

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));

const { loadDaemonBootstrap } = await import(
  "@/server/services/workbench/load-daemon-bootstrap"
);

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_1";
const SUBMISSION_HEAD_SHA = "c0ffee0000000000000000000000000000000000";

const REPOSITORY_ROW = {
  fullName: "telos-assessments/asm-1",
  defaultBranch: "main",
  baselineSha: "ba5e000000000000000000000000000000000000",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function respondWith(submissionHeadSha: string | null) {
  return (query: RecordedQuery): unknown[] => {
    switch (query.table) {
      case getTableName(assessmentRepository):
        return [REPOSITORY_ROW];
      case getTableName(assessment):
        return [
          {
            login: "octocat",
            githubUserDatabaseId: "583231",
            submissionHeadSha,
          },
        ];
      default:
        return [];
    }
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("loadDaemonBootstrap", () => {
  test("a box is pinned to the submitted commit with one built worktree", async () => {
    const { database } = createRecordingDatabase(
      respondWith(SUBMISSION_HEAD_SHA),
    );

    const bootstrap = await loadDaemonBootstrap({
      assessmentId: ASSESSMENT_ID,
      database,
    });

    expect(bootstrap.checkoutSha).toBe(SUBMISSION_HEAD_SHA);
    expect(bootstrap.worktrees).toEqual([
      expect.objectContaining({
        id: WORKBENCH_FOLLOW_UP_WORKTREE_ID,
        branchName: WORKBENCH_FOLLOW_UP_BRANCH_NAME,
        path: WORKBENCH_REPO_PATH,
        isDefault: true,
        createdFromSha: SUBMISSION_HEAD_SHA,
      }),
    ]);
    expect(daemonBootstrapSchema.safeParse(bootstrap).success).toBe(true);
  });

  test("a box with no submitted commit fails bootstrap", async () => {
    const { database } = createRecordingDatabase(respondWith(null));

    await expect(
      loadDaemonBootstrap({ assessmentId: ASSESSMENT_ID, database }),
    ).rejects.toBeInstanceOf(WorkbenchBootstrapError);
  });

  test("the schema refuses a bootstrap without a pinned commit", () => {
    const parsed = daemonBootstrapSchema.safeParse({
      checkoutSha: null,
      repository: REPOSITORY_ROW,
      identity: { name: "octocat", email: "octocat@example.com" },
      worktrees: [],
    });

    expect(parsed.success).toBe(false);
  });
});
