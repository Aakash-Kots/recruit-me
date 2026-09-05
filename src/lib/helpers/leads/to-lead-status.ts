import { LeadStatus } from "@/lib/enums/leads";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Read a stored lead status back as the enum, defaulting to active. */
export function toLeadStatus(value: string): LeadStatus {
  return (
    Object.values(LeadStatus).find((entry) => entry === value) ??
    LeadStatus.Active
  );
}
