import { count, eq, max, sql } from "drizzle-orm";
import { compareAgenticProjects } from "@/lib/helpers/agentic-profile/compare-agentic-projects";
import { toAgenticCaptureProjectStatus } from "@/lib/helpers/agentic-profile/to-agentic-capture-project-status";
import type { AgenticProjectSummary } from "@/lib/types/agentic-profile";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  agenticCaptureProject,
  agenticCaptureSession,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListAgenticProjectsInput = {
  candidateProfileId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Excluded projects are listed too: their rows are how the candidate brings a
// project back, and the page shows everything we hold about them.
/** Every project a candidate has captured, pending first, with its sessions rolled up. */
export async function listAgenticProjects({
  candidateProfileId,
  database = db,
}: ListAgenticProjectsInput): Promise<AgenticProjectSummary[]> {
  const [projects, sessionTotals] = await Promise.all([
    database
      .select({
        id: agenticCaptureProject.id,
        projectKey: agenticCaptureProject.projectKey,
        displayName: agenticCaptureProject.displayName,
        gitRemote: agenticCaptureProject.gitRemote,
        status: agenticCaptureProject.status,
        statusChangedAt: agenticCaptureProject.statusChangedAt,
      })
      .from(agenticCaptureProject)
      .where(eq(agenticCaptureProject.candidateProfileId, candidateProfileId)),
    database
      .select({
        projectId: agenticCaptureSession.projectId,
        sessionCount: count(),
        // Postgres sums integers into a bigint, which the driver returns as text.
        promptCount: sql<number>`coalesce(sum(${agenticCaptureSession.promptCount}), 0)::int`,
        lastActivityAt: max(agenticCaptureSession.lastEventAt),
      })
      .from(agenticCaptureSession)
      .where(eq(agenticCaptureSession.candidateProfileId, candidateProfileId))
      .groupBy(agenticCaptureSession.projectId),
  ]);

  const totalsByProjectId = new Map(
    sessionTotals.map((totals) => [totals.projectId, totals]),
  );

  return projects
    .map((project) => {
      const totals = totalsByProjectId.get(project.id);
      return {
        ...project,
        status: toAgenticCaptureProjectStatus(project.status),
        sessionCount: totals?.sessionCount ?? 0,
        promptCount: totals?.promptCount ?? 0,
        lastActivityAt: totals?.lastActivityAt ?? null,
      };
    })
    .toSorted(compareAgenticProjects);
}
