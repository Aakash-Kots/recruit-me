import { and, count, eq } from "drizzle-orm";
import {
  WORKBENCH_BRANCH_PREFIX,
  WORKBENCH_MAX_WORKTREES,
  WORKBENCH_WORKTREES_DIR,
} from "@/lib/constants/workbench";
import {
  AssessmentEnvironment,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { WorktreeStatus } from "@/lib/enums/workbench";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import {
  WorkbenchBootstrapError,
  WorkbenchNotOpenableError,
  WorktreeLimitError,
  WorktreeNotFoundError,
} from "@/lib/errors/workbench";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import { slugifyWorktreeName } from "@/lib/helpers/workbench/slugify-worktree-name";
import { toWorktreeStatus } from "@/lib/helpers/workbench/to-worktree-status";
import type { WorktreeCreateResult } from "@/lib/types/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentRepository, assessmentWorktree } from "@/server/db/schema";
import { findAssessmentForCandidate } from "@/server/services/assessments/helpers";
import {
  findWorktreeForCandidate,
  resolveUniqueWorktreeSlug,
  toWorkbenchWorktree,
} from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateWorktreeInput = {
  userId: string;
  assessmentId: string;
  name: string;
  /** A worktree id to branch from its tip, or null for the default branch. */
  base: string | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Postgres owns the record: the row exists before the daemon materializes it, so
// the candidate never chooses the slug, branch, or path — this service does.
/** Create a new worktree on an in-progress assessment, returning its base to materialize from. */
export async function createWorktree({
  userId,
  assessmentId,
  name,
  base,
  database = db,
}: CreateWorktreeInput): Promise<WorktreeCreateResult> {
  const assessment = await findAssessmentForCandidate({
    userId,
    assessmentId,
    database,
  });
  if (!assessment) throw new AssessmentNotFoundError();

  if (
    toAssessmentEnvironment(assessment.environment) !==
    AssessmentEnvironment.Workbench
  ) {
    throw new WorkbenchNotOpenableError(
      "This assessment is worked on locally, not in a workbench",
    );
  }
  if (toAssessmentStatus(assessment.status) !== AssessmentStatus.InProgress) {
    throw new WorkbenchNotOpenableError(
      "A worktree can only be created while the assessment is in progress",
    );
  }

  const [active] = await database
    .select({ value: count() })
    .from(assessmentWorktree)
    .where(
      and(
        eq(assessmentWorktree.assessmentId, assessmentId),
        eq(assessmentWorktree.status, WorktreeStatus.Active),
      ),
    );
  if ((active?.value ?? 0) >= WORKBENCH_MAX_WORKTREES) {
    throw new WorktreeLimitError();
  }

  const baseRef = await resolveBaseRef({ userId, assessmentId, base, database });

  const slug = await resolveUniqueWorktreeSlug({
    assessmentId,
    baseSlug: slugifyWorktreeName(name),
    database,
  });

  const [row] = await database
    .insert(assessmentWorktree)
    .values({
      assessmentId,
      name,
      slug,
      branchName: `${WORKBENCH_BRANCH_PREFIX}${slug}`,
      path: `${WORKBENCH_WORKTREES_DIR}/${slug}`,
      isDefault: false,
      status: WorktreeStatus.Active,
      createdFromSha: null,
    })
    .returning();
  if (!row) throw new WorkbenchBootstrapError();

  return { worktree: toWorkbenchWorktree(row), baseRef };
}

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

type ResolveBaseRefInput = {
  userId: string;
  assessmentId: string;
  base: string | null;
  database: DbOrTransaction;
};

// Transient and never stored: the daemon resolves the actual commit at
// materialize, so this only names where the branch is cut from.
/** The git ref a new branch starts at: another worktree's branch, or `origin/<default>`. */
async function resolveBaseRef({
  userId,
  assessmentId,
  base,
  database,
}: ResolveBaseRefInput): Promise<string> {
  if (base === null) {
    const [repository] = await database
      .select({ defaultBranch: assessmentRepository.defaultBranch })
      .from(assessmentRepository)
      .where(eq(assessmentRepository.assessmentId, assessmentId))
      .limit(1);
    if (!repository) throw new WorkbenchBootstrapError();
    return `origin/${repository.defaultBranch}`;
  }

  const source = await findWorktreeForCandidate({
    userId,
    worktreeId: base,
    database,
  });
  if (
    !source ||
    source.assessmentId !== assessmentId ||
    toWorktreeStatus(source.status) !== WorktreeStatus.Active
  ) {
    throw new WorktreeNotFoundError();
  }
  return source.branchName;
}
