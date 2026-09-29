import type { CompanyDocumentStatus } from "@/lib/enums/company-context";
import { setCompanyDocumentStatus } from "@/server/services/company-context/set-company-document-status";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MarkDocumentStatusActivityInput = {
  documentId: string;
  status: CompanyDocumentStatus;
  ingestError?: string;
  expectedCurrentStatuses: readonly CompanyDocumentStatus[];
  version?: number;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Move a document's ingest status, reporting whether the guard let it through. */
export async function executeMarkDocumentStatusActivity(
  input: MarkDocumentStatusActivityInput,
): Promise<boolean> {
  try {
    return await setCompanyDocumentStatus(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
