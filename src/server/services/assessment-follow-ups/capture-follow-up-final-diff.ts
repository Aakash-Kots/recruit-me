import { eq } from "drizzle-orm";
import { FOLLOW_UP_FINAL_DIFF_CONTENT_TYPE } from "@/lib/constants/assessment-follow-ups";
import {
  SandboxPurpose,
  WorkbenchSandboxStatus,
} from "@/lib/enums/workbench";
import { toWorkbenchSandboxStatus } from "@/lib/helpers/workbench/to-workbench-sandbox-status";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentFollowUp } from "@/server/db/schema";
import {
  buildFollowUpFinalDiffStorageKey,
  findFollowUpByAssessmentId,
} from "@/server/services/assessment-follow-ups/helpers";
import {
  findLiveSandbox,
  requestDaemonFinalDiff,
} from "@/server/services/workbench/helpers";
import { resumePausedSandbox } from "@/server/services/workbench/launch-sandbox";
import { uploadObject } from "@/server/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CaptureFollowUpFinalDiffInput = {
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Idempotent, so a retried step never uploads twice: a stamped key is the answer.
// A paused box is woken for it, because the edits live only on its disk.
/** Save a follow-up box's edits against the submitted commit, returning the storage key. */
export async function captureFollowUpFinalDiff({
  assessmentId,
  database = db,
}: CaptureFollowUpFinalDiffInput): Promise<string | null> {
  const followUp = await findFollowUpByAssessmentId({ assessmentId, database });
  if (!followUp) return null;
  if (followUp.finalDiffStorageKey !== null) return followUp.finalDiffStorageKey;

  const sandbox = await findLiveSandbox({
    assessmentId,
    purpose: SandboxPurpose.FollowUp,
    database,
  });
  if (!sandbox) return null;

  const status = toWorkbenchSandboxStatus(sandbox.status);
  if (status === WorkbenchSandboxStatus.Creating) return null;

  const daemonUrl =
    status === WorkbenchSandboxStatus.Paused
      ? (await resumePausedSandbox({ sandbox, database })).daemonUrl
      : sandbox.daemonUrl;
  if (daemonUrl === null) return null;

  const finalDiff = await requestDaemonFinalDiff({ sandbox, daemonUrl });
  if (finalDiff.truncated) {
    console.warn(
      `[follow-up] final diff for assessment ${assessmentId} was cut at the byte cap`,
    );
  }

  const key = await uploadObject({
    key: buildFollowUpFinalDiffStorageKey({
      assessmentId,
      followUpId: followUp.id,
    }),
    body: new TextEncoder().encode(finalDiff.patch),
    contentType: FOLLOW_UP_FINAL_DIFF_CONTENT_TYPE,
  });

  await database
    .update(assessmentFollowUp)
    .set({ finalDiffStorageKey: key })
    .where(eq(assessmentFollowUp.id, followUp.id));

  return key;
}
