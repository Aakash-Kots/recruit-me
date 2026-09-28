import { RoleCandidateSource } from "@/lib/enums/role-candidates";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Read a stored role candidate source back as the enum, treating anything unknown as manual. */
export function toRoleCandidateSource(value: string): RoleCandidateSource {
  return (
    Object.values(RoleCandidateSource).find((entry) => entry === value) ??
    RoleCandidateSource.Manual
  );
}
