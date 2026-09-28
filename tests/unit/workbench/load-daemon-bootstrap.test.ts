import { getTableName } from "drizzle-orm";
import { describe, expect, test, vi } from "vitest";
import {
  WORKBENCH_FOLLOW_UP_BRANCH_NAME,
  WORKBENCH_FOLLOW_UP_WORKTREE_ID,
  WORKBENCH_REPO_PATH,
} from "@/lib/constants/workbench";
import { SandboxPurpose } from "@/lib/enums/workbench";
import { WorkbenchBootstrapError } from "@/lib/errors/workbench";
import { daemonBootstrapSchema } from "@/lib/schemas";
import {
  assessment,
  assessmentAgentSession,
  assessmentRepository,
  assessmentWorktree,
} from "@/server/db/schema";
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
  fullName: "recruit-me-assessments/asm-1",
  defaultBranch: "main",
  baselineSha: "ba5e000000000000000000000000000000000000",
};

const WORK_WORKTREE_ROW = {
  id: "wt_1",
  name: "Main",
  slug: "main",
  branchName: "workbench/main",
  path: WORKBENCH_REPO_PATH,
  isDefault: true,
  createdFromSha: null,
};

const AGENT_SESSION_ROW = {
  id: "ags_1",
  worktreeId: "wt_1",
  providerSessionId: "claude_1",
  maxOrdinal: 6,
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
      case getTableName(assessmentWorktree):
        return [WORK_WORKTREE_ROW];
      case getTableName(assessmentAgentSession):
        return [AGENT_SESSION_ROW];
      default:
        return [];
    }
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("loadDaemonBootstrap", () => {
  test("a work box gets its stored worktrees and sessions and no pinned commit", async () => {
    const { database } = createRecordingDatabase(respondWith(null));

    const bootstrap = await loadDaemonBootstrap({
      assessmentId: ASSESSMENT_ID,
      purpose: SandboxPurpose.Work,
      database,
    });

    expect(bootstrap.mode).toBe(SandboxPurpose.Work);
    expect(bootstrap.checkoutSha).toBeNull();
    expect(bootstrap.worktrees).toEqual([WORK_WORKTREE_ROW]);
    expect(bootstrap.agentSessions).toEqual([
      {
        id: "ags_1",
        worktreeId: "wt_1",
        providerSessionId: "claude_1",
        nextOrdinal: 7,
      },
    ]);
    expect(daemonBootstrapSchema.safeParse(bootstrap).success).toBe(true);
  });

  test("a follow-up box is pinned to the submitted commit with one built worktree", async () => {
    const { database, queries } = createRecordingDatabase(
      respondWith(SUBMISSION_HEAD_SHA),
    );

    const bootstrap = await loadDaemonBootstrap({
      assessmentId: ASSESSMENT_ID,
      purpose: SandboxPurpose.FollowUp,
      database,
    });

    expect(bootstrap.mode).toBe(SandboxPurpose.FollowUp);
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
    expect(bootstrap.agentSessions).toEqual([]);
    expect(daemonBootstrapSchema.safeParse(bootstrap).success).toBe(true);

    const tables = queries().map((query) => query.table);
    expect(tables).not.toContain(getTableName(assessmentWorktree));
    expect(tables).not.toContain(getTableName(assessmentAgentSession));
  });

  test("a follow-up box with no submitted commit fails bootstrap", async () => {
    const { database } = createRecordingDatabase(respondWith(null));

    await expect(
      loadDaemonBootstrap({
        assessmentId: ASSESSMENT_ID,
        purpose: SandboxPurpose.FollowUp,
        database,
      }),
    ).rejects.toBeInstanceOf(WorkbenchBootstrapError);
  });

  test("the schema refuses a follow-up bootstrap without a pinned commit", () => {
    const parsed = daemonBootstrapSchema.safeParse({
      mode: SandboxPurpose.FollowUp,
      checkoutSha: null,
      repository: REPOSITORY_ROW,
      identity: { name: "octocat", email: "octocat@example.com" },
      worktrees: [],
      agentSessions: [],
    });

    expect(parsed.success).toBe(false);
  });
});
