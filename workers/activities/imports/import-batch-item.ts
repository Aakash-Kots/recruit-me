import { INNGEST_EVENT_GITHUB_IMPORTED_ACCOUNT_INGEST } from "@/lib/constants/inngest-events";
import { GithubImportItemStatus } from "@/lib/enums/imports";
import { db } from "@/server/db/client";
import { createImportedCandidateProfile } from "@/server/services/imports/create-imported-candidate-profile";
import { findImportItem } from "@/server/services/imports/find-import-item";
import { resolveImportCandidate } from "@/server/services/imports/resolve-import-candidate";
import { startImportItem } from "@/server/services/imports/start-import-item";
import { recordImportItemOutcome } from "@/server/services/imports/record-import-item-outcome";
import { inngest } from "../../workflows/inngest-client";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ImportBatchItemActivityInput = {
  batchId: string;
  itemId: string;
  login: string;
  isSearchable: boolean;
};

type ImportBatchItemActivityResult = {
  status: GithubImportItemStatus;
};

type SendImportedAccountIngestInput = {
  candidateProfileId: string;
  login: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Keyed on the profile, which is stable once the item records it, so a replay
// re-sends the same id rather than queueing a second sync.
/** Queue ingestion for a profile this import created. */
async function sendImportedAccountIngest({
  candidateProfileId,
  login,
}: SendImportedAccountIngestInput): Promise<void> {
  await inngest.send({
    id: `github-ingest-imported-${candidateProfileId}`,
    name: INNGEST_EVENT_GITHUB_IMPORTED_ACCOUNT_INGEST,
    data: { candidateProfileId, login },
  });
}

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Import one queued login, record its outcome, and trigger ingestion once it succeeds. */
export async function executeImportBatchItemActivity(
  input: ImportBatchItemActivityInput,
): Promise<ImportBatchItemActivityResult> {
  try {
    // A step retried after its first attempt already imported must not import
    // again: github_account is written later by the sync, so the duplicate
    // check would still miss and a second profile would be created.
    const recorded = await findImportItem({ itemId: input.itemId });
    if (recorded?.candidateProfileId) {
      await sendImportedAccountIngest({
        candidateProfileId: recorded.candidateProfileId,
        login: input.login,
      });
      return { status: recorded.status ?? GithubImportItemStatus.Imported };
    }

    await startImportItem({ itemId: input.itemId });

    // Resolved before the transaction opens: the GitHub round trip must not
    // hold a pooled connection, and nothing here writes yet.
    const resolved = await resolveImportCandidate({ login: input.login });

    if (!resolved.isImportable) {
      await recordImportItemOutcome({
        itemId: input.itemId,
        batchId: input.batchId,
        outcome: resolved.outcome,
      });
      return { status: resolved.outcome.status };
    }

    // The profile and the item that points at it commit together, so a failure
    // between them cannot leave a profile nothing can ever find again.
    const outcome = await db.transaction(async (transaction) => {
      const candidateProfileId = await createImportedCandidateProfile({
        displayName: resolved.displayName,
        avatarUrl: resolved.avatarUrl,
        isSearchable: input.isSearchable,
        database: transaction,
      });
      const imported = {
        status: GithubImportItemStatus.Imported,
        candidateProfileId,
      } as const;

      await recordImportItemOutcome({
        itemId: input.itemId,
        batchId: input.batchId,
        outcome: imported,
        database: transaction,
      });
      return imported;
    });

    await sendImportedAccountIngest({
      candidateProfileId: outcome.candidateProfileId,
      login: input.login,
    });

    return { status: outcome.status };
  } catch (error) {
    throw toInngestError(error);
  }
}
