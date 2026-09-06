import { and, eq, exists, or, sql } from "drizzle-orm";
import type { IngestSourceSummary } from "@/lib/types/candidate-profile";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  candidateProfile,
  githubAccount,
  githubRepository,
  profileChunk,
  profileClaim,
  resume,
  resumeExperience,
  resumeSkill,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SummarizeIngestSourcesInput = {
  candidateProfileId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Four EXISTS sub-selects in one statement rather than four round trips; a
// purged profile matches none, which correctly reads as nothing to do.
/** Report what a profile holds, so a workflow can skip work that cannot exist. */
export async function summarizeIngestSources(
  input: SummarizeIngestSourcesInput,
): Promise<IngestSourceSummary> {
  const database = input.database ?? db;

  const [summary] = await database
    .select({
      hasClaims: sql<boolean>`${exists(
        database
          .select({ one: sql`1` })
          .from(profileClaim)
          .where(eq(profileClaim.candidateProfileId, input.candidateProfileId)),
      )}`,
      hasRepositories: sql<boolean>`${exists(
        database
          .select({ one: sql`1` })
          .from(githubRepository)
          .innerJoin(
            githubAccount,
            eq(githubAccount.id, githubRepository.githubAccountId),
          )
          .where(
            eq(githubAccount.candidateProfileId, input.candidateProfileId),
          ),
      )}`,
      // Active resume only: a superseded one's rows are read by nothing.
      hasResumeContent: sql<boolean>`${exists(
        database
          .select({ one: sql`1` })
          .from(resume)
          .where(
            and(
              eq(resume.candidateProfileId, input.candidateProfileId),
              eq(resume.isActive, true),
              or(
                exists(
                  database
                    .select({ one: sql`1` })
                    .from(resumeExperience)
                    .where(eq(resumeExperience.resumeId, resume.id)),
                ),
                exists(
                  database
                    .select({ one: sql`1` })
                    .from(resumeSkill)
                    .where(eq(resumeSkill.resumeId, resume.id)),
                ),
              ),
            ),
          ),
      )}`,
      hasChunks: sql<boolean>`${exists(
        database
          .select({ one: sql`1` })
          .from(profileChunk)
          .where(eq(profileChunk.candidateProfileId, input.candidateProfileId)),
      )}`,
    })
    .from(candidateProfile)
    .where(eq(candidateProfile.id, input.candidateProfileId))
    .limit(1);

  return (
    summary ?? {
      hasClaims: false,
      hasRepositories: false,
      hasResumeContent: false,
      hasChunks: false,
    }
  );
}
