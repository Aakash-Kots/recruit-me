import { CandidateProfileOrigin } from "@/lib/enums/candidate-profile";
import { GithubSyncStatus } from "@/lib/enums/github";
import {
  ImportedIdentityTakenError,
  ImportedProfileProvisioningError,
} from "@/lib/errors/imports";
import { db, type DbOrTransaction } from "@/server/db/client";
import { candidateProfile, githubAccount } from "@/server/db/schema";
import { isUniqueViolation } from "@/server/services/organizations/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateImportedCandidateProfileInput = {
  login: string;
  githubUserNodeId: string;
  githubUserDatabaseId: string;
  displayName: string;
  avatarUrl: string | null;
  isSearchable: boolean;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The account row is written here rather than left to the sync, so the unique
// index on the GitHub id rejects a second import of the same person now instead
// of failing their sync minutes later, once two profiles already exist.
/** Insert a profile and its GitHub identity for someone who never signed up. */
export async function createImportedCandidateProfile({
  login,
  githubUserNodeId,
  githubUserDatabaseId,
  displayName,
  avatarUrl,
  isSearchable,
  database = db,
}: CreateImportedCandidateProfileInput): Promise<string> {
  const [created] = await database
    .insert(candidateProfile)
    .values({
      userId: null,
      origin: CandidateProfileOrigin.Imported,
      displayName,
      avatarUrl,
      isSearchable,
    })
    .returning({ id: candidateProfile.id });

  if (!created) throw new ImportedProfileProvisioningError();

  try {
    // Pending, not Syncing: the run that will claim it has not started yet.
    await database.insert(githubAccount).values({
      candidateProfileId: created.id,
      githubUserNodeId,
      githubUserDatabaseId,
      login,
      syncStatus: GithubSyncStatus.Pending,
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new ImportedIdentityTakenError();
    throw error;
  }

  return created.id;
}
