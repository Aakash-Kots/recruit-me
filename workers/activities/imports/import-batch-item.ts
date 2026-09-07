import { INNGEST_EVENT_GITHUB_IMPORTED_ACCOUNT_INGEST } from "@/lib/constants/inngest-events";
import { GithubImportItemStatus } from "@/lib/enums/imports";
import { importGithubLogin } from "@/server/services/imports/import-github-login";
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

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Import one queued login, record its outcome, and trigger ingestion once it succeeds. */
export async function executeImportBatchItemActivity(
  input: ImportBatchItemActivityInput,
): Promise<ImportBatchItemActivityResult> {
  try {
    const outcome = await importGithubLogin({
      login: input.login,
      isSearchable: input.isSearchable,
    });

    await recordImportItemOutcome({
      itemId: input.itemId,
      batchId: input.batchId,
      outcome,
    });

    if (outcome.status === GithubImportItemStatus.Imported) {
      await inngest.send({
        // A retried step must not queue a second ingest for the profile it
        // already created; the id is unique to this import by construction.
        id: `github-ingest-imported-${outcome.candidateProfileId}`,
        name: INNGEST_EVENT_GITHUB_IMPORTED_ACCOUNT_INGEST,
        data: { candidateProfileId: outcome.candidateProfileId, login: input.login },
      });
    }

    return { status: outcome.status };
  } catch (error) {
    throw toInngestError(error);
  }
}
