import { LeadStatus } from "@/lib/enums/leads";
import type { WorkspaceCandidateLead } from "@/lib/types/candidates";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Progress is compared as a share of each role's stages, since roles differ in
// length; ties keep list order, which is most recently updated first.
/** The active lead furthest through its role, else the most recent lead, else null. */
export function pickHeadlineLead<Lead extends WorkspaceCandidateLead>(
  leads: readonly Lead[],
): Lead | null {
  const progressOf = (lead: Lead) =>
    lead.stageCount === 0 ? 0 : lead.stageIndex / lead.stageCount;
  const furthestActive = leads
    .filter((lead) => lead.status === LeadStatus.Active)
    .reduce<Lead | null>(
      (furthest, lead) =>
        furthest === null || progressOf(lead) > progressOf(furthest) ? lead : furthest,
      null,
    );
  return furthestActive ?? leads[0] ?? null;
}
