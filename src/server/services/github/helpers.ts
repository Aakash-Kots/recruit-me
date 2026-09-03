import { type Column, sql, type SQL } from "drizzle-orm";
import { githubCommit } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Shared by the mid-sync write and the post-exclusion recompute so the two can
// never disagree about whether a discounted commit counts as authored work.
/** The candidate's commits in one repository, discounted ones excluded. */
export function toCandidateCommitCount(
  githubRepositoryId: Column | string,
): SQL<number> {
  return sql<number>`(
    select count(*)::int from ${githubCommit}
    where ${githubCommit.githubRepositoryId} = ${githubRepositoryId}
      and ${githubCommit.exclusionReason} is null
  )`;
}
