import { CompanyDocumentType } from "@/lib/enums/company-context";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are.
/** Read a stored document type back as the enum, defaulting to other. */
export function toCompanyDocumentType(value: string): CompanyDocumentType {
  return (
    Object.values(CompanyDocumentType).find((entry) => entry === value) ??
    CompanyDocumentType.Other
  );
}
