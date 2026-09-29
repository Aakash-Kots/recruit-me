import { CompanyDocumentStatus } from "@/lib/enums/company-context";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are.
/** Read a stored document status back as the enum, defaulting to failed. */
export function toCompanyDocumentStatus(value: string): CompanyDocumentStatus {
  return (
    Object.values(CompanyDocumentStatus).find((entry) => entry === value) ??
    CompanyDocumentStatus.Failed
  );
}
