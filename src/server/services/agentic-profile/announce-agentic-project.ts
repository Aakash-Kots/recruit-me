import { and, eq } from "drizzle-orm";
import {
  AgenticCaptureProjectStatus,
  AgenticCaptureSessionSource,
} from "@/lib/enums/agentic-profile";
import { toAgenticCaptureProjectStatus } from "@/lib/helpers/agentic-profile/to-agentic-capture-project-status";
import type { AgenticProjectAnnouncement } from "@/lib/schemas";
import type { AgenticProjectAnnouncementAck } from "@/lib/types/agentic-profile";
import { db, type DbOrTransaction } from "@/server/db/client";
import { agenticCaptureProject } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AnnounceAgenticProjectInput = {
  candidateProfileId: string;
  announcement: AgenticProjectAnnouncement;
  receivedAt: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Ticking a project in the CLI is the candidate's decision, so a backfill creates
// or promotes it to included; a hook only ever creates it pending. Neither revives
// an excluded project: that takes Include again on the page.
/** Register a project a device has met, by name only, and return its status now. */
export async function announceAgenticProject({
  candidateProfileId,
  announcement,
  receivedAt,
  database = db,
}: AnnounceAgenticProjectInput): Promise<AgenticProjectAnnouncementAck> {
  const isBackfill = announcement.source === AgenticCaptureSessionSource.Backfill;
  const [created] = await database
    .insert(agenticCaptureProject)
    .values({
      candidateProfileId,
      projectKey: announcement.projectKey,
      displayName: announcement.displayName,
      gitRemote: announcement.gitRemote,
      status: isBackfill
        ? AgenticCaptureProjectStatus.Included
        : AgenticCaptureProjectStatus.Pending,
      statusChangedAt: isBackfill ? receivedAt : null,
    })
    .onConflictDoNothing({
      target: [
        agenticCaptureProject.candidateProfileId,
        agenticCaptureProject.projectKey,
      ],
    })
    .returning({ status: agenticCaptureProject.status });
  if (created) return { status: toAgenticCaptureProjectStatus(created.status) };

  const ownProject = and(
    eq(agenticCaptureProject.candidateProfileId, candidateProfileId),
    eq(agenticCaptureProject.projectKey, announcement.projectKey),
  );

  if (isBackfill) {
    const [promoted] = await database
      .update(agenticCaptureProject)
      .set({
        status: AgenticCaptureProjectStatus.Included,
        statusChangedAt: receivedAt,
      })
      .where(
        and(
          ownProject,
          eq(agenticCaptureProject.status, AgenticCaptureProjectStatus.Pending),
        ),
      )
      .returning({ status: agenticCaptureProject.status });
    if (promoted) {
      return { status: toAgenticCaptureProjectStatus(promoted.status) };
    }
  }

  const [existing] = await database
    .select({ status: agenticCaptureProject.status })
    .from(agenticCaptureProject)
    .where(ownProject)
    .limit(1);
  // The insert only skips on a conflict, so the row exists unless it was deleted in between.
  return {
    status: existing
      ? toAgenticCaptureProjectStatus(existing.status)
      : AgenticCaptureProjectStatus.Pending,
  };
}
