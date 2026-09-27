import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import type { AssessmentBriefDetail } from "@/lib/types/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { setBriefStatus } from "@/server/services/assessment-briefs/set-brief-status";
import { updateBrief } from "@/server/services/assessment-briefs/update-brief";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PublishBriefServiceInput = {
  organizationId: string;
  actorUserId: string;
  briefId: string;
  title: string;
  body: string;
  stackTags: string[];
  templateRepositoryFullName: string | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// One transaction, so what goes live is the text on the author's screen: a
// status flip alone would publish whatever was last saved.
/** Save a brief's content and make it active in one step. */
export async function publishBrief({
  database = db,
  ...input
}: PublishBriefServiceInput): Promise<AssessmentBriefDetail> {
  return database.transaction(async (transaction) => {
    const saved = await updateBrief({ ...input, database: transaction });
    const brief = await setBriefStatus({
      organizationId: input.organizationId,
      actorUserId: input.actorUserId,
      briefId: input.briefId,
      status: AssessmentBriefStatus.Active,
      database: transaction,
    });
    return { brief, body: saved.body };
  });
}
