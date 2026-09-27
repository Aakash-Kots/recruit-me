import { LeadStatus } from "@/lib/enums/leads";
import type { WorkspaceCandidateLead } from "@/lib/types/candidates";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Leads arrive most recently updated first, so the first match is the latest.
/** The most recently updated active lead, else the most recent lead, else null. */
export function pickHeadlineLead<Lead extends WorkspaceCandidateLead>(
  leads: readonly Lead[],
): Lead | null {
  return leads.find((lead) => lead.status === LeadStatus.Active) ?? leads[0] ?? null;
}
