import type { CompanyDocumentIngestOutcome } from "@/lib/types/company-context";
import { normalizeCompanyDocument } from "@/server/services/company-context/normalize-company-document";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type NormalizeDocumentActivityInput = {
  documentId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// Returns counts only: the markdown stays in the row and never crosses a step.
/** Read a stored document into versioned markdown. */
export async function executeNormalizeDocumentActivity(
  input: NormalizeDocumentActivityInput,
): Promise<CompanyDocumentIngestOutcome> {
  try {
    return await normalizeCompanyDocument(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
