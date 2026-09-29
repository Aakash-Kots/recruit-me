import { CompanySourceStatus } from "@/lib/enums/company-context";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are.
/** Read a stored source status back as the enum, defaulting to idle. */
export function toCompanySourceStatus(value: string): CompanySourceStatus {
  return (
    Object.values(CompanySourceStatus).find((entry) => entry === value) ??
    CompanySourceStatus.Idle
  );
}
