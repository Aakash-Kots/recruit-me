import { GITHUB_IMPORT_BATCH_MAX_LOGINS } from "@/lib/constants/github";
import { GithubImportItemStatus } from "@/lib/enums/imports";
import {
  ImportBatchEmptyError,
  ImportBatchProvisioningError,
  ImportBatchTooLargeError,
} from "@/lib/errors/imports";
import { parseGithubLogins } from "@/lib/helpers/github/parse-github-logins";
import { db, type DbOrTransaction } from "@/server/db/client";
import { githubImportBatch, githubImportItem } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateImportBatchInput = {
  createdByUserId: string;
  rawLogins: string;
  note: string | null;
  isSearchableOnImport: boolean;
  database?: DbOrTransaction;
};

type CreateImportBatchResult = {
  batchId: string;
  loginCount: number;
  unrecognizedCount: number;
  duplicateCount: number;
  commentCount: number;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Unrecognised tokens are stored already-failed, not dropped, so a batch records
// the whole submission rather than only what parsed as a login.
/** Parse a pasted block of GitHub logins and open a batch to import them. */
export async function createImportBatch({
  createdByUserId,
  rawLogins,
  note,
  isSearchableOnImport,
  database = db,
}: CreateImportBatchInput): Promise<CreateImportBatchResult> {
  const parsed = parseGithubLogins(rawLogins);

  if (parsed.logins.length === 0) throw new ImportBatchEmptyError();
  if (
    parsed.logins.length + parsed.unrecognized.length >
    GITHUB_IMPORT_BATCH_MAX_LOGINS
  ) {
    throw new ImportBatchTooLargeError();
  }

  const batchId = await database.transaction(async (transaction) => {
    const [created] = await transaction
      .insert(githubImportBatch)
      .values({
        createdByUserId,
        note,
        isSearchableOnImport,
        totalCount: parsed.logins.length + parsed.unrecognized.length,
        failedCount: parsed.unrecognized.length,
      })
      .returning({ id: githubImportBatch.id });
    if (!created) throw new ImportBatchProvisioningError();

    if (parsed.logins.length > 0) {
      await transaction.insert(githubImportItem).values(
        parsed.logins.map((login) => ({
          batchId: created.id,
          login,
          status: GithubImportItemStatus.Pending,
        })),
      );
    }

    if (parsed.unrecognized.length > 0) {
      const completedAt = new Date();
      await transaction.insert(githubImportItem).values(
        parsed.unrecognized.map((login) => ({
          batchId: created.id,
          login,
          status: GithubImportItemStatus.Failed,
          isRetryable: false,
          error: "Not a recognised GitHub login",
          completedAt,
        })),
      );
    }

    return created.id;
  });

  return {
    batchId,
    loginCount: parsed.logins.length,
    unrecognizedCount: parsed.unrecognized.length,
    duplicateCount: parsed.duplicateCount,
    commentCount: parsed.commentCount,
  };
}
