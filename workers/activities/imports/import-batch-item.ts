import { INNGEST_EVENT_GITHUB_IMPORTED_ACCOUNT_INGEST } from "@/lib/constants/inngest-events";
import { GithubImportItemStatus } from "@/lib/enums/imports";
import { TERMINAL_IMPORT_ITEM_STATUSES } from "@/lib/constants/imports";
import { findImportItem } from "@/server/services/imports/find-import-item";
import { importResolvedCandidate } from "@/server/services/imports/import-resolved-candidate";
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
    // A retried step must not redo an attempt that already settled: re-importing
    // would create a second profile, and re-resolving a failure would spend a
    // GitHub call on an answer already recorded.
    const recorded = await findImportItem({ itemId: input.itemId });
    if (
      recorded?.status != null &&
      TERMINAL_IMPORT_ITEM_STATUSES.includes(recorded.status)
    ) {
      if (recorded.candidateProfileId !== null) {
        await sendImportedAccountIngest({
          candidateProfileId: recorded.candidateProfileId,
          login: input.login,
        });
      }
      return { status: recorded.status };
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

    // The profile, its GitHub identity and the item that points at them commit
    // together, so a failure between them cannot orphan a profile.
    const outcome = await importResolvedCandidate({
      resolved,
      itemId: input.itemId,
      batchId: input.batchId,
      isSearchable: input.isSearchable,
    });

    if (outcome.status === GithubImportItemStatus.Imported) {
      await sendImportedAccountIngest({
        candidateProfileId: outcome.candidateProfileId,
        login: input.login,
      });
    }

    return { status: outcome.status };
  } catch (error) {
    throw toInngestError(error);
  }
}
