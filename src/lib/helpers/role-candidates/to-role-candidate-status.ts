import { RoleCandidateStatus } from "@/lib/enums/role-candidates";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Read a stored role candidate status back as the enum, defaulting to active. */
export function toRoleCandidateStatus(value: string): RoleCandidateStatus {
  return (
    Object.values(RoleCandidateStatus).find((entry) => entry === value) ??
    RoleCandidateStatus.Active
  );
}
