import { CompanyDocumentUploadPhase } from "@/lib/enums/company-context";
import type { CompanyDocumentPendingUpload } from "@/lib/types/company-context";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MarkListedCompanyDocumentUploadsInput = {
  pendingUploads: CompanyDocumentPendingUpload[];
  serverDocumentIds: ReadonlySet<string>;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Hands back the same array when nothing moved, so a state update is a no-op.
/** Mark confirmed uploads whose rows the server props now carry. */
export function markListedCompanyDocumentUploads({
  pendingUploads,
  serverDocumentIds,
}: MarkListedCompanyDocumentUploadsInput): CompanyDocumentPendingUpload[] {
  const nextUploads = pendingUploads.map((upload): CompanyDocumentPendingUpload =>
    upload.phase === CompanyDocumentUploadPhase.Confirmed &&
    serverDocumentIds.has(upload.documentId)
      ? { ...upload, phase: CompanyDocumentUploadPhase.Listed }
      : upload,
  );
  return nextUploads.every((upload, index) => upload === pendingUploads[index])
    ? pendingUploads
    : nextUploads;
}
