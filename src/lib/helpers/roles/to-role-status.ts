import { RoleStatus } from "@/lib/enums/roles";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are.
/** Read a stored role status back as the enum, defaulting to open. */
export function toRoleStatus(value: string): RoleStatus {
  return (
    Object.values(RoleStatus).find((entry) => entry === value) ??
    RoleStatus.Open
  );
}
