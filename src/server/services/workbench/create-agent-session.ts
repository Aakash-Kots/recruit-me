import { and, eq } from "drizzle-orm";
import { WORKBENCH_DEFAULT_SESSION_TITLE } from "@/lib/constants/workbench";
import {
  AssessmentEnvironment,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import {
  AgentProviderKind,
  AgentSessionStatus,
  WorktreeStatus,
} from "@/lib/enums/workbench";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { WorkbenchNotOpenableError } from "@/lib/errors/workbench";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import type { AgentSessionView } from "@/lib/types/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentAgentSession, assessmentWorktree } from "@/server/db/schema";
import { findAssessmentForCandidate } from "@/server/services/assessments/helpers";
import { toAgentSessionView } from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateAgentSessionInput = {
  userId: string;
  assessmentId: string;
  worktreeId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The server owns the record before the daemon hears of it: the row exists here
// so a client can never choose its id, its provider session, or its ordinal base.
/** Open a new agent session against one of an in-progress assessment's worktrees. */
export async function createAgentSession({
  userId,
  assessmentId,
  worktreeId,
  database = db,
}: CreateAgentSessionInput): Promise<AgentSessionView> {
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
      "A session can only start while the assessment is in progress",
    );
  }

  const [worktree] = await database
    .select({ id: assessmentWorktree.id })
    .from(assessmentWorktree)
    .where(
      and(
        eq(assessmentWorktree.id, worktreeId),
        eq(assessmentWorktree.assessmentId, assessmentId),
        eq(assessmentWorktree.status, WorktreeStatus.Active),
      ),
    )
    .limit(1);
  if (!worktree) {
    throw new WorkbenchNotOpenableError(
      "That worktree is not an active worktree of this assessment",
    );
  }

  const [created] = await database
    .insert(assessmentAgentSession)
    .values({
      assessmentId,
      worktreeId,
      provider: AgentProviderKind.ClaudeCode,
      status: AgentSessionStatus.Idle,
      title: WORKBENCH_DEFAULT_SESSION_TITLE,
    })
    .returning();
  if (!created) throw new WorkbenchNotOpenableError();

  return toAgentSessionView(created);
}
