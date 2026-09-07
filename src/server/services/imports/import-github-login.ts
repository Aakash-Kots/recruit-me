import { env } from "@/env";
import { CandidateProfileOrigin } from "@/lib/enums/candidate-profile";
import { GithubImportItemStatus } from "@/lib/enums/imports";
import { toCandidateDisplayIdentity } from "@/lib/helpers/github/to-candidate-display-identity";
import type { ImportGithubLoginOutcome } from "@/lib/types/imports";
import { db, type DbOrTransaction } from "@/server/db/client";
import { candidateProfile } from "@/server/db/schema";
import { findGithubAccountByGithubUserDatabaseId } from "@/server/services/github/find-github-account-by-github-user-database-id";
import { readPublicGithubIdentity } from "@/server/services/github/read-public-github-identity";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ImportGithubLoginInput = {
  login: string;
  isSearchable: boolean;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The one definition of "what one login import means", shared by the batch
// workflow and the record-free ops script. Never sends the ingest event itself:
// the caller decides that from the outcome, so a dry run can inspect it first.
/** Import one public GitHub login as a candidate profile, or report why it did not. */
export async function importGithubLogin({
  login,
  isSearchable,
  database = db,
}: ImportGithubLoginInput): Promise<ImportGithubLoginOutcome> {
  const identity = await readPublicGithubIdentity({
    login,
    accessToken: env.GITHUB_IMPORT_TOKEN,
  });

  if (identity === null) {
    return {
      status: GithubImportItemStatus.Failed,
      error: "no such GitHub account",
      isRetryable: false,
    };
  }

  // Keyed on the numeric id, not the login: the same person under a renamed
  // login must read as a duplicate rather than importing twice.
  const githubUserDatabaseId = String(identity.databaseId);
  const existing = await findGithubAccountByGithubUserDatabaseId({
    githubUserDatabaseId,
    database,
  });

  if (existing !== null) {
    return {
      status: GithubImportItemStatus.Skipped,
      candidateProfileId: existing.candidateProfileId,
    };
  }

  const display = toCandidateDisplayIdentity(identity);
  const [created] = await database
    .insert(candidateProfile)
    .values({
      userId: null,
      origin: CandidateProfileOrigin.Imported,
      displayName: display.displayName,
      avatarUrl: display.avatarUrl,
      isSearchable,
    })
    .returning({ id: candidateProfile.id });

  if (created === undefined) {
    return {
      status: GithubImportItemStatus.Failed,
      error: "the profile insert returned no row",
      isRetryable: true,
    };
  }

  return {
    status: GithubImportItemStatus.Imported,
    candidateProfileId: created.id,
  };
}
