import { CompanyDocumentStatus } from "@/lib/enums/company-context";
import type { ListedCompanyDocument, SourceDocumentRef } from "@/lib/types/company-context";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SelectDocumentsToIngestInput = {
  refs: readonly SourceDocumentRef[];
  /** The source's existing documents for these refs' external ids. */
  existing: readonly ListedCompanyDocument[];
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The engine can't see content, so it over-selects; ingest's content hash stops a
// listing change that didn't change the text.
/** The listed refs that need ingesting: new, listed with a new date, or failed last time. */
export function selectDocumentsToIngest({
  refs,
  existing,
}: SelectDocumentsToIngestInput): SourceDocumentRef[] {
  const existingByExternalId = new Map(existing.map((document) => [document.externalId, document]));

  return refs.filter((ref) => {
    const document = existingByExternalId.get(ref.externalId);
    return (
      document === undefined ||
      document.status === CompanyDocumentStatus.Failed ||
      document.listedUpdatedAt?.getTime() !== ref.sourceUpdatedAt.getTime()
    );
  });
}
