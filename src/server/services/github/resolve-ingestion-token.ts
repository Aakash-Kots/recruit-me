import { env } from "@/env";
import type { GithubAccessToken, IngestionSource } from "@/lib/types/github";
import type { DbOrTransaction } from "@/server/db/client";
import { findGithubAccountToken } from "@/server/services/github/find-github-account-token";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveIngestionTokenInput = {
  source: IngestionSource;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Re-resolved by every activity rather than threaded through step output, which
// Inngest checkpoints into run state where the dashboard can read it.
/** Pick the credential an ingestion run reads with, from whose account it is. */
export async function resolveIngestionToken(
  input: ResolveIngestionTokenInput,
): Promise<GithubAccessToken> {
  // A public profile has no `account` row by construction, so asking for one
  // would throw; the platform token is the only credential that can read it.
  if (input.source.login !== null) {
    return { accessToken: env.GITHUB_IMPORT_TOKEN };
  }

  return findGithubAccountToken({
    candidateProfileId: input.source.candidateProfileId,
    database: input.database,
  });
}
