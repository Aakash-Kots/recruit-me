import { GithubImportItemStatus } from "@/lib/enums/imports";
import { ImportedIdentityTakenError } from "@/lib/errors/imports";
import type {
  ImportGithubLoginOutcome,
  ResolvedImportCandidate,
} from "@/lib/types/imports";
import { db, type DbOrTransaction } from "@/server/db/client";
import { findGithubAccountByGithubUserDatabaseId } from "@/server/services/github/find-github-account-by-github-user-database-id";
import { createImportedCandidateProfile } from "@/server/services/imports/create-imported-candidate-profile";
import { recordImportItemOutcome } from "@/server/services/imports/record-import-item-outcome";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ImportResolvedCandidateInput = {
  resolved: Extract<ResolvedImportCandidate, { isImportable: true }>;
  itemId: string;
  batchId: string;
  isSearchable: boolean;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Takes the resolution rather than a login, so the GitHub round trip stays
// outside the transaction this opens.
/** Write a resolved candidate and its item outcome together, skipping a lost identity race. */
export async function importResolvedCandidate({
  resolved,
  itemId,
  batchId,
  isSearchable,
  database = db,
}: ImportResolvedCandidateInput): Promise<ImportGithubLoginOutcome> {
  try {
    return await database.transaction<ImportGithubLoginOutcome>(
      async (transaction) => {
        const candidateProfileId = await createImportedCandidateProfile({
          login: resolved.login,
          githubUserNodeId: resolved.githubUserNodeId,
          githubUserDatabaseId: resolved.githubUserDatabaseId,
          displayName: resolved.displayName,
          avatarUrl: resolved.avatarUrl,
          isSearchable,
          database: transaction,
        });
        const imported = {
          status: GithubImportItemStatus.Imported,
          candidateProfileId,
        } as const;

        await recordImportItemOutcome({
          itemId,
          batchId,
          outcome: imported,
          database: transaction,
        });
        return imported;
      },
    );
  } catch (error) {
    if (!(error instanceof ImportedIdentityTakenError)) throw error;

    // Losing the race means another batch imported this person first, which is
    // the same answer the read-based check gives once their account is visible.
    const existing = await findGithubAccountByGithubUserDatabaseId({
      githubUserDatabaseId: resolved.githubUserDatabaseId,
    });
    if (existing === null) throw error;

    const skipped = {
      status: GithubImportItemStatus.Skipped,
      candidateProfileId: existing.candidateProfileId,
    } as const;
    await recordImportItemOutcome({ itemId, batchId, outcome: skipped });
    return skipped;
  }
}
