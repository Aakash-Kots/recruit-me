import { COMPANY_DOCUMENT_SETTLED_STAGES } from "@/lib/constants/company-context";
import {
  CompanyContextView,
  CompanyDocumentStage,
} from "@/lib/enums/company-context";
import type {
  CompanyContextSceneBatch,
  CompanyDocumentItem,
} from "@/lib/types/company-context";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveCompanyContextViewInput = {
  items: readonly CompanyDocumentItem[];
  sceneBatch: CompanyContextSceneBatch | null;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The scene holds until its batch settles and its minimum hold passes; a file
// that never reached the server is not a document, so it can't open the library.
/** Which face the company context editor shows. */
export function resolveCompanyContextView({
  items,
  sceneBatch,
}: ResolveCompanyContextViewInput): CompanyContextView {
  if (sceneBatch !== null) {
    const batchItems = items.filter((item) => sceneBatch.itemKeys.includes(item.key));
    const isBatchSettled = batchItems.every((item) =>
      COMPANY_DOCUMENT_SETTLED_STAGES.includes(item.stage),
    );
    if (batchItems.length > 0 && !(sceneBatch.isHoldElapsed && isBatchSettled)) {
      return CompanyContextView.Scene;
    }
  }

  const hasDocuments = items.some(
    (item) => item.stage !== CompanyDocumentStage.NotUploaded,
  );
  return hasDocuments ? CompanyContextView.Library : CompanyContextView.Empty;
}
