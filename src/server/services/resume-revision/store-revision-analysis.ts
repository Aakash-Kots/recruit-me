import { and, eq } from "drizzle-orm";
import { NotFoundError } from "@/lib/errors/common";
import { ResumeRevisionStatus } from "@/lib/enums/resume-revision";
import type { ResumeRevisionAnalysis } from "@/lib/types/resume-revision";
import { db, type DbOrTransaction } from "@/server/db/client";
import { resumeRevision } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StoreRevisionAnalysisInput = {
  revisionId: string;
  analysis: ResumeRevisionAnalysis;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Persist a revision's analysis so a page refresh never re-pays for it. */
export async function storeRevisionAnalysis(
  input: StoreRevisionAnalysisInput,
): Promise<void> {
  const database = input.database ?? db;

  const updated = await database
    .update(resumeRevision)
    .set({ analysis: input.analysis, analyzedAt: new Date() })
    .where(
      and(
        eq(resumeRevision.id, input.revisionId),
        eq(resumeRevision.status, ResumeRevisionStatus.Draft),
      ),
    )
    .returning({ id: resumeRevision.id });

  if (updated.length === 0) {
    throw new NotFoundError(`No draft revision ${input.revisionId}`);
  }
}
