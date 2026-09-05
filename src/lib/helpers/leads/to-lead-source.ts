import { LeadSource } from "@/lib/enums/leads";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Read a stored lead source back as the enum, treating anything unknown as manual. */
export function toLeadSource(value: string): LeadSource {
  return (
    Object.values(LeadSource).find((entry) => entry === value) ??
    LeadSource.Manual
  );
}
