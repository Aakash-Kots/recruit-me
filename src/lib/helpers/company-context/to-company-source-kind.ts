import { CompanySourceKind } from "@/lib/enums/company-context";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are.
/** Read a stored source kind back as the enum, defaulting to upload. */
export function toCompanySourceKind(value: string): CompanySourceKind {
  return (
    Object.values(CompanySourceKind).find((entry) => entry === value) ??
    CompanySourceKind.Upload
  );
}
